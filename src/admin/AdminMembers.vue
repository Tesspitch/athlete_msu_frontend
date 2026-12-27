<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { api } from '../account/authClient.js'
import ConfirmModal from '../components/ConfirmModal.vue'
import ResultModal from '../components/ResultModal.vue'

const emit = defineEmits(['session-expired'])

const members = ref([])
const searchQuery = ref('')
const hasSearched = ref(false)
const loading = ref(false)
const updatingId = ref(null)
const openMenuId = ref(null)
const error = ref('')
const notice = ref('')
const confirmDialog = ref({ open: false, title: '', message: '', confirmText: 'ยืนยัน', tone: 'primary', onConfirm: null })
const resultModal = ref({ open: false, tone: 'success', title: '', message: '' })

function showResult(tone, title, message = '') {
  resultModal.value = { open: true, tone, title, message }
}

function toggleMenu(id) {
  openMenuId.value = openMenuId.value === id ? null : id
}

function closeMenus() {
  openMenuId.value = null
}

function onDocumentClick(event) {
  if (!event.target.closest?.('.members-menu-wrap')) {
    openMenuId.value = null
  }
}

function onDocumentKeydown(event) {
  if (event.key === 'Escape') openMenuId.value = null
}

const adminCount = computed(() => members.value.filter((m) => m.isAdmin).length)

async function loadMembers(query = searchQuery.value) {
  const trimmed = query.trim()
  error.value = ''
  loading.value = true
  hasSearched.value = Boolean(trimmed)
  try {
    const url = trimmed ? `/api/admin/members?q=${encodeURIComponent(trimmed)}` : '/api/admin/members'
    const result = await api(url)
    members.value = result.items || []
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

function clearSearch() {
  searchQuery.value = ''
  notice.value = ''
  loadMembers('')
}

const roleLabels = {
  ADMIN: 'ผู้ดูแลระบบ (ADMIN)',
  MEMBER: 'ผู้จัดงาน (MEMBER)',
  GUEST: 'ผู้ใช้งานทั่วไป (GUEST)',
}

function askRoleChange(target, nextRole) {
  closeMenus()
  const promoting = nextRole === 'ADMIN'
  const label = roleLabels[nextRole] || nextRole
  confirmDialog.value = {
    open: true,
    title: promoting ? 'ยืนยันตั้งเป็น ADMIN' : `ยืนยันเปลี่ยนสิทธิ์เป็น ${nextRole}`,
    message: `ต้องการเปลี่ยนสิทธิ์ของ “${target.name}” (${target.email}) เป็น ${label} หรือไม่?`,
    confirmText: promoting ? 'ตั้งเป็น ADMIN' : `เปลี่ยนเป็น ${nextRole}`,
    tone: promoting ? 'primary' : 'danger',
    onConfirm: () => updateRole(target, nextRole),
  }
}

function closeConfirm() {
  confirmDialog.value = { ...confirmDialog.value, open: false, onConfirm: null }
}

async function runConfirm() {
  const action = confirmDialog.value.onConfirm
  closeConfirm()
  if (action) await action()
}

async function updateRole(target, nextRole) {
  updatingId.value = target.id
  error.value = ''
  notice.value = ''
  try {
    const result = await api(`/api/admin/members/${target.id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: nextRole }),
    })
    if (nextRole === 'GUEST' && !hasSearched.value) {
      members.value = members.value.filter((item) => item.id !== target.id)
    } else {
      members.value = members.value.map((item) => (item.id === target.id ? result.member : item))
    }
    notice.value = `เปลี่ยนสิทธิ์ของ ${target.email} เป็น ${nextRole} เรียบร้อยแล้ว`
    showResult('success', 'เปลี่ยนสิทธิ์สำเร็จ', notice.value)
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
    showResult('error', 'ดำเนินการไม่สำเร็จ', err.message)
  } finally {
    updatingId.value = null
  }
}

onMounted(() => {
  loadMembers('')
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<template>
  <section class="members-view">
    <header class="page-heading">
      <div>
        <p class="page-eyebrow">MEMBER MANAGEMENT</p>
        <h1>จัดการสมาชิก</h1>
        <p>ค้นหาบัญชีผู้ใช้ด้วยอีเมลหรือชื่อ และกำหนดสิทธิ์ผู้ดูแลระบบ (ADMIN) หรือผู้จัดงาน (MEMBER)</p>
      </div>
    </header>

    <div class="overview-grid members-kpi-grid">
      <article class="kpi-card">
        <div class="kpi-top">
          <span>บัญชีที่แสดง</span>
          <span class="kpi-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          </span>
        </div>
        <strong>{{ String(members.length).padStart(2, '0') }}</strong>
        <small>สูงสุด 50 รายการต่อการค้นหา</small>
      </article>
      <article class="kpi-card">
        <div class="kpi-top">
          <span>ผู้ดูแลระบบ (ADMIN)</span>
          <span class="kpi-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>
          </span>
        </div>
        <strong>{{ String(adminCount).padStart(2, '0') }}</strong>
        <small>ในรายการที่แสดงอยู่</small>
      </article>
    </div>

    <section class="admin-panel event-list-panel" aria-labelledby="members-list-title">
      <div class="event-list-header">
        <div>
          <h2 id="members-list-title">{{ hasSearched ? 'ผลการค้นหาบัญชีสมาชิก' : 'รายชื่อผู้ดูแลและผู้จัดงาน (ADMIN / MEMBER)' }}</h2>
          <p class="muted">{{ hasSearched ? 'เลือกเปลี่ยนสิทธิ์จากเมนูจัดการด้านขวา' : 'แสดงบัญชี ADMIN และ MEMBER · พิมพ์อีเมลเพื่อค้นหาบัญชีอื่นและกำหนดสิทธิ์' }}</p>
        </div>
        <form class="event-list-tools" @submit.prevent="loadMembers()">
          <label class="search-field">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input v-model="searchQuery" type="search" placeholder="ค้นหาอีเมลหรือชื่อ" aria-label="ค้นหาอีเมลหรือชื่อ">
          </label>
          <button type="submit" class="primary-button members-search-btn" :disabled="loading">ค้นหา</button>
          <button v-if="searchQuery" type="button" class="secondary-button members-clear-btn" :disabled="loading" @click="clearSearch">ล้าง</button>
        </form>
      </div>

      <p v-if="loading" class="event-empty muted" role="status">กำลังค้นหาบัญชีสมาชิก…</p>
      <div v-else-if="members.length" class="table-scroll">
        <table class="event-table members-table" role="table" aria-labelledby="members-list-title">
          <thead>
            <tr>
              <th scope="col">ชื่อที่แสดง</th>
              <th scope="col">อีเมล</th>
              <th scope="col">สิทธิ์ปัจจุบัน</th>
              <th scope="col">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in members" :key="item.id">
              <td class="event-title-cell">
                <strong>{{ item.name }}</strong>
              </td>
              <td>{{ item.email }}</td>
              <td>
                <span class="status-pill" :class="item.isAdmin ? 'status-admin' : item.roleName === 'MEMBER' ? 'status-member' : 'status-done'">{{ item.roleName }}</span>
              </td>
              <td class="members-action-cell">
                <span v-if="item.isSelf" class="muted">บัญชีของคุณ</span>
                <div v-else class="members-menu-wrap">
                  <button
                    type="button"
                    class="members-menu-trigger"
                    :aria-expanded="openMenuId === item.id"
                    aria-haspopup="menu"
                    :aria-label="`จัดการสิทธิ์ของ ${item.name}`"
                    title="จัดการสิทธิ์"
                    :disabled="updatingId === item.id"
                    @click.stop="toggleMenu(item.id)"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      <circle cx="12" cy="5" r="2" />
                      <circle cx="12" cy="12" r="2" />
                      <circle cx="12" cy="19" r="2" />
                    </svg>
                  </button>
                  <div v-if="openMenuId === item.id" class="members-menu-dropdown" role="menu">
                    <button
                      v-if="!item.isAdmin"
                      type="button"
                      class="members-menu-item is-accent"
                      role="menuitem"
                      @click="askRoleChange(item, 'ADMIN')"
                    >ตั้งเป็น ADMIN</button>
                    <button
                      v-if="item.roleName !== 'MEMBER'"
                      type="button"
                      class="members-menu-item"
                      role="menuitem"
                      @click="askRoleChange(item, 'MEMBER')"
                    >เปลี่ยนเป็น MEMBER</button>
                    <button
                      v-if="item.roleName !== 'GUEST'"
                      type="button"
                      class="members-menu-item"
                      role="menuitem"
                      @click="askRoleChange(item, 'GUEST')"
                    >เปลี่ยนเป็น GUEST</button>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="event-empty muted">{{ hasSearched ? 'ไม่พบบัญชีที่ตรงกับคำค้นหา' : 'ยังไม่มีบัญชี ADMIN อื่นในระบบ' }}</p>

      <footer class="event-list-footer">
        <span>แสดง {{ members.length }} บัญชี</span>
        <span>สิทธิ์จะมีผลทันทีหลังบันทึก</span>
      </footer>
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
.members-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.members-search-btn,
.members-clear-btn { min-height: 38px; height: 38px; padding: 0 14px; border-radius: 8px; }
.members-action-cell { text-align: right; white-space: nowrap; }
.members-table { overflow: visible; }
.members-view :deep(.table-scroll) { overflow: visible; }
.members-menu-wrap { position: relative; display: inline-block; }
.members-menu-trigger {
  display: inline-grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid #e4dad8;
  border-radius: 6px;
  background: #ffffff;
  color: #5b4c4f;
  cursor: pointer;
}
.members-menu-trigger:hover,
.members-menu-trigger[aria-expanded="true"] {
  background: #fbecef;
  border-color: #ebc2c9;
  color: #c22133;
}
.members-menu-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 30;
  min-width: 170px;
  display: grid;
  padding: 5px;
  border: 1px solid #e6dcda;
  border-radius: 8px;
  background: #ffffff;
  box-shadow: 0 12px 28px rgba(35, 15, 21, 0.14);
}
.members-menu-item {
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: #271b1d;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
}
.members-menu-item:hover { background: #f8f2f3; }
.members-menu-item.is-accent { color: #c22133; }
.members-menu-item.is-accent:hover { background: #fbecef; }
.status-admin { background: #fbecef; color: #c22133; }
.status-member { background: #e8f0fe; color: #1d4ed8; }
@media (max-width: 650px) {
  .members-kpi-grid { grid-template-columns: 1fr; }
}
</style>
