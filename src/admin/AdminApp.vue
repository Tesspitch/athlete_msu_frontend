<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import EventDescription from './EventDescription.vue'
import EventDistances from './EventDistances.vue'
import EventRegistrations from './EventRegistrations.vue'
import EventOverview from './EventOverview.vue'
import AdminMembers from './AdminMembers.vue'
import AdminHomeEditor from './AdminHomeEditor.vue'
import AdminPromptPay from './AdminPromptPay.vue'
import AdminAccTypes from './AdminAccTypes.vue'
import ConfirmModal from '../components/ConfirmModal.vue'
import LeaveConfirmModal from '../components/LeaveConfirmModal.vue'
import ResultModal from '../components/ResultModal.vue'
import ImageCropModal from '../components/ImageCropModal.vue'
import ThaiDatePicker from '../components/ThaiDatePicker.vue'
import AppIcon from '../components/AppIcon.vue'
import { newEvent, validateEvent } from './eventDrafts.js'
import { apiCredentials, apiUrl } from '../config/api.js'
import { optimizeImageFile } from '../utils/imageOptimize.js'
import { useBrand } from '../composables/useBrand.js'

const { brand } = useBrand()
import { loadDatabaseAdmin, saveDatabaseEvent } from './adminApi.js'
import { currentMember, loginLink, logout } from '../account/authClient.js'

const events = ref([])
const editor = ref(null)
const mode = ref('list')
const tab = ref('general')
const notice = ref('')
const error = ref('')
const errorNotice = ref(null)
const publication = ref(null)
const catalog = ref(null)
const loading = ref(true)
const saving = ref(false)
const uploadingCover = ref(false)
const coverError = ref('')
const descriptionVersion = ref(0)
const promptpayAccounts = ref([])
const member = ref(null)
const canAccessWorkspace = computed(() =>
  Boolean(member.value?.isAdmin || member.value?.canManageEvents || member.value?.roleName === 'MEMBER'),
)
const searchQuery = ref('')
const statusFilter = ref('ALL')
const activeSection = ref('events')
const isMobile = () => window.matchMedia('(max-width: 740px)').matches
const sidebarOpen = ref(!isMobile())
function closeSidebarOnMobile() {
  if (isMobile()) sidebarOpen.value = false
}
const editTabs = [
  { id: 'general', text: 'ข้อมูลทั่วไป' },
  { id: 'details', text: 'รายละเอียด' },
  { id: 'distances', text: 'ระยะและของที่ระลึก' },
]
const viewTabs = [...editTabs, { id: 'registrations', text: 'รายชื่อผู้สมัคร' }]
const statusLabels = { DRAFT: 'แบบร่าง', PUBLISHED: 'เปิดรับสมัคร', CANCELLED: 'ยกเลิก', COMPLETED: 'จบกิจกรรม' }
const homeUrl = import.meta.env.BASE_URL
const signInUrl = loginLink(homeUrl + 'admin/')
let savedDraft = ''
const confirmDialog = ref({ open: false, title: '', message: '', confirmText: 'ยืนยัน', tone: 'danger', onConfirm: null })
const resultModal = ref({ open: false, tone: 'success', title: '', message: '' })
const coverCrop = ref({ open: false, file: null })

function showResult(tone, title, message = '') {
  resultModal.value = { open: true, tone, title, message }
}

function askConfirm({ title, message, confirmText = 'ยืนยัน', tone = 'danger', onConfirm }) {
  confirmDialog.value = { open: true, title, message, confirmText, tone, onConfirm }
}

function closeConfirm() {
  confirmDialog.value = { ...confirmDialog.value, open: false, onConfirm: null }
}

async function runConfirm() {
  const action = confirmDialog.value.onConfirm
  closeConfirm()
  if (action) await action()
}

onMounted(async () => {
  try {
    member.value = await currentMember()
    if (canAccessWorkspace.value) {
      const [data, ppRes] = await Promise.all([
        loadDatabaseAdmin(),
        fetch(apiUrl('/api/admin/promptpay'), { credentials: apiCredentials }).then((r) => (r.ok ? r.json() : { items: [] })).catch(() => ({ items: [] })),
      ])
      events.value = data.events
      catalog.value = data.catalog
      promptpayAccounts.value = (ppRes.items || []).filter((item) => item.isActive)
    }
  } catch (failure) {
    if (failure.status === 401) location.replace(signInUrl)
    else error.value = failure.message
  } finally {
    loading.value = false
  }
  window.addEventListener('beforeunload', onAdminBeforeUnload)
  document.addEventListener('click', onAdminLinkClick, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onAdminBeforeUnload)
  document.removeEventListener('click', onAdminLinkClick, true)
})

async function performSignOut() {
  try {
    await logout()
    member.value = null
    location.replace(signInUrl)
  } catch (failure) {
    error.value = failure.message
  }
}

function signOut() {
  askConfirm({
    title: 'ยืนยันออกจากระบบ',
    message: 'ต้องการออกจากระบบผู้ดูแลตอนนี้หรือไม่?',
    confirmText: 'ออกจากระบบ',
    tone: 'danger',
    onConfirm: performSignOut,
  })
}

const isNew = computed(() => editor.value && !events.value.some(({ id }) => id === editor.value.id))
const openRegistrationCount = computed(() => events.value.filter((event) => event.status === 'PUBLISHED').length)
const draftCount = computed(() => events.value.filter((event) => event.status === 'DRAFT').length)
const filteredEvents = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return events.value.filter((event) => {
    const matchesStatus = statusFilter.value === 'ALL' || event.status === statusFilter.value
    const matchesQuery = !query || event.title.toLowerCase().includes(query) || (event.location || '').toLowerCase().includes(query)
    return matchesStatus && matchesQuery
  })
})

function padCount(value) {
  return String(value).padStart(2, '0')
}

function formatThaiDate(value) {
  if (!value) return 'ยังไม่กำหนด'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

function eventSubtitle(event) {
  const location = event.location || 'ยังไม่ระบุสถานที่'
  const distanceList = event.distances.map((d) => d.name).filter(Boolean).join(' / ')
  const base = distanceList ? `${location} · ${distanceList}` : location
  if (member.value?.isAdmin && event.organizerName) {
    return `${base} · ผู้จัด: ${event.organizerName}`
  }
  return base
}

function quotaText(event) {
  const registered = event.registrations.length
  if (!event.distances.length) return `${registered} / —`
  const hasUnlimited = event.distances.some((d) => !d.capacity)
  if (hasUnlimited) return `${registered} / ไม่จำกัด`
  const totalCapacity = event.distances.reduce((sum, d) => sum + Number(d.capacity || 0), 0)
  return `${registered} / ${totalCapacity}`
}

function parseBangkokTime(value) {
  if (!value || typeof value !== 'string') return null
  const normalized = value.length === 16 ? `${value}:00+07:00` : value
  const ms = Date.parse(normalized)
  return Number.isFinite(ms) ? ms : null
}

function eventRegistrationState(event) {
  if (!event || event.status !== 'PUBLISHED') return 'CLOSED'
  const now = Date.now()
  const startMs = parseBangkokTime(event.registrationStartsAt)
  const endMs = parseBangkokTime(event.registrationEndsAt)
  if (startMs != null && now < startMs) return 'UPCOMING'
  if (endMs != null && now > endMs) return 'CLOSED'
  return 'OPEN'
}

function eventStatusLabel(event) {
  if (!event) return ''
  if (event.status === 'PUBLISHED') {
    const state = eventRegistrationState(event)
    if (state === 'UPCOMING') return 'เผยแพร่ · รอเปิดรับสมัคร'
    if (state === 'CLOSED') return 'ปิดรับสมัครแล้ว'
    return 'เปิดรับสมัคร'
  }
  return statusLabels[event.status] || event.status
}

function statusClass(status, event = null) {
  if (status === 'PUBLISHED') {
    if (event) {
      const state = eventRegistrationState(event)
      if (state === 'UPCOMING') return 'status-upcoming'
      if (state === 'CLOSED') return 'status-done'
    }
    return 'status-open'
  }
  if (status === 'DRAFT') return 'status-draft'
  if (status === 'CANCELLED') return 'status-cancelled'
  return 'status-done'
}

function actionText(event) {
  if (event.status === 'DRAFT') return 'แก้ไขร่าง'
  if (event.status === 'PUBLISHED') return 'จัดการ'
  return 'ดูรายละเอียด'
}

function openEventAction(event) {
  if (event.status === 'COMPLETED' || event.status === 'CANCELLED') openEvent(event, 'view')
  else openEvent(event, 'edit')
}

function pendingSlipCount(event) {
  return (event.registrations || []).filter(
    (r) => r.slipStatus === 'PENDING' && r.paymentStatus === 'UNDER_REVIEW',
  ).length
}

function openRegistrations(event) {
  openEvent(event, 'view')
  nextTick(() => {
    tab.value = 'registrations'
  })
}

function runWithLeaveGuard(action) {
  if (hasUnsavedEventEdits()) {
    promptLeaveEditor(action)
    return
  }
  action()
}

function selectTrackSection() {
  if (!member.value?.isAdmin) return
  runWithLeaveGuard(() => {
    mode.value = 'list'
    editor.value = null
    activeSection.value = 'track'
    notice.value = ''
    error.value = ''
    closeSidebarOnMobile()
  })
}

function selectMembersSection() {
  if (!member.value?.isAdmin) return
  runWithLeaveGuard(() => {
    mode.value = 'list'
    editor.value = null
    activeSection.value = 'members'
    notice.value = ''
    error.value = ''
    closeSidebarOnMobile()
  })
}

function selectHomeSection() {
  if (!member.value?.isAdmin) return
  runWithLeaveGuard(() => {
    mode.value = 'list'
    editor.value = null
    activeSection.value = 'home'
    notice.value = ''
    error.value = ''
    closeSidebarOnMobile()
  })
}

function selectPromptPaySection() {
  runWithLeaveGuard(() => {
    mode.value = 'list'
    editor.value = null
    activeSection.value = 'promptpay'
    notice.value = ''
    error.value = ''
    closeSidebarOnMobile()
  })
}

function selectAccTypesSection() {
  if (!member.value?.isAdmin) return
  runWithLeaveGuard(() => {
    mode.value = 'list'
    editor.value = null
    activeSection.value = 'acctypes'
    notice.value = ''
    error.value = ''
    closeSidebarOnMobile()
  })
}

function onAccTypesUpdated(nextTypes) {
  if (!catalog.value) return
  catalog.value = {
    ...catalog.value,
    accessoryTypes: (nextTypes || []).map(({ id, label }) => ({ id: String(id), label })),
  }
}

function selectEventsSection() {
  activeSection.value = 'events'
  openEvent(null)
  closeSidebarOnMobile()
}

function hasDescriptionContent(node) {
  if (!node || typeof node !== 'object') return false
  if (node.type === 'image') return true
  if (typeof node.text === 'string' && node.text.trim().length > 0) return true
  return Array.isArray(node.content) && node.content.some(hasDescriptionContent)
}

const previewImage = computed(() => {
  const src = editor.value?.coverImage?.src
  return src ? apiUrl(src) : homeUrl + 'mock/images/banner-track.jpg'
})

const startDateOnly = computed({
  get: () => editor.value?.startsAt?.slice(0, 10) || '',
  set: (val) => {
    if (editor.value) editor.value.startsAt = val ? `${val}T00:00` : ''
  },
})

const endDateOnly = computed({
  get: () => editor.value?.endsAt?.slice(0, 10) || '',
  set: (val) => {
    if (editor.value) editor.value.endsAt = val ? `${val}T23:59` : ''
  },
})

const previewRegistrationWindow = computed(() => {
  if (!editor.value?.registrationStartsAt) return 'ยังไม่กำหนดช่วงรับสมัคร'
  const start = formatThaiDate(editor.value.registrationStartsAt)
  if (!editor.value.registrationEndsAt) return `เปิดรับ ${start} เป็นต้นไป`
  return `สมัคร ${start} – ${formatThaiDate(editor.value.registrationEndsAt)}`
})

const previewTotalQuota = computed(() => {
  if (!editor.value?.distances?.length) return 'ยังไม่กำหนดระยะวิ่ง'
  if (editor.value.distances.some((d) => !d.capacity)) return 'เปิดรับไม่จำกัดโควตา'
  const total = editor.value.distances.reduce((sum, d) => sum + Number(d.capacity || 0), 0)
  return `รับรวม ${total} คน`
})

const hasPaidDistance = computed(() =>
  Boolean(editor.value?.distances?.some((d) => Number(d.price) > 0)),
)

const setupChecklist = computed(() => {
  if (!editor.value) return []
  const items = [
    {
      key: 'basic',
      label: 'วันจัดงานและสถานที่',
      done: Boolean(editor.value.title?.trim() && editor.value.location?.trim() && editor.value.startsAt && editor.value.endsAt),
    },
    {
      key: 'description',
      label: 'รายละเอียดกิจกรรม',
      done: hasDescriptionContent(editor.value.description),
    },
    {
      key: 'distances',
      label: 'ระยะ โควตา และค่าสมัคร',
      done: editor.value.distances.length > 0 && editor.value.distances.every((d) => d.name?.trim() && d.price !== ''),
    },
    {
      key: 'registration',
      label: 'วันเปิด-ปิดรับสมัคร',
      done: Boolean(editor.value.registrationStartsAt),
    },
  ]
  if (hasPaidDistance.value) {
    items.push({
      key: 'promptpay',
      label: 'บัญชีพร้อมเพย์ที่เปิดใช้งาน',
      done: editor.value.promptpayRecipientId != null && editor.value.promptpayRecipientId !== '',
    })
  }
  return items
})

function uploadCoverImage(event) {
  const input = event.target
  const [file] = input.files || []
  input.value = ''
  if (!file || uploadingCover.value || !editor.value) return
  coverError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    coverError.value = 'เลือกรูป JPEG, PNG หรือ WebP ขนาดไม่เกิน 8 MB'
    return
  }
  coverCrop.value = { open: true, file }
}

async function onCoverCropped(croppedFile) {
  coverCrop.value = { open: false, file: null }
  if (uploadingCover.value || !editor.value) return
  uploadingCover.value = true
  try {
    const response = await fetch(apiUrl('/api/admin/preview-media'), { method: 'POST', credentials: apiCredentials, body: croppedFile })
    if (!response.ok) throw new Error('Upload failed')
    const media = await response.json()
    if (!media.key || !media.url?.startsWith('/api/admin/preview-media/')) {
      throw new Error('Invalid media response')
    }
    editor.value.coverImage = {
      src: media.url,
      mediaKey: media.key,
    }
  } catch {
    coverError.value = 'อัปโหลดรูปปกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    uploadingCover.value = false
  }
}

function removeCoverImage() {
  if (!editor.value) return
  editor.value.coverImage = null
  coverError.value = ''
}

async function refreshPromptPayAccounts() {
  try {
    const res = await fetch(apiUrl('/api/admin/promptpay'), { credentials: apiCredentials })
    if (res.ok) {
      const data = await res.json()
      promptpayAccounts.value = (data.items || []).filter((item) => item.isActive)
    }
  } catch {}
}

function localDraftKey(event) {
  if (!event) return ''
  const owner = member.value?.id ?? 'anon'
  const existsInServer = events.value.some((item) => item.id === event.id)
  return existsInServer
    ? `ath_msu_admin_draft:${owner}:${event.id}`
    : `ath_msu_admin_draft:${owner}:new`
}

function saveLocalEventDraft(event) {
  const key = localDraftKey(event)
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify({ event, savedAt: Date.now() }))
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalEventDraft(key) {
  if (!key) return null
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed?.event && typeof parsed.event === 'object' ? parsed.event : null
  } catch {
    return null
  }
}

function clearLocalEventDraft(event) {
  const key = localDraftKey(event)
  if (!key) return
  try {
    localStorage.removeItem(key)
  } catch {
    // Ignore storage errors
  }
}

function openNewEvent() {
  const owner = member.value?.id ?? 'anon'
  const savedNew = readLocalEventDraft(`ath_msu_admin_draft:${owner}:new`)
  if (savedNew) {
    openEvent(savedNew, 'edit', { restoredDraft: true })
    return
  }
  openEvent(newEvent(), 'edit')
}

function applyOpenEvent(event, nextMode = 'edit', options = {}) {
  coverError.value = ''
  if (nextMode === 'edit') refreshPromptPayAccounts()
  let targetEvent = event
  let restored = Boolean(options.restoredDraft)
  if (event && nextMode === 'edit' && !restored) {
    const existingLocal = readLocalEventDraft(localDraftKey(event))
    if (existingLocal && existingLocal.id === event.id) {
      targetEvent = existingLocal
      restored = true
    }
  }
  savedDraft = event ? JSON.stringify(event) : ''
  editor.value = targetEvent ? JSON.parse(JSON.stringify(targetEvent)) : null
  mode.value = targetEvent ? nextMode : 'list'
  tab.value = 'general'
  notice.value = restored ? 'โหลดฉบับร่างที่บันทึกไว้เรียบร้อยแล้ว' : ''
  error.value = ''
}

const leaveDialog = ref({ open: false, onLeave: null, savingDraft: false })

function hasUnsavedEventEdits() {
  return mode.value === 'edit' && editor.value && savedDraft !== JSON.stringify(editor.value)
}

function promptLeaveEditor(onLeave) {
  leaveDialog.value = { open: true, onLeave, savingDraft: false }
}

function closeLeaveDialog() {
  if (leaveDialog.value.savingDraft) return
  leaveDialog.value = { open: false, onLeave: null, savingDraft: false }
}

function confirmLeaveWithoutSave() {
  clearLocalEventDraft(editor.value)
  const cb = leaveDialog.value.onLeave
  leaveDialog.value = { open: false, onLeave: null, savingDraft: false }
  if (cb) cb()
}

async function confirmSaveDraftAndLeave() {
  const cb = leaveDialog.value.onLeave
  const current = editor.value ? JSON.parse(JSON.stringify(editor.value)) : null
  if (!current) {
    leaveDialog.value = { open: false, onLeave: null, savingDraft: false }
    if (cb) cb()
    return
  }

  // Always allow leaving with a partial draft without requiring all fields
  const canSaveToServer =
    current.status === 'DRAFT'
      ? !validateEvent(current) && Boolean(current.startsAt && current.endsAt && current.registrationStartsAt)
      : !validateEvent(current)

  if (canSaveToServer) {
    leaveDialog.value.savingDraft = true
    const ok = await save(current.status)
    leaveDialog.value.savingDraft = false
    if (ok) {
      leaveDialog.value = { open: false, onLeave: null, savingDraft: false }
      if (cb) cb()
      return
    }
  }

  // Fallback: save partial draft locally so user is never blocked when leaving
  saveLocalEventDraft(current)
  leaveDialog.value = { open: false, onLeave: null, savingDraft: false }
  if (cb) cb()
  notice.value = 'บันทึกฉบับร่างไว้เรียบร้อยแล้ว (สามารถกลับมาทำต่อได้)'
}

function onAdminBeforeUnload(e) {
  if (!hasUnsavedEventEdits()) return
  e.preventDefault()
  e.returnValue = ''
}

function onAdminLinkClick(e) {
  if (!hasUnsavedEventEdits() || leaveDialog.value.open) return
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const anchor = e.target?.closest?.('a[href]')
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return
  const rawHref = anchor.getAttribute('href') || ''
  if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return
  e.preventDefault()
  const dest = anchor.href
  promptLeaveEditor(() => {
    window.removeEventListener('beforeunload', onAdminBeforeUnload)
    location.href = dest
  })
}

function openEvent(event, nextMode = 'edit', options = {}) {
  if (saving.value) return
  if (hasUnsavedEventEdits()) {
    promptLeaveEditor(() => applyOpenEvent(event, nextMode, options))
    return
  }
  applyOpenEvent(event, nextMode, options)
}

async function openPublication(event) {
  openEvent(event)
  await nextTick()
  publication.value?.focus()
}

async function save(nextStatus = editor.value.status) {
  if (saving.value) return
  const saved = {
    ...JSON.parse(JSON.stringify(editor.value)),
    status: nextStatus,
  }
  notice.value = ''
  error.value = validateEvent(saved)
  if (error.value) {
    showResult('error', 'ข้อมูลยังไม่ครบถ้วน', error.value)
    return false
  }

  const statusChanged = saved.status !== editor.value.status
  saved.title = saved.title.trim()
  saved.location = saved.location.trim()
  saved.lat = saved.lat.trim()
  saved.long = saved.long.trim()
  const creating = isNew.value
  saving.value = true
  try {
    const result = await saveDatabaseEvent(saved, creating)
    clearLocalEventDraft(saved)
    clearLocalEventDraft(result)
    const nextEvents = creating
      ? [result, ...events.value]
      : events.value.map((event) => event.id === result.id ? result : event)
    events.value = nextEvents
    savedDraft = JSON.stringify(result)
    editor.value = JSON.parse(savedDraft)
    const msg = statusChanged ? `เปลี่ยนสถานะเป็น “${eventStatusLabel(saved)}” แล้ว` : 'บันทึกกิจกรรมแล้ว'
    notice.value = msg
    showResult('success', 'บันทึกสำเร็จ', msg)
    return true
  } catch (failure) {
    if (failure.status === 401) location.replace(signInUrl)
    error.value = failure.message
    showResult('error', 'บันทึกไม่สำเร็จ', failure.message)
    nextTick(() => errorNotice.value?.focus())
    return false
  } finally {
    saving.value = false
  }
}

function cancelEvent() {
  askConfirm({
    title: 'ยืนยันยกเลิกกิจกรรม',
    message: 'เมื่อยกเลิกแล้ว ผู้สมัครจะไม่สามารถลงทะเบียนกิจกรรมนี้ได้อีก',
    confirmText: 'ยกเลิกกิจกรรม',
    tone: 'danger',
    onConfirm: () => save('CANCELLED'),
  })
}

function publishEvent() {
  askConfirm({
    title: 'ยืนยันเผยแพร่กิจกรรม',
    message: 'กิจกรรมนี้จะแสดงต่อสาธารณะและเปิดให้ผู้สมัครลงทะเบียนได้ตามช่วงเวลาที่กำหนด',
    confirmText: 'เผยแพร่กิจกรรม',
    tone: 'primary',
    onConfirm: () => save('PUBLISHED'),
  })
}

function revertToDraft() {
  askConfirm({
    title: 'เปลี่ยนเป็นแบบร่าง?',
    message: 'กิจกรรมนี้จะถูกซ่อนจากหน้าสาธารณะจนกว่าจะเผยแพร่อีกครั้ง',
    confirmText: 'เปลี่ยนเป็นแบบร่าง',
    tone: 'danger',
    onConfirm: () => save('DRAFT'),
  })
}

function reopenEvent() {
  askConfirm({
    title: 'เปิดกิจกรรมอีกครั้ง?',
    message: 'สถานะกิจกรรมจะถูกเปลี่ยนกลับเป็น “เผยแพร่” และเปิดให้แสดงบนหน้าสาธารณะตามช่วงเวลารับสมัครที่กำหนด',
    confirmText: 'เปิดเผยแพร่อีกครั้ง',
    tone: 'primary',
    onConfirm: () => save('PUBLISHED'),
  })
}

function completeEvent() {
  askConfirm({
    title: 'ยืนยันจบกิจกรรม',
    message: 'สถานะกิจกรรมจะถูกเปลี่ยนเป็น “จบกิจกรรม” และปิดการรับสมัคร',
    confirmText: 'จบกิจกรรม',
    tone: 'primary',
    onConfirm: () => save('COMPLETED'),
  })
}

function updateRegistrations(eventId, registrations) {
  const event = events.value.find(({ id }) => id === eventId)
  if (event) event.registrations = registrations
  if (editor.value?.id === eventId && mode.value === 'view') editor.value.registrations = registrations
}

function requireSignIn() {
  location.replace(signInUrl)
}
</script>

<template>
  <div v-if="canAccessWorkspace" class="admin-shell" :class="{ 'sidebar-closed': !sidebarOpen }">
    <div v-if="sidebarOpen" class="sidebar-backdrop" aria-hidden="true" @click="sidebarOpen = false"></div>
    <aside id="admin-sidebar" class="admin-sidebar" :class="{ 'is-collapsed': !sidebarOpen }">
      <div class="admin-sidebar-top">
        <a :href="homeUrl" class="admin-brand" :title="sidebarOpen ? undefined : brand.name">
          <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="admin-brand-mark" style="width: 40px; background: #fff; object-fit: contain; padding: 2px; border: 1px solid rgba(255,255,255,0.25);" />
          <span v-else class="admin-brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <path d="M5 17 11 7M10 17 16 7M15 17 19 10" />
            </svg>
          </span>
          <span class="admin-brand-copy"><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
        </a>
        <span class="admin-workspace-badge">{{ member.isAdmin ? 'ADMIN WORKSPACE' : 'MEMBER WORKSPACE' }}</span>
      </div>

      <div class="admin-nav-group">
        <p class="admin-nav-label">เมนูจัดการ</p>
        <nav aria-label="เมนูจัดการกิจกรรม">
          <button type="button" class="side-link" :title="sidebarOpen ? undefined : 'จัดการกิจกรรม'" :aria-label="sidebarOpen ? undefined : 'จัดการกิจกรรม'" :aria-current="activeSection === 'events' ? 'page' : undefined" @click="selectEventsSection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
              <span class="side-link-text">จัดการกิจกรรม</span>
            </span>
            <svg v-if="activeSection === 'events'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button v-if="member.isAdmin" type="button" class="side-link" :title="sidebarOpen ? undefined : 'จัดการหน้าแรก'" :aria-label="sidebarOpen ? undefined : 'จัดการหน้าแรก'" :aria-current="activeSection === 'home' ? 'page' : undefined" @click="selectHomeSection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
              <span class="side-link-text">จัดการหน้าแรก</span>
            </span>
            <svg v-if="activeSection === 'home'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button type="button" class="side-link" :title="sidebarOpen ? undefined : 'บัญชีรับเงิน'" :aria-label="sidebarOpen ? undefined : 'บัญชีรับเงิน'" :aria-current="activeSection === 'promptpay' ? 'page' : undefined" @click="selectPromptPaySection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></svg>
              <span class="side-link-text">บัญชีรับเงิน</span>
            </span>
            <svg v-if="activeSection === 'promptpay'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button v-if="member.isAdmin" type="button" class="side-link" :title="sidebarOpen ? undefined : 'ประเภทของที่ระลึก'" :aria-label="sidebarOpen ? undefined : 'ประเภทของที่ระลึก'" :aria-current="activeSection === 'acctypes' ? 'page' : undefined" @click="selectAccTypesSection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m20 7-4-3h-2a2 2 0 0 1-4 0H8L4 7l2 4 2-1v10h8V10l2 1 2-4Z" /></svg>
              <span class="side-link-text">ประเภทของที่ระลึก</span>
            </span>
            <svg v-if="activeSection === 'acctypes'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button v-if="member.isAdmin" type="button" class="side-link" :title="sidebarOpen ? undefined : 'จัดการสมาชิก'" :aria-label="sidebarOpen ? undefined : 'จัดการสมาชิก'" :aria-current="activeSection === 'members' ? 'page' : undefined" @click="selectMembersSection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
              <span class="side-link-text">จัดการสมาชิก</span>
            </span>
            <svg v-if="activeSection === 'members'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
          <button v-if="member.isAdmin" type="button" class="side-link" :title="sidebarOpen ? undefined : 'การแข่งขัน Track'" :aria-label="sidebarOpen ? undefined : 'การแข่งขัน Track'" :aria-current="activeSection === 'track' ? 'page' : undefined" @click="selectTrackSection">
            <span class="side-link-inner">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="6" /><path d="M8 12h8" /></svg>
              <span class="side-link-text">การแข่งขัน Track</span>
            </span>
            <svg v-if="activeSection === 'track'" class="side-link-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
        </nav>
      </div>

      <div class="admin-sidebar-footer">
        <a :href="homeUrl" class="side-link side-link-footer" :title="sidebarOpen ? undefined : 'ไปหน้าเว็บไซต์'" :aria-label="sidebarOpen ? undefined : 'ไปหน้าเว็บไซต์'">
          <span class="side-link-inner">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" /></svg>
            <span class="side-link-text">ไปหน้าเว็บไซต์</span>
          </span>
        </a>
      </div>
    </aside>

    <div class="admin-workspace">
      <button type="button" class="sidebar-edge-toggle" aria-controls="admin-sidebar" :aria-expanded="sidebarOpen" :aria-label="sidebarOpen ? 'ปิดเมนูด้านข้าง' : 'เปิดเมนูด้านข้าง'" :title="sidebarOpen ? 'ย่อแถบเมนู' : 'ขยายแถบเมนู'" @click="sidebarOpen = !sidebarOpen">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path v-if="sidebarOpen" d="m15 18-6-6 6-6" />
          <path v-else d="m9 18 6-6-6-6" />
        </svg>
      </button>
      <header class="admin-topbar">
        <div class="admin-topbar-left">
          <button type="button" class="icon-toggle sidebar-mobile-toggle" aria-controls="admin-sidebar" :aria-expanded="sidebarOpen" :aria-label="sidebarOpen ? 'ปิดเมนูด้านข้าง' : 'เปิดเมนูด้านข้าง'" @click="sidebarOpen = !sidebarOpen">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></svg>
          </button>
          <nav class="admin-breadcrumb" aria-label="ตำแหน่งปัจจุบัน">
            <span>{{ member.isAdmin ? 'แอดมิน' : 'ผู้จัดงาน' }}</span>
            <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
            <button v-if="editor || activeSection !== 'events'" type="button" class="breadcrumb-link" @click="selectEventsSection">จัดการกิจกรรม</button>
            <strong v-else>จัดการกิจกรรม</strong>
            <template v-if="activeSection === 'home'">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>จัดการหน้าแรก</strong>
            </template>
            <template v-else-if="activeSection === 'promptpay'">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>บัญชีรับเงิน</strong>
            </template>
            <template v-else-if="activeSection === 'acctypes'">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>ประเภทของที่ระลึก</strong>
            </template>
            <template v-else-if="activeSection === 'members'">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>จัดการสมาชิก</strong>
            </template>
            <template v-else-if="activeSection === 'track'">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>การแข่งขัน Track</strong>
            </template>
            <template v-else-if="editor">
              <span class="breadcrumb-sep" aria-hidden="true"><AppIcon name="chevron-right" :size="13" /></span>
              <strong>{{ isNew ? 'สร้างกิจกรรม' : editor.title || 'แก้ไขกิจกรรม' }}</strong>
            </template>
          </nav>
        </div>
        <div class="admin-session">
          <span class="admin-user-pill">
            <span class="admin-user-avatar" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
            </span>
            <span>{{ member.name }}</span>
          </span>
          <button type="button" class="admin-logout-btn" @click="signOut">ออกจากระบบ</button>
        </div>
      </header>

      <main class="admin-main">
        <AdminHomeEditor v-if="activeSection === 'home' && member.isAdmin" @session-expired="requireSignIn" />
        <AdminPromptPay v-else-if="activeSection === 'promptpay'" @session-expired="requireSignIn" />
        <AdminAccTypes v-else-if="activeSection === 'acctypes' && member.isAdmin" @updated="onAccTypesUpdated" @session-expired="requireSignIn" />
        <AdminMembers v-else-if="activeSection === 'members' && member.isAdmin" @session-expired="requireSignIn" />
        <template v-else-if="activeSection === 'track' && member.isAdmin">
          <header class="page-heading">
            <div>
              <p class="page-eyebrow">TRACK &amp; FIELD</p>
              <h1>การแข่งขัน Track</h1>
              <p>จัดการรายการกรีฑาประเภทลู่ รอบแข่งขัน ทีมผลัด และผลการแข่งขัน</p>
            </div>
          </header>
          <section class="admin-panel track-placeholder">
            <h2>กำลังเตรียมเชื่อมต่อโมดูลการแข่งขันประเภทลู่</h2>
            <p class="muted">โมดูลนี้แยกออกจากระบบรับสมัครกิจกรรมวิ่ง สามารถกลับมาจัดการกิจกรรมวิ่งได้ที่เมนู “จัดการกิจกรรม”</p>
            <button type="button" class="secondary-button" @click="selectEventsSection">กลับไปจัดการกิจกรรม</button>
          </section>
        </template>

        <template v-else>
          <header class="page-heading">
            <div>
              <button v-if="editor" class="back-link" type="button" @click="openEvent(null)"><AppIcon name="arrow-left" :size="14" /> รายการกิจกรรม</button>
              <p v-if="editor && mode === 'edit'" class="page-eyebrow">EVENT SETUP</p>
              <p v-else-if="!editor" class="page-eyebrow">EVENT MANAGEMENT</p>
              <h1>{{ editor ? (isNew ? 'สร้างกิจกรรมวิ่ง' : editor.title || 'แก้ไขกิจกรรม') : 'จัดการกิจกรรม' }}</h1>
              <p v-if="mode === 'view'">ดูข้อมูลกิจกรรมและตรวจรายชื่อผู้สมัคร</p>
              <p v-else-if="editor && mode === 'edit'">ตั้งค่าการรับสมัครและข้อมูลที่นักวิ่งควรรู้ก่อนลงทะเบียน</p>
              <p v-else-if="!editor">สร้างและติดตามเปิดรับสมัครกิจกรรมวิ่งของชมรม</p>
            </div>
            <button v-if="!editor" class="primary-button create-event-btn" type="button" :disabled="loading || !catalog" @click="openNewEvent">+ สร้างกิจกรรม</button>
            <div v-else-if="mode === 'edit'" class="setup-header-actions">
              <template v-if="editor.status === 'DRAFT'">
                <button type="button" class="secondary-button setup-draft-btn" :disabled="saving" @click="save('DRAFT')">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>
                  <span>{{ saving ? 'กำลังบันทึก…' : 'บันทึกร่าง' }}</span>
                </button>
                <button type="button" class="primary-button create-event-btn" :disabled="saving" @click="publishEvent">เผยแพร่กิจกรรม</button>
              </template>
              <button v-else type="button" class="primary-button create-event-btn" :disabled="saving" @click="save()">{{ saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข' }}</button>
              <button v-if="!isNew && editor.status === 'PUBLISHED'" type="button" class="secondary-button setup-draft-btn" :disabled="saving" @click="openRegistrations(editor)">
                ผู้สมัคร / สลิป
                <span v-if="pendingSlipCount(editor)" class="event-slip-badge">{{ pendingSlipCount(editor) }}</span>
              </button>
            </div>
          </header>

          <p v-if="loading" class="muted" role="status">กำลังโหลดกิจกรรม…</p>
          <template v-else-if="!editor">
            <section class="admin-hero-banner" aria-label="ภาพรวมการรับสมัคร">
              <div class="admin-hero-copy">
                <p>MSU ATHLETICS / EVENTS</p>
                <h2>ภาพรวมการรับสมัคร</h2>
                <span>แยกกิจกรรมวิ่งออกจากรายการกรีฑาประเภทลู่ เพื่อจัดการแต่ละงานได้ง่ายขึ้น</span>
              </div>
              <svg class="admin-hero-lines" viewBox="0 0 420 140" fill="none" aria-hidden="true">
                <path d="M10 150C110 120 150 55 430 15" stroke="#c22133" stroke-opacity="0.32" stroke-width="1.4" />
                <path d="M55 155C145 125 185 68 430 32" stroke="#c22133" stroke-opacity="0.24" stroke-width="1.4" />
                <path d="M105 160C185 132 220 82 430 50" stroke="#c22133" stroke-opacity="0.18" stroke-width="1.4" />
                <path d="M155 165C225 140 255 96 430 68" stroke="#c22133" stroke-opacity="0.12" stroke-width="1.4" />
              </svg>
            </section>

            <div class="overview-grid">
              <article class="kpi-card">
                <div class="kpi-top">
                  <span>กิจกรรมทั้งหมด</span>
                  <span class="kpi-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                  </span>
                </div>
                <strong>{{ padCount(events.length) }}</strong>
                <small>รวมกิจกรรมที่จบแล้ว</small>
              </article>
              <article class="kpi-card">
                <div class="kpi-top">
                  <span>เปิดรับสมัคร</span>
                  <span class="kpi-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
                  </span>
                </div>
                <strong>{{ padCount(openRegistrationCount) }}</strong>
                <small>กิจกรรมที่กำลังรับสมัคร</small>
              </article>
              <article class="kpi-card">
                <div class="kpi-top">
                  <span>แบบร่าง</span>
                  <span class="kpi-icon" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>
                  </span>
                </div>
                <strong>{{ padCount(draftCount) }}</strong>
                <small>ยังไม่เผยแพร่</small>
              </article>
            </div>

            <section class="admin-panel event-list-panel" aria-labelledby="event-list-title">
              <div class="event-list-header">
                <div>
                  <h2 id="event-list-title">รายการกิจกรรม</h2>
                  <p class="muted">ติดตามวันจัดงาน สถานะ และจำนวนผู้สมัคร</p>
                </div>
                <div class="event-list-tools">
                  <label class="search-field">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
                    <input v-model="searchQuery" type="search" placeholder="ค้นหาชื่อกิจกรรม" aria-label="ค้นหาชื่อกิจกรรม">
                  </label>
                  <select v-model="statusFilter" class="status-filter" aria-label="กรองตามสถานะ">
                    <option value="ALL">ทุกสถานะ</option>
                    <option value="PUBLISHED">เปิดรับสมัคร</option>
                    <option value="DRAFT">แบบร่าง</option>
                    <option value="COMPLETED">จบกิจกรรม</option>
                    <option value="CANCELLED">ยกเลิก</option>
                  </select>
                </div>
              </div>

              <div v-if="filteredEvents.length" class="table-scroll event-table-scroll">
                <table class="event-table" role="table" aria-labelledby="event-list-title">
                  <thead role="rowgroup">
                    <tr role="row">
                      <th role="columnheader" scope="col">กิจกรรม</th>
                      <th role="columnheader" scope="col">วันจัดงาน</th>
                      <th role="columnheader" scope="col">ผู้สมัคร / โควตา</th>
                      <th role="columnheader" scope="col">สถานะ</th>
                      <th role="columnheader" scope="col">การจัดการ</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    <tr v-for="event in filteredEvents" :key="event.id" role="row">
                      <td role="cell" class="event-title-cell">
                        <strong>{{ event.title }}</strong>
                        <p class="muted">{{ eventSubtitle(event) }}</p>
                      </td>
                      <td role="cell">
                        <span class="event-cell-label" aria-hidden="true">วันจัดงาน</span>
                        <span class="event-date">{{ formatThaiDate(event.startsAt) }}</span>
                      </td>
                      <td role="cell">
                        <span class="event-cell-label" aria-hidden="true">ผู้สมัคร / โควตา</span>
                        <span class="event-quota">{{ quotaText(event) }}</span>
                      </td>
                      <td role="cell">
                        <span class="event-cell-label" aria-hidden="true">สถานะ</span>
                        <span class="status-pill" :class="statusClass(event.status, event)">{{ eventStatusLabel(event) }}</span>
                      </td>
                      <td role="cell" class="event-action-cell">
                        <div class="event-action-group">
                          <button
                            v-if="event.status !== 'DRAFT'"
                            type="button"
                            class="event-slip-action"
                            @click="openRegistrations(event)"
                          >
                            <span>ผู้สมัคร / สลิป</span>
                            <span v-if="pendingSlipCount(event)" class="event-slip-badge">{{ pendingSlipCount(event) }}</span>
                          </button>
                          <button type="button" class="event-row-action" @click="openEventAction(event)">
                            <span>{{ actionText(event) }}</span>
                            <AppIcon name="chevron-right" :size="15" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p v-else class="event-empty muted">{{ events.length ? 'ไม่พบกิจกรรมที่ตรงกับเงื่อนไขการค้นหา' : 'ยังไม่มีกิจกรรม กด “+ สร้างกิจกรรม” เพื่อเริ่มต้น' }}</p>

              <footer class="event-list-footer">
                <span>แสดง {{ filteredEvents.length }} กิจกรรม</span>
                <span>หน้า 1 จาก 1</span>
              </footer>
            </section>
          </template>

      <template v-else-if="mode === 'edit'">
        <div class="setup-layout">
          <div class="setup-main">
            <section class="setup-card" aria-labelledby="setup-step-01">
              <div class="setup-card-header">
                <span class="setup-step-badge" aria-hidden="true">01</span>
                <div>
                  <h2 id="setup-step-01">ข้อมูลกิจกรรม</h2>
                  <p>ข้อมูลที่แสดงด้านบนของหน้ารับสมัคร</p>
                </div>
              </div>
              <div class="setup-card-body">
                <div class="form-grid setup-fields">
                  <label class="span-all"><span>ชื่อกิจกรรม <span class="required-mark" aria-hidden="true">*</span></span><input v-model="editor.title" maxlength="255" placeholder="เช่น MSU Night Run 2027" required></label>
                  <label><span>วันเริ่มงาน <span class="required-mark" aria-hidden="true">*</span></span><ThaiDatePicker v-model="startDateOnly" placeholder="เลือกวันเริ่มงาน" required /></label>
                  <label><span>วันสิ้นสุดงาน <span class="required-mark" aria-hidden="true">*</span></span><ThaiDatePicker v-model="endDateOnly" placeholder="เลือกวันสิ้นสุดงาน" required /></label>
                  <label class="span-all"><span>จุดรวมพล / สถานที่จัดงาน <span class="required-mark" aria-hidden="true">*</span></span><input v-model="editor.location" maxlength="255" placeholder="เช่น สนามกีฬากลาง มมส." required></label>
                  <label>ละติจูด <span class="optional-label">(ไม่บังคับ)</span><input v-model="editor.lat" inputmode="decimal" placeholder="เช่น 16.1234567"></label>
                  <label>ลองจิจูด <span class="optional-label">(ไม่บังคับ)</span><input v-model="editor.long" inputmode="decimal" placeholder="เช่น 103.1234567"></label>
                  <label class="span-all">
                    <span>กติกาการคำนวณอายุนักวิ่ง</span>
                    <select v-model="editor.ageCalcRule">
                      <option value="YEAR_DIFF">ปีแข่งขัน − ปีเกิด (มาตรฐานงานวิ่งไทย)</option>
                      <option value="EXACT_DATE">อายุเต็ม ณ วันแข่งขัน (นับตามวันเกิดจริง)</option>
                    </select>
                  </label>
                </div>
              </div>
            </section>

            <section class="setup-card" aria-labelledby="setup-step-02">
              <div class="setup-card-header">
                <span class="setup-step-badge" aria-hidden="true">02</span>
                <div>
                  <h2 id="setup-step-02">รายละเอียดกิจกรรม</h2>
                  <p>เขียนรายละเอียด กติกาการรับสมัคร และแทรกรูปภาพ</p>
                </div>
              </div>
              <div class="setup-card-body setup-embedded-panel">
                <EventDescription :key="editor.id + mode + descriptionVersion" v-model="editor.description" :read-only="false" />
              </div>
            </section>

            <section class="setup-card" aria-labelledby="setup-step-03">
              <div class="setup-card-header">
                <span class="setup-step-badge" aria-hidden="true">03</span>
                <div>
                  <h2 id="setup-step-03">ระยะวิ่ง ค่าสมัคร และของที่ระลึก</h2>
                  <p>ระบุระยะ ค่าสมัคร จำนวนที่รับ และของที่ระลึกแยกตามระยะ</p>
                </div>
              </div>
              <div class="setup-card-body setup-embedded-panel">
                <EventDistances v-model="editor.distances" :registrations="editor.registrations" :read-only="false" :catalog="catalog" :can-manage-types="Boolean(member?.isAdmin)" @manage-acc-types="selectAccTypesSection" />
              </div>
            </section>

            <section ref="publication" class="setup-card" aria-labelledby="setup-step-04" tabindex="-1">
              <div class="setup-card-header">
                <span class="setup-step-badge" aria-hidden="true">04</span>
                <div>
                  <h2 id="setup-step-04">เปิดรับสมัครและการเผยแพร่</h2>
                  <p>ให้ผู้สมัครเห็นกำหนดการและสถานะกิจกรรมก่อนลงทะเบียน</p>
                </div>
              </div>
              <div class="setup-card-body">
                <div class="form-grid setup-fields">
                  <label>
                    <span>เปิดรับสมัคร <span class="required-mark" aria-hidden="true">*</span></span>
                    <ThaiDatePicker v-model="editor.registrationStartsAt" with-time default-time="09:00" placeholder="เลือกวันและเวลาเปิดรับสมัคร" required />
                  </label>
                  <label>
                    <span>ปิดรับสมัคร <span class="optional-label">(ไม่บังคับ)</span></span>
                    <ThaiDatePicker v-model="editor.registrationEndsAt" with-time default-time="23:59" placeholder="เลือกวันและเวลาปิดรับสมัคร" />
                  </label>
                  <label class="span-all">
                    <span>
                      บัญชีรับเงินค่าสมัคร (PromptPay)
                      <span v-if="hasPaidDistance" class="required-mark" aria-hidden="true">*</span>
                      <span v-else class="optional-label">(ไม่บังคับสำหรับงานฟรี)</span>
                    </span>
                    <select v-model="editor.promptpayRecipientId">
                      <option :value="null">ยังไม่ระบุบัญชีรับเงิน</option>
                      <option
                        v-if="editor.promptpayRecipientId != null && !promptpayAccounts.some((acc) => acc.id === editor.promptpayRecipientId)"
                        :value="editor.promptpayRecipientId"
                      >
                        {{ editor.promptpayDisplayName || 'บัญชีผู้จัดงาน' }} (บัญชีผู้จัดงาน)
                      </option>
                      <option v-for="acc in promptpayAccounts" :key="acc.id" :value="acc.id">
                        {{ acc.displayName }} ({{ acc.promptpayIdMasked }})
                      </option>
                    </select>
                  </label>
                </div>
                <p v-if="!promptpayAccounts.length" class="setup-hint">
                  คุณยังไม่มีบัญชีพร้อมเพย์ที่เปิดใช้งาน —
                  <button type="button" class="breadcrumb-link" style="color: var(--wine); font-weight: 700;" @click="selectPromptPaySection">ไปเพิ่มบัญชีรับเงิน</button>
                </p>
                <p class="setup-hint">เวลาทั้งหมดใช้เวลาไทย (UTC+7) · ปิดรับสมัครก่อนกำหนดได้เมื่อเต็มโควตา</p>
                <div class="setup-publication-row">
                  <p class="publication-status">สถานะปัจจุบัน <span class="status-pill" :class="statusClass(editor.status, editor)">{{ eventStatusLabel(editor) }}</span></p>
                  <div class="publication-actions">
                    <button v-if="member.isAdmin && (editor.status === 'CANCELLED' || editor.status === 'COMPLETED')" type="button" class="secondary-button" :disabled="saving" @click="reopenEvent">เปิดเผยแพร่อีกครั้ง</button>
                    <button v-if="editor.status !== 'DRAFT' && (member.isAdmin || !editor.registrations?.length)" type="button" class="secondary-button" :disabled="saving" @click="revertToDraft">เปลี่ยนเป็นแบบร่าง</button>
                    <button v-if="editor.status === 'PUBLISHED'" type="button" class="secondary-button" :disabled="saving" @click="completeEvent">จบกิจกรรม</button>
                    <button v-if="member.isAdmin && (editor.status === 'DRAFT' || editor.status === 'PUBLISHED')" type="button" class="secondary-button" :disabled="saving" @click="cancelEvent">ยกเลิกกิจกรรม</button>
                  </div>
                </div>
                <p v-if="!member.isAdmin && editor.status !== 'DRAFT'" class="setup-hint">
                  หากต้องการยกเลิกการจัดกิจกรรม กรุณาติดต่อผู้ดูแลระบบ (ADMIN)
                </p>
              </div>
            </section>

            <div class="setup-bottom-actions">
              <template v-if="editor.status === 'DRAFT'">
                <button type="button" class="secondary-button setup-draft-btn" :disabled="saving" @click="save('DRAFT')">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" /><path d="M14 2v6h6M8 13h8M8 17h5" /></svg>
                  <span>{{ saving ? 'กำลังบันทึก…' : 'บันทึกร่าง' }}</span>
                </button>
                <button type="button" class="primary-button create-event-btn" :disabled="saving" @click="publishEvent">เผยแพร่กิจกรรม</button>
              </template>
              <button v-else type="button" class="primary-button create-event-btn" :disabled="saving" @click="save()">{{ saving ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข' }}</button>
              <button v-if="!isNew && editor.status === 'PUBLISHED'" type="button" class="secondary-button setup-draft-btn" :disabled="saving" @click="openRegistrations(editor)">
                ผู้สมัคร / สลิป
                <span v-if="pendingSlipCount(editor)" class="event-slip-badge">{{ pendingSlipCount(editor) }}</span>
              </button>
            </div>
          </div>

          <aside class="setup-aside" aria-label="ตัวอย่างหน้ารับสมัครและเช็กลิสต์">
            <section class="setup-preview-card">
              <div class="setup-preview-top">
                <span class="setup-preview-label">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.75" /></svg>
                  <span>ตัวอย่างหน้ารับสมัคร</span>
                </span>
                <span class="status-pill" :class="statusClass(editor.status, editor)">{{ eventStatusLabel(editor) }}</span>
              </div>
              <div class="setup-preview-media">
                <img class="setup-preview-image" :src="previewImage" alt="">
                <div class="setup-cover-actions">
                  <button v-if="editor.coverImage" type="button" class="setup-cover-remove" title="ลบรูปปก" aria-label="ลบรูปปก" @click="removeCoverImage">×</button>
                  <label class="setup-cover-btn" :class="{ 'is-busy': uploadingCover }">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m3 17 5-4 4 3 4-5 5 5" /></svg>
                    <span>{{ uploadingCover ? 'กำลังอัปโหลด…' : 'เปลี่ยนรูปปก' }}</span>
                    <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="uploadingCover" @change="uploadCoverImage">
                  </label>
                </div>
              </div>
              <p v-if="coverError" class="setup-cover-error" role="alert">{{ coverError }}</p>
              <div class="setup-preview-body">
                <p class="setup-preview-eyebrow">ROAD RUN / MSU ATHLETICS</p>
                <h3>{{ editor.title || 'ชื่อกิจกรรม' }}</h3>
                <ul class="setup-preview-meta">
                  <li>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>
                    <span>{{ formatThaiDate(editor.startsAt) }}</span>
                  </li>
                  <li>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 21s-7-5.3-7-11a7 7 0 1 1 14 0c0 5.7-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></svg>
                    <span>{{ editor.location || 'ยังไม่ระบุสถานที่' }}</span>
                  </li>
                  <li>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                    <span>{{ previewRegistrationWindow }}</span>
                  </li>
                </ul>
                <div v-if="editor.distances.length" class="setup-preview-chips">
                  <span v-for="(d, idx) in editor.distances" :key="d.id || idx">
                    {{ d.name || 'ยังไม่ระบุระยะ' }} · ฿{{ d.price !== '' ? d.price : '—' }}
                  </span>
                </div>
                <p class="setup-preview-quota">{{ previewTotalQuota }}</p>
              </div>
            </section>

            <section class="setup-checklist-card">
              <h3>เช็กลิสต์ก่อนเผยแพร่</h3>
              <ul>
                <li v-for="item in setupChecklist" :key="item.key" :class="{ 'is-done': item.done }">
                  <svg v-if="item.done" width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="7" fill="#dcfce7" />
                    <path d="M4.8 8.2 7 10.4 11.4 5.8" stroke="#15803d" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <svg v-else width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="8" cy="8" r="7" fill="#fef3c7" />
                    <path d="M8 4.8v3.8M8 11.2h.01" stroke="#b45309" stroke-width="1.7" stroke-linecap="round" />
                  </svg>
                  <span>{{ item.label }}</span>
                </li>
              </ul>
            </section>

            <section class="setup-note-card">
              <strong>แจ้งให้ชัดก่อนเปิดรับสมัคร</strong>
              <p>หากมีการเปลี่ยนวัน เวลา หรือเส้นทาง ควรระบุช่องทางที่ผู้สมัครใช้ติดตามประกาศไว้ในรายละเอียดกิจกรรม</p>
            </section>
          </aside>
        </div>
      </template>

      <template v-else>
        <nav class="admin-tabs" aria-label="ส่วนดูข้อมูลกิจกรรม">
          <button v-for="item in viewTabs" :key="item.id" type="button" :aria-current="tab === item.id ? 'page' : undefined" @click="tab = item.id">
            {{ item.text }}
          </button>
        </nav>

        <EventOverview v-if="tab === 'general'" :event="editor" :status-label="eventStatusLabel(editor)" />
        <EventDescription v-if="tab === 'details'" :key="editor.id + mode" v-model="editor.description" :read-only="true" />
        <EventDistances v-if="tab === 'distances'" v-model="editor.distances" :registrations="editor.registrations" :read-only="true" :catalog="catalog" />
        <EventRegistrations v-if="tab === 'registrations'" :key="editor.id" :event-id="editor.id" :event-title="editor.title" :registrations="editor.registrations" :distances="editor.distances" @update-registrations="updateRegistrations" @session-expired="requireSignIn" />
      </template>
      </template>
      </main>
    </div>
  </div>
  <main v-else class="admin-gate admin-panel">
    <h1>จัดการกิจกรรม</h1>
    <p v-if="loading" role="status">กำลังตรวจสอบบัญชี…</p>
    <template v-else>
      <p v-if="error" class="message message-error" role="alert">{{ error }}</p>
      <p v-if="member">บัญชี “{{ member.name }}” ไม่มีสิทธิ์จัดการกิจกรรม (ต้องใช้บัญชีสมาชิกผู้จัดงาน MEMBER หรือผู้ดูแลระบบ ADMIN)</p>
      <button v-if="member" type="button" class="secondary-button" @click="signOut">ออกจากระบบเพื่อสลับบัญชี</button>
      <a v-else :href="signInUrl" class="secondary-button">เปิดหน้าเข้าสู่ระบบ</a>
      <a :href="homeUrl" class="back-link">กลับหน้าเว็บไซต์</a>
    </template>
  </main>
  <LeaveConfirmModal
    :open="leaveDialog.open"
    :saving-draft="leaveDialog.savingDraft"
    :save-draft-text="editor?.status === 'DRAFT' ? 'บันทึกฉบับร่าง' : 'บันทึกการแก้ไข'"
    title="ต้องการออกจากหน้าแก้ไขหรือไม่?"
    message="คุณมีข้อมูลกิจกรรมที่แก้ไขไว้แต่ยังไม่ได้บันทึก เลือกบันทึกไว้ก่อน ไม่ หรือออกจากหน้านี้ได้"
    @stay="closeLeaveDialog"
    @leave="confirmLeaveWithoutSave"
    @save-draft="confirmSaveDraftAndLeave"
  />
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
  <ImageCropModal
    :open="coverCrop.open"
    :file="coverCrop.file"
    :aspect="16 / 9"
    aspect-label="16:9 (รูปปกกิจกรรม)"
    :output-width="1600"
    title="ครอบตัดรูปปกกิจกรรม"
    @confirm="onCoverCropped"
    @cancel="coverCrop.open = false"
  />
</template>
