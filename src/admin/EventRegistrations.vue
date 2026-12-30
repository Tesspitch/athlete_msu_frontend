<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { cancelAdminRegistration, loadDatabaseEvent, reviewSlip, slipImageUrl } from './adminApi.js'
import { apiCredentials } from '../config/api.js'
import ConfirmModal from '../components/ConfirmModal.vue'
import AppIcon from '../components/AppIcon.vue'
import * as XLSX from 'xlsx'

const props = defineProps({
  eventId: { type: String, required: true },
  eventTitle: { type: String, default: 'registrations' },
  registrations: { type: Array, required: true },
  distances: { type: Array, required: true },
})
const emit = defineEmits(['update-registrations', 'session-expired'])
const query = ref('')
const distance = ref('')
const payment = ref('')
const selectedId = ref(null)
const heading = ref(null)
const imageState = ref('loading')
const imageErrorText = ref('')
const slipBlobUrl = ref('')
const saving = ref(false)
const error = ref('')
const notice = ref('')
const confirmDialog = ref({ open: false, title: '', message: '', confirmText: 'ยืนยัน', tone: 'primary', action: null, targetRow: null })
const paymentLabels = { PAID: 'ชำระแล้ว', PENDING: 'รอชำระ', UNDER_REVIEW: 'รอตรวจสลิป', FREE: 'ฟรี', REJECTED: 'สลิปไม่ผ่าน' }
const registrationLabels = { CONFIRMED: 'ยืนยันแล้ว', PENDING_PAYMENT: 'รอชำระเงิน', CANCELLED: 'ยกเลิก', EXPIRED: 'หมดเวลาชำระ' }
const slipLabels = { PENDING: 'รอตรวจสลิป', APPROVED: 'อนุมัติแล้ว', REJECTED: 'ไม่อนุมัติ' }
const reviewed = computed(() => props.registrations.find(({ id }) => id === selectedId.value))
const canReview = computed(() => reviewed.value?.slipStatus === 'PENDING' && reviewed.value.paymentStatus === 'UNDER_REVIEW' && reviewed.value.registrationStatus === 'PENDING_PAYMENT' && Number(reviewed.value.amount) > 0)
const slipDateFormat = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })

let slipFetchToken = 0
function revokeSlipBlob() {
  if (slipBlobUrl.value) {
    URL.revokeObjectURL(slipBlobUrl.value)
    slipBlobUrl.value = ''
  }
}

async function fetchReviewedSlipImage(row) {
  const token = ++slipFetchToken
  revokeSlipBlob()
  imageErrorText.value = ''
  if (!row?.slipId) {
    imageState.value = 'empty'
    return
  }
  imageState.value = 'loading'
  try {
    const res = await fetch(slipImageUrl(props.eventId, row), {
      credentials: apiCredentials,
      cache: 'no-store',
    })
    if (token !== slipFetchToken) return
    if (res.status === 401) {
      emit('session-expired')
      return
    }
    if (!res.ok) {
      const payload = await res.json().catch(() => null)
      if (res.status === 404) {
        imageErrorText.value = 'ไม่พบไฟล์สลิปนี้บนพื้นที่จัดเก็บ R2 (หากเป็นรายการทดสอบเก่าที่อัปโหลดบนเครื่อง Local ก่อนย้ายขึ้นเว็บจริง สามารถกด “ไม่อนุมัติ” เพื่อให้แนบสลิปใหม่ได้)'
      } else {
        imageErrorText.value = payload?.message || 'เปิดไฟล์สลิปไม่ได้ กรุณาตรวจไฟล์และการเชื่อมต่อพื้นที่จัดเก็บ'
      }
      imageState.value = 'error'
      return
    }
    const blob = await res.blob()
    if (token !== slipFetchToken) return
    slipBlobUrl.value = URL.createObjectURL(blob)
    imageState.value = 'ready'
  } catch {
    if (token !== slipFetchToken) return
    imageErrorText.value = 'เชื่อมต่อเพื่อโหลดรูปสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    imageState.value = 'error'
  }
}

watch(
  () => (reviewed.value ? `${reviewed.value.id}:${reviewed.value.slipId ?? ''}` : ''),
  () => fetchReviewedSlipImage(reviewed.value),
  { immediate: true },
)

onBeforeUnmount(revokeSlipBlob)
const shown = computed(() => {
  const term = query.value.trim().toLocaleLowerCase()
  return props.registrations.filter((row) =>
    (!distance.value || row.distanceId === distance.value) &&
    (!payment.value || row.paymentStatus === payment.value) &&
    (!term || [row.name, row.id, row.bibNumber, row.tel, row.accessoriesSummary].some((value) => value?.toLocaleLowerCase().includes(term))),
  )
})

function exportExcel() {
  if (!shown.value.length) return
  const distanceMap = new Map(props.distances.map((d) => [d.id, d.name]))
  const rows = shown.value.map((row, index) => ({
    'ลำดับ': index + 1,
    'เลข BIB': row.bibNumber ? String(row.bibNumber) : '',
    'เพศ': row.genderName || '',
    'ระยะ': distanceMap.get(row.distanceId) || '',
    'รุ่นอายุ': row.ageGroupName || '',
    'เสื้อ / ของที่ระลึก': row.accessoriesSummary || '',
    'ชื่อ-นามสกุล': row.name || '',
    'เบอร์โทรศัพท์': row.tel ? String(row.tel) : '',
    'เลขบัตรประชาชน': row.nid ? String(row.nid) : '',
    'สถานะการจ่ายเงิน': paymentLabels[row.paymentStatus] || row.paymentStatus || '',
  }))
  const sheet = XLSX.utils.json_to_sheet(rows)
  sheet['!cols'] = [
    { wch: 8 },
    { wch: 12 },
    { wch: 10 },
    { wch: 14 },
    { wch: 18 },
    { wch: 24 },
    { wch: 26 },
    { wch: 15 },
    { wch: 18 },
    { wch: 16 },
  ]
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, 'รายชื่อผู้สมัคร')
  const safeName = (props.eventTitle || 'registrations').replace(/[\\/:*?"<>|]+/g, '_').trim()
  XLSX.writeFile(workbook, `${safeName}-registrations.xlsx`)
}

async function openReview(id) {
  selectedId.value = id
  error.value = ''
  notice.value = ''
  await nextTick()
  heading.value?.focus()
}

function submitDecision(action) {
  if (saving.value || !canReview.value || (action === 'approve' && imageState.value !== 'ready')) return
  const approving = action === 'approve'
  const row = reviewed.value
  confirmDialog.value = {
    open: true,
    title: approving ? 'ยืนยันอนุมัติสลิปและใบสมัคร' : 'ยืนยันไม่อนุมัติสลิป',
    message: approving
      ? `ผู้สมัคร: ${row.name} · ยอด ${row.amount} บาท — ระบบจะยืนยันใบสมัครและออกเลขบิบให้อัตโนมัติ`
      : `ผู้สมัคร: ${row.name} · ยอด ${row.amount} บาท — ใบสมัครจะกลับไปรอให้ผู้สมัครแนบสลิปใหม่`,
    confirmText: approving ? 'อนุมัติสลิป' : 'ไม่อนุมัติ',
    tone: approving ? 'primary' : 'danger',
    action,
  }
}

function isCancellablePending(row) {
  if (!row || row.registrationStatus !== 'PENDING_PAYMENT') return false
  return !row.paymentStatus || ['PENDING', 'REJECTED'].includes(row.paymentStatus)
}

function promptCancelRegistration(row) {
  if (saving.value || !isCancellablePending(row)) return
  confirmDialog.value = {
    open: true,
    title: 'ยืนยันยกเลิกใบสมัคร',
    message: `ผู้สมัคร: ${row.name} (ใบสมัคร #${row.id}) — ระบบจะยกเลิกใบสมัครและคืนโควตา 1 ที่ให้ระยะนี้โดยอัตโนมัติ`,
    confirmText: 'ยกเลิกใบสมัคร',
    tone: 'danger',
    action: 'cancel-registration',
    targetRow: row,
  }
}

function closeConfirm() {
  confirmDialog.value = { ...confirmDialog.value, open: false, action: null, targetRow: null }
}

async function performDecision() {
  const action = confirmDialog.value.action
  const targetRow = confirmDialog.value.targetRow
  closeConfirm()
  if (!action || saving.value) return
  if (action === 'cancel-registration' && targetRow) {
    const eventId = props.eventId
    saving.value = true
    error.value = ''
    notice.value = ''
    try {
      const result = await cancelAdminRegistration(eventId, targetRow.id)
      emit(
        'update-registrations',
        eventId,
        props.registrations.map((item) =>
          item.id === targetRow.id ? { ...item, registrationStatus: 'CANCELLED' } : item,
        ),
      )
      notice.value = result.message || 'ยกเลิกใบสมัครและคืนโควตาเรียบร้อยแล้ว'
    } catch (failure) {
      if (failure.status === 401) emit('session-expired')
      else error.value = failure.message
    } finally {
      saving.value = false
    }
    return
  }
  if (!canReview.value) return
  const approving = action === 'approve'
  const row = reviewed.value
  const eventId = props.eventId
  saving.value = true
  error.value = ''
  try {
    const result = await reviewSlip(eventId, row, action)
    emit('update-registrations', eventId, props.registrations.map((item) => item.id === row.id ? { ...item, ...result } : item))
    notice.value = approving
      ? `อนุมัติสลิปและยืนยันใบสมัครแล้ว${result.bibNumber ? ` (BIB: ${result.bibNumber})` : ''}`
      : 'บันทึกผลไม่อนุมัติแล้ว ใบสมัครยังรอชำระเงิน'
  } catch (failure) {
    if (failure.status === 401) emit('session-expired')
    else {
      error.value = failure.message
      if (failure.status === 409) {
        try {
          const latest = await loadDatabaseEvent(eventId)
          emit('update-registrations', eventId, latest.registrations)
        } catch (refreshFailure) {
          if (refreshFailure.status === 401) emit('session-expired')
          else error.value = refreshFailure.message
        }
      }
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section v-if="reviewed" class="admin-panel" aria-labelledby="slip-review-heading">
    <button class="back-link" type="button" :disabled="saving" @click="openReview(null)"><AppIcon name="arrow-left" :size="14" /> รายชื่อผู้สมัคร</button>
    <div class="section-heading">
      <h2 id="slip-review-heading" ref="heading" tabindex="-1">ตรวจสอบสลิป</h2>
      <span v-if="reviewed.slipStatus" class="status" :class="{positive: reviewed.slipStatus === 'APPROVED'}">{{ slipLabels[reviewed.slipStatus] || reviewed.slipStatus }}</span>
    </div>
    <p v-if="error" class="message message-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="message message-success" role="status">{{ notice }}</p>
    <div class="slip-review-grid">
      <div class="slip-preview">
        <template v-if="reviewed.slipId">
          <p v-if="imageState === 'loading'" class="muted" role="status">กำลังโหลดรูปสลิป…</p>
          <p v-else-if="imageState === 'error'" role="alert">{{ imageErrorText || 'เปิดไฟล์สลิปไม่ได้ กรุณาตรวจไฟล์และการเชื่อมต่อพื้นที่จัดเก็บ' }}</p>
          <img v-else-if="imageState === 'ready' && slipBlobUrl" :key="reviewed.slipId" :src="slipBlobUrl" alt="หลักฐานการชำระเงิน">
        </template>
        <p v-else class="muted">ยังไม่มีสลิปสำหรับใบสมัครนี้</p>
      </div>
      <div class="slip-review-details">
        <dl class="read-grid">
          <div><dt>ใบสมัคร</dt><dd>{{ reviewed.id }}</dd></div>
          <div><dt>ผู้สมัคร</dt><dd>{{ reviewed.name }}</dd></div>
          <div v-if="reviewed.ageGroupName"><dt>รุ่นอายุ</dt><dd>{{ reviewed.ageGroupName }}</dd></div>
          <div v-if="reviewed.accessoriesSummary"><dt>เสื้อ / ของที่ระลึก</dt><dd>{{ reviewed.accessoriesSummary }}</dd></div>
          <div v-if="reviewed.tel"><dt>เบอร์โทรศัพท์</dt><dd>{{ reviewed.tel }}</dd></div>
          <div><dt>ยอดที่ต้องชำระ</dt><dd>{{ reviewed.amount }} บาท</dd></div>
          <div><dt>การชำระเงิน</dt><dd>{{ paymentLabels[reviewed.paymentStatus] || reviewed.paymentStatus }}</dd></div>
          <div v-if="reviewed.recipientName || reviewed.recipientMasked" class="span-all">
            <dt>บัญชีรับเงินของงาน</dt>
            <dd>{{ reviewed.recipientName || 'พร้อมเพย์' }}<span v-if="reviewed.recipientMasked" class="muted"> ({{ reviewed.recipientMasked }})</span></dd>
          </div>
          <div v-if="reviewed.slipUploadedAt" class="span-all"><dt>เวลาที่ส่งสลิป (เวลาไทย)</dt><dd>{{ slipDateFormat.format(new Date(reviewed.slipUploadedAt)) }}</dd></div>
        </dl>
        <a v-if="imageState === 'ready' && slipBlobUrl" class="back-link" :href="slipBlobUrl" target="_blank" rel="noopener noreferrer">เปิดรูปขนาดเต็ม <AppIcon name="arrow-up-right" :size="14" /></a>
        <div v-if="canReview" class="slip-review-actions">
          <p class="muted">ตรวจยอดและบัญชีผู้รับกับรายการโอนก่อนอนุมัติ</p>
          <div class="publication-actions">
            <button type="button" class="secondary-button" :disabled="saving || imageState === 'loading'" @click="submitDecision('reject')">ไม่อนุมัติ</button>
            <button type="button" class="primary-button" :disabled="saving || imageState !== 'ready'" @click="submitDecision('approve')">{{ saving ? 'กำลังบันทึก…' : 'อนุมัติ' }}</button>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section v-else class="admin-panel" aria-labelledby="registrations-heading">
    <div class="section-heading">
      <h2 id="registrations-heading" ref="heading" tabindex="-1">รายชื่อผู้สมัคร</h2>
      <div class="reg-head-tools">
        <span class="muted">{{ shown.length }} จาก {{ registrations.length }} รายการ</span>
        <button type="button" class="secondary-button reg-export-btn" :disabled="!shown.length" @click="exportExcel">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" /></svg>
          <span>Export Excel</span>
        </button>
      </div>
    </div>
    <div class="form-grid three-columns">
      <label>ค้นหาผู้สมัคร <input v-model="query" type="search" placeholder="ชื่อ เลขใบสมัคร หรือ BIB"></label>
      <label>ระยะ <select v-model="distance"><option value="">ทุกระยะ</option><option v-for="item in distances" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
      <label>การชำระเงิน <select v-model="payment"><option value="">ทุกสถานะ</option><option v-for="(label, value) in paymentLabels" :key="value" :value="value">{{ label }}</option></select></label>
    </div>
    <div v-if="shown.length" class="table-scroll registration-table">
      <table>
        <thead><tr><th scope="col">ใบสมัคร</th><th scope="col">ผู้สมัคร</th><th scope="col">เบอร์โทรศัพท์</th><th scope="col">BIB</th><th scope="col">ระยะ</th><th scope="col">เสื้อ / ของที่ระลึก</th><th scope="col">สถานะสมัคร</th><th scope="col">การชำระเงิน</th><th scope="col">ยอด (บาท)</th><th scope="col">จัดการ</th></tr></thead>
        <tbody>
          <tr v-for="row in shown" :key="row.id">
            <td><strong>#{{ row.id }}</strong></td>
            <td><strong>{{ row.name }}</strong><div v-if="row.ageGroupName" class="muted" style="font-size: 11.5px;">{{ row.ageGroupName }}</div></td>
            <td><span v-if="row.tel">{{ row.tel }}</span><span v-else class="muted">—</span></td>
            <td><strong v-if="row.bibNumber">{{ row.bibNumber }}</strong><span v-else class="muted">ยังไม่ได้จัดเลข</span></td>
            <td>{{ distances.find(({ id }) => id === row.distanceId)?.name || '—' }}</td>
            <td><span v-if="row.accessoriesSummary">{{ row.accessoriesSummary }}</span><span v-else class="muted">—</span></td>
            <td>{{ registrationLabels[row.registrationStatus] || row.registrationStatus }}</td>
            <td><span class="status" :class="{ positive: ['PAID', 'FREE'].includes(row.paymentStatus) }">{{ paymentLabels[row.paymentStatus] || row.paymentStatus }}</span></td>
            <td>{{ row.amount }}</td>
            <td style="white-space: nowrap;">
              <div class="reg-row-actions">
                <button v-if="row.slipId" type="button" class="secondary-button reg-slip-btn" :aria-label="`ดูสลิปของ ${row.name} ใบสมัคร ${row.id}`" @click="openReview(row.id)">ดูสลิป</button>
                <button v-if="isCancellablePending(row)" type="button" class="secondary-button reg-cancel-btn" :disabled="saving" @click="promptCancelRegistration(row)">ยกเลิก</button>
                <span v-if="!row.slipId && !isCancellablePending(row)" class="muted">—</span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="muted field-note">{{ registrations.length ? 'ไม่พบรายชื่อที่ตรงกับตัวกรอง' : 'ยังไม่มีผู้สมัครในกิจกรรมนี้' }}</p>
  </section>
  <ConfirmModal
    :open="confirmDialog.open"
    :title="confirmDialog.title"
    :message="confirmDialog.message"
    :confirm-text="confirmDialog.confirmText"
    :tone="confirmDialog.tone"
    @confirm="performDecision"
    @cancel="closeConfirm"
  />
</template>

<style scoped>
.reg-head-tools {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.reg-export-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 5px 12px;
  font-size: 12.5px;
}
.reg-row-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.reg-slip-btn,
.reg-cancel-btn {
  min-height: 30px;
  padding: 4px 12px;
  font-size: 12.5px;
  white-space: nowrap;
}
.reg-cancel-btn {
  color: #b42318;
  border-color: #f3c4c0;
}
.reg-cancel-btn:hover:not(:disabled) {
  background: #fef3f2;
  border-color: #e6958e;
}
.registration-table table {
  width: 100%;
  min-width: 0;
}
.registration-table th,
.registration-table td {
  padding: 10px 10px;
  font-size: 13px;
  vertical-align: middle;
  white-space: nowrap;
}
.registration-table td:first-child {
  min-width: 0;
  white-space: nowrap;
}
.registration-table td:nth-child(6) {
  white-space: normal;
  min-width: 140px;
}
</style>
