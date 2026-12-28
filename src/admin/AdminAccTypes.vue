<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../account/authClient.js'
import ConfirmModal from '../components/ConfirmModal.vue'
import ResultModal from '../components/ResultModal.vue'

const emit = defineEmits(['updated', 'session-expired'])

const items = ref([])
const loading = ref(true)
const saving = ref(false)
const newLabel = ref('')
const editingId = ref(null)
const editLabel = ref('')
const busyId = ref(null)
const error = ref('')
const confirmDialog = ref({ open: false, title: '', message: '', confirmText: 'ลบรายการ', tone: 'danger', onConfirm: null })
const resultModal = ref({ open: false, tone: 'success', title: '', message: '' })

function showResult(tone, title, message = '') {
  resultModal.value = { open: true, tone, title, message }
}

function syncList(nextItems) {
  items.value = nextItems || []
  emit('updated', items.value)
}

async function loadTypes() {
  loading.value = true
  error.value = ''
  try {
    const res = await api('/api/admin/acc-types')
    syncList(res.items || [])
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

async function createType() {
  const label = newLabel.value.trim()
  if (!label || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const res = await api('/api/admin/acc-types', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    })
    syncList(res.items)
    newLabel.value = ''
    showResult('success', 'เพิ่มประเภทสำเร็จ', `เพิ่มประเภท “${label}” เรียบร้อยแล้ว`)
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
    showResult('error', 'เพิ่มประเภทไม่สำเร็จ', err.message)
  } finally {
    saving.value = false
  }
}

function startEdit(item) {
  editingId.value = item.id
  editLabel.value = item.label
  error.value = ''
}

function cancelEdit() {
  editingId.value = null
  editLabel.value = ''
}

async function saveEdit(item) {
  const label = editLabel.value.trim()
  if (!label || busyId.value) return
  if (label === item.label) {
    cancelEdit()
    return
  }
  busyId.value = item.id
  error.value = ''
  try {
    const res = await api(`/api/admin/acc-types/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label }),
    })
    syncList(res.items)
    cancelEdit()
    showResult('success', 'บันทึกสำเร็จ', `เปลี่ยนชื่อเป็น “${label}” เรียบร้อยแล้ว`)
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
    showResult('error', 'บันทึกไม่สำเร็จ', err.message)
  } finally {
    busyId.value = null
  }
}

function askDelete(item) {
  if (item.usageCount > 0 || busyId.value) return
  confirmDialog.value = {
    open: true,
    title: 'ยืนยันลบประเภทของที่ระลึก',
    message: `ต้องการลบประเภท “${item.label}” ออกจากข้อมูลหลักหรือไม่?`,
    confirmText: 'ลบประเภท',
    tone: 'danger',
    onConfirm: () => deleteType(item),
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

async function deleteType(item) {
  busyId.value = item.id
  error.value = ''
  try {
    const res = await api(`/api/admin/acc-types/${encodeURIComponent(item.id)}`, {
      method: 'DELETE',
    })
    syncList(res.items)
    showResult('success', 'ลบสำเร็จ', `ลบประเภท “${item.label}” เรียบร้อยแล้ว`)
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
    showResult('error', 'ลบไม่สำเร็จ', err.message)
  } finally {
    busyId.value = null
  }
}

onMounted(loadTypes)
</script>

<template>
  <section class="acctypes-view">
    <header class="page-heading">
      <div>
        <p class="page-eyebrow">ACCESSORY CATALOG</p>
        <h1>ประเภทของที่ระลึก</h1>
        <p>จัดการประเภทเสื้อแข่งขัน เหรียญรางวัล และของที่ระลึกสำหรับให้ผู้จัดเลือกใช้ในแต่ละระยะวิ่ง</p>
      </div>
    </header>

    <p v-if="error" class="message message-error" role="alert">{{ error }}</p>

    <form class="admin-panel at-form" @submit.prevent="createType">
      <h2>+ เพิ่มประเภทของที่ระลึกใหม่</h2>
      <div class="at-add-row">
        <label class="at-add-input">
          <span>ชื่อประเภท *</span>
          <input v-model="newLabel" maxlength="100" placeholder="เช่น เสื้อแข่งขัน, เสื้อ Finisher, เหรียญรางวัล, ผ้าขนหนู" required>
        </label>
        <button type="submit" class="primary-button at-add-btn" :disabled="saving || !newLabel.trim()">
          {{ saving ? 'กำลังบันทึก…' : 'เพิ่มประเภท' }}
        </button>
      </div>
    </form>

    <section class="admin-panel event-list-panel" aria-labelledby="at-list-title">
      <div class="event-list-header">
        <div>
          <h2 id="at-list-title">รายการประเภทของที่ระลึก ({{ items.length }})</h2>
          <p class="muted">ประเภทที่ถูกผูกกับกิจกรรมแล้วจะไม่สามารถลบออกได้ แต่ยังแก้ไขชื่อได้</p>
        </div>
      </div>

      <p v-if="loading" class="event-empty muted" role="status">กำลังโหลดข้อมูลประเภทของที่ระลึก…</p>
      <div v-else-if="items.length" class="table-scroll">
        <table class="event-table" role="table" aria-labelledby="at-list-title">
          <thead>
            <tr>
              <th scope="col">ชื่อประเภท</th>
              <th scope="col">การใช้งานในกิจกรรม</th>
              <th scope="col" style="text-align: right;">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td class="event-title-cell">
                <form v-if="editingId === item.id" class="at-inline-edit" @submit.prevent="saveEdit(item)">
                  <input v-model="editLabel" maxlength="100" aria-label="แก้ไขชื่อประเภท" required>
                  <button type="submit" class="primary-button at-sm-btn" :disabled="busyId === item.id">บันทึก</button>
                  <button type="button" class="secondary-button at-sm-btn" :disabled="busyId === item.id" @click="cancelEdit">ยกเลิก</button>
                </form>
                <strong v-else>{{ item.label }}</strong>
              </td>
              <td>
                <span class="status-pill" :class="item.usageCount > 0 ? 'status-open' : 'status-draft'">
                  {{ item.usageCount > 0 ? `ใช้งานอยู่ ${item.usageCount} รายการ` : 'ยังไม่ถูกใช้งาน' }}
                </span>
              </td>
              <td>
                <div class="at-row-actions">
                  <button
                    v-if="editingId !== item.id"
                    type="button"
                    class="secondary-button at-sm-btn"
                    :disabled="Boolean(busyId)"
                    @click="startEdit(item)"
                  >
                    แก้ไขชื่อ
                  </button>
                  <button
                    type="button"
                    class="remove-button at-sm-btn"
                    :disabled="item.usageCount > 0 || Boolean(busyId)"
                    :title="item.usageCount > 0 ? 'ไม่สามารถลบได้เนื่องจากถูกใช้งานอยู่ในกิจกรรม' : 'ลบประเภทนี้'"
                    @click="askDelete(item)"
                  >
                    ลบ
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="event-empty muted">ยังไม่มีประเภทของที่ระลึกในระบบ</p>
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
    <ResultModal
      :open="resultModal.open"
      :tone="resultModal.tone"
      :title="resultModal.title"
      :message="resultModal.message"
      @close="resultModal.open = false"
    />
  </section>
</template>

<style scoped>
.acctypes-view {
  display: grid;
  gap: 16px;
}
.at-form {
  display: grid;
  gap: 12px;
}
.at-form h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 800;
}
.at-add-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 10px;
}
.at-add-input {
  flex: 1;
  min-width: 240px;
}
.at-add-btn {
  min-height: 40px;
  padding: 8px 18px;
  white-space: nowrap;
}
.at-inline-edit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.at-inline-edit input {
  max-width: 260px;
  min-height: 34px;
  padding: 5px 10px;
}
.at-row-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
}
.at-sm-btn {
  min-height: 32px;
  padding: 4px 12px;
  font-size: 12.5px;
  white-space: nowrap;
}
</style>
