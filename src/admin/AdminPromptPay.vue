<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../account/authClient.js'
import ConfirmModal from '../components/ConfirmModal.vue'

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
                <button
                  type="button"
                  class="secondary-button pp-toggle-btn"
                  :disabled="updatingId === item.id"
                  @click="askToggle(item)"
                >
                  {{ updatingId === item.id ? 'กำลังบันทึก…' : (item.isActive ? 'ปิดใช้งาน' : 'เปิดใช้งาน') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="event-empty muted">ยังไม่มีบัญชีพร้อมเพย์ที่สร้างโดยบัญชีนี้ กรอกฟอร์มด้านบนเพื่อเพิ่มบัญชีแรก</p>
    </section>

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
.pp-action-cell { text-align: right; }
.pp-toggle-btn { min-height: 32px; padding: 4px 12px; font-size: 12px; }
</style>
