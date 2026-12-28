<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../account/authClient.js'
import { savePromptPayQrImage } from '../utils/savePromptPayQr.js'
import ConfirmModal from '../components/ConfirmModal.vue'
import AppIcon from '../components/AppIcon.vue'

const emit = defineEmits(['session-expired'])

const items = ref([])
const loading = ref(true)
const saving = ref(false)
const updatingId = ref(null)
const error = ref('')
const notice = ref('')
const displayName = ref('')
const promptpayId = ref('')
const confirmDialog = ref({ open: false, title: '', message: '', confirmText: 'ยืนยัน', tone: 'danger', onConfirm: null })

async function loadAccounts() {
  loading.value = true
  error.value = ''
  try {
    const result = await api('/api/admin/promptpay')
    items.value = result.items || []
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function createAccount() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await api('/api/admin/promptpay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: displayName.value,
        promptpayId: promptpayId.value,
      }),
    })
    items.value = [result.item, ...items.value]
    displayName.value = ''
    promptpayId.value = ''
    notice.value = 'เพิ่มบัญชีพร้อมเพย์เรียบร้อยแล้ว สามารถเลือกใช้ในหน้าสร้างกิจกรรมได้ทันที'
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
  } finally {
    saving.value = false
  }
}

function askToggle(item) {
  const nextActive = !item.isActive
  confirmDialog.value = {
    open: true,
    title: nextActive ? 'เปิดใช้งานบัญชีรับเงิน?' : 'ปิดใช้งานบัญชีรับเงิน?',
    message: nextActive
      ? `ต้องการเปิดใช้งานบัญชี “${item.displayName}” (${item.promptpayIdMasked}) เพื่อให้เลือกใช้ในกิจกรรมหรือไม่?`
      : `ต้องการปิดใช้งานบัญชี “${item.displayName}” (${item.promptpayIdMasked}) หรือไม่?`,
    confirmText: nextActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน',
    tone: nextActive ? 'primary' : 'danger',
    onConfirm: () => toggleAccount(item, nextActive),
  }
}

function closeConfirm() {
  confirmDialog.value = { ...confirmDialog.value, open: false, onConfirm: null }
}

async function runConfirm() {
  const fn = confirmDialog.value.onConfirm
  closeConfirm()
  if (fn) await fn()
}

async function toggleAccount(item, nextActive) {
  updatingId.value = item.id
  error.value = ''
  notice.value = ''
  try {
    const result = await api(`/api/admin/promptpay/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: nextActive }),
    })
    items.value = items.value.map((row) => (row.id === item.id ? result.item : row))
    notice.value = nextActive ? 'เปิดใช้งานบัญชีแล้ว' : 'ปิดใช้งานบัญชีแล้ว'
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
  } finally {
    updatingId.value = null
  }
}

function idTypeLabel(len) {
  if (len === 10) return 'เบอร์โทรศัพท์'
  if (len === 13) return 'เลขบัตร ปชช. / นิติบุคคล'
  if (len === 15) return 'e-Wallet'
  return 'พร้อมเพย์'
}

const testQrModal = ref({
  open: false,
  item: null,
  amount: '1',
  loading: false,
  error: '',
  qr: null,
  savingImage: false,
})

const testQrSrc = computed(() =>
  testQrModal.value.qr?.svg
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(testQrModal.value.qr.svg)
    : '',
)

async function fetchTestQr() {
  const item = testQrModal.value.item
  if (!item) return
  const num = Number(testQrModal.value.amount)
  if (!Number.isFinite(num) || num <= 0) {
    testQrModal.value.error = 'กรุณาระบุจำนวนเงินทดสอบมากกว่า 0 บาท'
    testQrModal.value.qr = null
    return
  }
  testQrModal.value.loading = true
  testQrModal.value.error = ''
  try {
    const result = await api(`/api/admin/promptpay/${item.id}/test-qr?amount=${encodeURIComponent(num.toFixed(2))}`)
    testQrModal.value.qr = result
  } catch (err) {
    if (err.status === 401) {
      testQrModal.value.open = false
      emit('session-expired')
      return
    }
    testQrModal.value.qr = null
    testQrModal.value.error = err.message
  } finally {
    testQrModal.value.loading = false
  }
}

function openTestQr(item) {
  testQrModal.value = {
    open: true,
    item,
    amount: '1',
    loading: false,
    error: '',
    qr: null,
    savingImage: false,
  }
  fetchTestQr()
}

function setQuickAmount(val) {
  testQrModal.value.amount = String(val)
  fetchTestQr()
}

function closeTestQr() {
  testQrModal.value.open = false
}

async function downloadTestQr() {
  const qr = testQrModal.value.qr
  if (!qr?.svg || testQrModal.value.savingImage) return
  testQrModal.value.savingImage = true
  try {
    await savePromptPayQrImage({
      svg: qr.svg,
      amount: qr.amount,
      recipientName: qr.recipientName,
      title: 'ทดสอบ QR พร้อมเพย์',
    })
  } catch {
    testQrModal.value.error = 'บันทึกรูป QR ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    testQrModal.value.savingImage = false
  }
}

onMounted(loadAccounts)
</script>

<template>
  <section class="pp-view">
    <header class="page-heading">
      <div>
        <p class="page-eyebrow">PAYMENT RECIPIENT</p>
        <h1>บัญชีรับเงินค่าสมัคร</h1>
        <p>เพิ่มและจัดการบัญชีพร้อมเพย์ของคุณ (แต่ละบัญชีจะเห็นเฉพาะรายการที่ตนเองเป็นคนสร้าง)</p>
      </div>
    </header>

    <p v-if="error" class="message message-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="message message-success" role="status">{{ notice }}</p>

    <form class="admin-panel pp-form" @submit.prevent="createAccount">
      <h2>+ เพิ่มบัญชีพร้อมเพย์ใหม่</h2>
      <div class="form-grid setup-fields">
        <label>ชื่อบัญชีผู้รับ *<input v-model="displayName" maxlength="150" placeholder="เช่น ชมรมกรีฑา มมส." required></label>
        <label>รหัสพร้อมเพย์ (10, 13 หรือ 15 หลัก) *<input v-model="promptpayId" inputmode="numeric" maxlength="20" placeholder="เช่น 0812345678" required></label>
      </div>
      <div class="pp-form-actions">
        <button type="submit" class="primary-button" :disabled="saving">
          {{ saving ? 'กำลังบันทึก…' : 'บันทึกบัญชีรับเงิน' }}
        </button>
      </div>
    </form>

    <section class="admin-panel event-list-panel" aria-labelledby="pp-list-title">
      <div class="event-list-header">
        <div>
          <h2 id="pp-list-title">บัญชีพร้อมเพย์ของคุณ</h2>
          <p class="muted">แสดงเฉพาะบัญชีที่สร้างโดยบัญชีผู้ดูแลนี้ (ใช้ตาราง PromptPay_Recipient)</p>
        </div>
      </div>

      <p v-if="loading" class="event-empty muted" role="status">กำลังโหลดรายการบัญชี…</p>
      <div v-else-if="items.length" class="table-scroll">
        <table class="event-table" role="table" aria-labelledby="pp-list-title">
          <thead>
            <tr>
              <th scope="col">ชื่อบัญชีผู้รับ</th>
              <th scope="col">ประเภท</th>
              <th scope="col">รหัสพร้อมเพย์</th>
              <th scope="col">สถานะ</th>
              <th scope="col">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td class="event-title-cell"><strong>{{ item.displayName }}</strong></td>
              <td>{{ idTypeLabel(item.idLength) }}</td>
              <td><code>{{ item.promptpayIdMasked }}</code></td>
              <td>
                <span class="status-pill" :class="item.isActive ? 'status-open' : 'status-done'">
                  {{ item.isActive ? 'ใช้งานอยู่' : 'ปิดใช้งาน' }}
                </span>
              </td>
              <td class="pp-action-cell">
                <div class="pp-action-group">
                  <button
                    type="button"
                    class="secondary-button pp-toggle-btn"
                    @click="openTestQr(item)"
                  >
                    ทดสอบ QR
                  </button>
                  <button
                    type="button"
                    class="secondary-button pp-toggle-btn"
                    :disabled="updatingId === item.id"
                    @click="askToggle(item)"
                  >
                    {{ updatingId === item.id ? 'กำลังบันทึก…' : (item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน') }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="event-empty muted">ยังไม่มีบัญชีพร้อมเพย์ที่สร้างโดยบัญชีนี้ กรอกฟอร์มด้านบนเพื่อเพิ่มบัญชีแรก</p>
    </section>

    <div v-if="testQrModal.open" class="pp-qr-backdrop" role="dialog" aria-modal="true" aria-labelledby="pp-qr-title" @click.self="closeTestQr">
      <div class="pp-qr-card">
        <div class="pp-qr-head">
          <div>
            <p class="page-eyebrow" style="margin-bottom: 2px;">TEST PROMPTPAY QR</p>
            <h3 id="pp-qr-title">ทดสอบสร้าง QR พร้อมเพย์</h3>
          </div>
          <button type="button" class="pp-qr-close" aria-label="ปิด" @click="closeTestQr">
            <AppIcon name="x" :size="18" />
          </button>
        </div>

        <p v-if="testQrModal.item" class="pp-qr-account">
          <strong>{{ testQrModal.item.displayName }}</strong>
          <span>{{ idTypeLabel(testQrModal.item.idLength) }} · <code>{{ testQrModal.item.promptpayIdMasked }}</code></span>
        </p>

        <form class="pp-qr-form" @submit.prevent="fetchTestQr">
          <label>
            <span>จำนวนเงินทดสอบ (บาท)</span>
            <div class="pp-qr-input-row">
              <input v-model="testQrModal.amount" type="number" step="0.01" min="0.01" max="99999999" required>
              <button type="submit" class="primary-button pp-qr-gen-btn" :disabled="testQrModal.loading">
                {{ testQrModal.loading ? 'กำลังสร้าง…' : 'สร้าง QR' }}
              </button>
            </div>
          </label>
          <div class="pp-qr-presets">
            <button v-for="amt in [1, 10, 50, 100]" :key="amt" type="button" class="pp-qr-preset" :class="{ 'is-active': Number(testQrModal.amount) === amt }" @click="setQuickAmount(amt)">
              ฿{{ amt }}
            </button>
          </div>
        </form>

        <p v-if="testQrModal.error" class="message message-error" role="alert">{{ testQrModal.error }}</p>

        <div class="pp-qr-preview">
          <p v-if="testQrModal.loading" class="muted" role="status">กำลังสร้าง QR Code…</p>
          <template v-else-if="testQrSrc">
            <img :src="testQrSrc" alt="QR พร้อมเพย์สำหรับทดสอบสแกน" class="pp-qr-img">
            <p class="pp-qr-meta">
              <strong>{{ testQrModal.qr.recipientName }}</strong><br>
              <span>ยอดชำระ ฿{{ Number(testQrModal.qr.amount).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}</span>
            </p>
            <button type="button" class="secondary-button pp-qr-save-btn" :disabled="testQrModal.savingImage" @click="downloadTestQr">
              {{ testQrModal.savingImage ? 'กำลังบันทึก…' : 'บันทึกรูป QR' }}
            </button>
          </template>
        </div>

        <p class="pp-qr-hint">ใช้แอปธนาคารสแกนทดสอบเพื่อยืนยันว่าชื่อผู้รับและยอดเงินแสดงถูกต้องก่อนนำไปผูกกับกิจกรรมจริง</p>
      </div>
    </div>

    <ConfirmModal
      :open="confirmDialog.open"
      :title="confirmDialog.title"
      :message="confirmDialog.message"
      :confirm-text="confirmDialog.confirmText"
      :tone="confirmDialog.tone"
      @confirm="runConfirm"
      @cancel="closeConfirm"
    />
  </section>
</template>

<style scoped>
.pp-view { display: grid; gap: 16px; }
.pp-form { display: grid; gap: 12px; }
.pp-form h2 { font-size: 16px; font-weight: 800; }
.pp-form-actions { display: flex; justify-content: flex-end; }
.pp-action-cell { text-align: right; white-space: nowrap; }
.pp-action-group { display: inline-flex; align-items: center; gap: 6px; }
.pp-toggle-btn { min-height: 32px; padding: 4px 12px; font-size: 12px; }

.pp-qr-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(24, 10, 14, 0.56);
  backdrop-filter: blur(3px);
}

.pp-qr-card {
  width: min(100%, 420px);
  max-height: calc(100dvh - 40px);
  overflow-y: auto;
  display: grid;
  gap: 14px;
  padding: 22px;
  border-radius: 14px;
  background: #ffffff;
  color: #271b1d;
  box-shadow: 0 24px 56px rgba(24, 10, 14, 0.28);
}

.pp-qr-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.pp-qr-head h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
}

.pp-qr-close {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid #e7dddb;
  border-radius: 8px;
  background: #ffffff;
  color: #4f4144;
  cursor: pointer;
}

.pp-qr-close:hover {
  background: #fbecef;
  color: #c22133;
}

.pp-qr-account {
  margin: 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: #faf7f6;
  border: 1px solid #ece2e0;
  display: grid;
  gap: 2px;
  font-size: 13px;
}

.pp-qr-account span {
  font-size: 12px;
  color: #6b5b5e;
}

.pp-qr-form {
  display: grid;
  gap: 8px;
}

.pp-qr-form label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  font-weight: 700;
  color: #3d2e31;
}

.pp-qr-input-row {
  display: flex;
  gap: 8px;
}

.pp-qr-input-row input {
  flex: 1;
  min-width: 0;
  min-height: 38px;
  padding: 6px 10px;
  border: 1px solid #e4dad8;
  border-radius: 6px;
  font: inherit;
  font-size: 13.5px;
  font-variant-numeric: tabular-nums;
}

.pp-qr-gen-btn {
  min-height: 38px;
  padding: 6px 16px;
  white-space: nowrap;
}

.pp-qr-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.pp-qr-preset {
  min-height: 28px;
  padding: 2px 12px;
  border: 1px solid #e4d4d7;
  border-radius: 999px;
  background: #ffffff;
  color: #4f4144;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.pp-qr-preset.is-active {
  background: #c22133;
  border-color: #c22133;
  color: #ffffff;
}

.pp-qr-preview {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 18px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px dashed #dfd3d5;
  text-align: center;
}

.pp-qr-img {
  display: block;
  width: 210px;
  height: 210px;
  border-radius: 6px;
  border: 1px solid #ece2e0;
}

.pp-qr-meta {
  margin: 0;
  font-size: 13px;
  color: #4f4144;
}

.pp-qr-save-btn {
  min-height: 34px;
  padding: 6px 16px;
  font-size: 12.5px;
}

.pp-qr-hint {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: #7e7073;
  text-align: center;
}
</style>
