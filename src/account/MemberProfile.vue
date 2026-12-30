<script setup>
import { computed, onMounted, ref } from 'vue'
import { api, baseUrl } from './authClient.js'
import { apiCredentials, apiUrl } from '../config/api.js'
import { useBrand } from '../composables/useBrand.js'

const { brand } = useBrand()
import { optimizeImageFile } from '../utils/imageOptimize.js'
import { savePromptPayQrImage } from '../utils/savePromptPayQr.js'
import { sanitizeDigits, sanitizeNoDigits, validateDataPackForm } from './validateDataPack.js'
import SearchableSelect from '../components/SearchableSelect.vue'
import ThaiDatePicker from '../components/ThaiDatePicker.vue'
import ResultModal from '../components/ResultModal.vue'
import ConfirmModal from '../components/ConfirmModal.vue'
import AppIcon from '../components/AppIcon.vue'

const props = defineProps({
  member: { type: Object, required: true },
})
const emit = defineEmits(['sign-out', 'updated'])

const activeTab = ref('registrations')
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const notice = ref('')

const profile = ref({ name: props.member.name, email: '', isAdmin: props.member.isAdmin, roleName: props.member.isAdmin ? 'ADMIN' : 'GUEST' })
const roleDisplay = computed(() => {
  if (profile.value.roleName === 'ADMIN') return 'ผู้ดูแลระบบ (ADMIN)'
  if (profile.value.roleName === 'MEMBER') return 'ผู้จัดงาน (MEMBER)'
  return 'ผู้ใช้งานทั่วไป (GUEST)'
})
const editName = ref(props.member.name)

const registrations = ref([])
const dataPacks = ref([])
const options = ref({ genders: [], bloods: [], provinces: [] })
const districts = ref([])
const subdistricts = ref([])

const editingPackId = ref(null)
const showPackForm = ref(false)
const emptyForm = () => ({
  firstname: '',
  lastname: '',
  nid: '',
  tel: '',
  birthday: '',
  email: '',
  genderId: '',
  bloodId: '',
  provinceId: '',
  districtId: '',
  subdistId: '',
  addr1: '',
  addr2: '',
  emergencyName: '',
  emergencyTel: '',
  emergencyRelation: '',
})
const form = ref(emptyForm())

const selectedSubdistrict = computed(() =>
  subdistricts.value.find((item) => Number(item.id) === Number(form.value.subdistId)),
)

const calculatedAge = computed(() => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(form.value.birthday || '')
  if (!match) return ''
  const now = new Date()
  let age = now.getFullYear() - Number(match[1])
  const m = now.getMonth() + 1 - Number(match[2])
  if (m < 0 || (m === 0 && now.getDate() < Number(match[3]))) age--
  return age >= 0 ? `${age} ปี` : ''
})

const regisLabels = {
  CONFIRMED: 'ยืนยันแล้ว',
  PENDING_PAYMENT: 'รอชำระเงิน',
  CANCELLED: 'ยกเลิก',
  EXPIRED: 'หมดเวลา',
}
const paymentLabels = {
  PAID: 'ชำระแล้ว',
  FREE: 'ฟรี',
  PENDING: 'รอชำระ',
  UNDER_REVIEW: 'รอตรวจสลิป',
  REJECTED: 'สลิปไม่ผ่าน',
}

function regisClass(status) {
  if (status === 'CONFIRMED') return 'is-green'
  if (status === 'PENDING_PAYMENT') return 'is-amber'
  return 'is-muted'
}

function paymentClass(status) {
  if (status === 'PAID' || status === 'FREE') return 'is-green'
  if (status === 'UNDER_REVIEW' || status === 'PENDING') return 'is-amber'
  if (status === 'REJECTED') return 'is-red'
  return 'is-muted'
}

function maskNid(nid) {
  const digits = String(nid || '').replace(/\D/g, '')
  if (digits.length !== 13) return nid || '—'
  return `${digits[0]}-xxxx-xxxxx-${digits.slice(10, 12)}-${digits[12]}`
}

function formatThaiDate(value) {
  if (!value) return 'ยังไม่กำหนด'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

const cacheTtlMs = 24 * 60 * 60 * 1000
const memoryCache = new Map()

function readCache(key) {
  const mem = memoryCache.get(key)
  if (mem && mem.expiresAt > Date.now()) return mem.data
  try {
    const raw = localStorage.getItem('ath_msu_master:' + key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.expiresAt > Date.now()) {
      memoryCache.set(key, parsed)
      return parsed.data
    }
  } catch {}
  return null
}

function writeCache(key, data) {
  const entry = { data, expiresAt: Date.now() + cacheTtlMs }
  memoryCache.set(key, entry)
  try {
    localStorage.setItem('ath_msu_master:' + key, JSON.stringify(entry))
  } catch {}
}

async function fetchCachedMaster(key, url) {
  const cached = readCache(key)
  if (cached) {
    const valid = key === 'options'
      ? Boolean(cached.genders?.length && cached.bloods?.length && cached.provinces?.length)
      : Array.isArray(cached.items)
    if (valid) return cached
  }
  const data = await api(url)
  const shouldCache = key === 'options'
    ? Boolean(data.genders?.length && data.bloods?.length && data.provinces?.length)
    : Array.isArray(data.items) && data.items.length > 0
  if (shouldCache) writeCache(key, data)
  return data
}

async function loadDistricts(provinceId) {
  districts.value = []
  subdistricts.value = []
  if (!provinceId) return
  const result = await fetchCachedMaster(
    `districts:${provinceId}`,
    `/api/master/districts?provinceId=${encodeURIComponent(provinceId)}`,
  )
  districts.value = result.items || []
}

async function loadSubdistricts(districtId) {
  subdistricts.value = []
  if (!districtId) return
  const result = await fetchCachedMaster(
    `subdistricts:${districtId}`,
    `/api/master/subdistricts?districtId=${encodeURIComponent(districtId)}`,
  )
  subdistricts.value = result.items || []
}

async function onProvinceChange() {
  form.value.districtId = ''
  form.value.subdistId = ''
  await loadDistricts(form.value.provinceId)
}

async function onDistrictChange() {
  form.value.subdistId = ''
  await loadSubdistricts(form.value.districtId)
}

async function loadAll() {
  loading.value = true
  error.value = ''
  try {
    const [profRes, regRes, dpRes, optRes] = await Promise.all([
      api('/api/me/profile'),
      api('/api/me/registrations'),
      api('/api/me/datapacks'),
      fetchCachedMaster('options', '/api/master/options'),
    ])
    profile.value = profRes
    editName.value = profRes.name
    registrations.value = regRes.items || []
    dataPacks.value = dpRes.items || []
    options.value = optRes
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function openNewPack() {
  error.value = ''
  notice.value = ''
  editingPackId.value = null
  form.value = emptyForm()
  if (!options.value.genders.length || !options.value.bloods.length || !options.value.provinces.length) {
    try {
      options.value = await fetchCachedMaster('options', '/api/master/options')
    } catch (err) {
      error.value = err.message
    }
  }
  if (options.value.genders.length) form.value.genderId = options.value.genders[0].id
  if (options.value.bloods.length) form.value.bloodId = options.value.bloods[0].id
  districts.value = []
  subdistricts.value = []
  showPackForm.value = true
}

async function openEditPack(pack) {
  error.value = ''
  notice.value = ''
  editingPackId.value = pack.id
  form.value = {
    firstname: pack.firstname || '',
    lastname: pack.lastname || '',
    nid: pack.nid || '',
    tel: pack.tel || '',
    birthday: pack.birthday || '',
    email: pack.email || '',
    genderId: pack.genderId,
    bloodId: pack.bloodId,
    provinceId: pack.provinceId,
    districtId: pack.districtId,
    subdistId: pack.subdistId,
    addr1: pack.addr1 || '',
    addr2: pack.addr2 || '',
    emergencyName: pack.emergencyName || '',
    emergencyTel: pack.emergencyTel || '',
    emergencyRelation: pack.emergencyRelation || '',
  }
  await loadDistricts(pack.provinceId)
  await loadSubdistricts(pack.districtId)
  showPackForm.value = true
}

function closePackForm() {
  showPackForm.value = false
  editingPackId.value = null
  error.value = ''
}

async function savePack() {
  if (saving.value) return
  const validationError = validateDataPackForm(form.value)
  if (validationError) {
    error.value = validationError
    return
  }
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const path = editingPackId.value ? `/api/me/datapacks/${editingPackId.value}` : '/api/me/datapacks'
    const method = editingPackId.value ? 'PATCH' : 'POST'
    const result = await api(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value),
    })
    dataPacks.value = result.items || []
    notice.value = editingPackId.value ? 'อัปเดตข้อมูลผู้สมัครแล้ว' : 'เพิ่มข้อมูลผู้สมัคร (DataPack) เรียบร้อยแล้ว'
    showPackForm.value = false
    editingPackId.value = null
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

async function saveProfile() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await api('/api/me/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: editName.value }),
    })
    profile.value = { ...profile.value, name: result.name }
    emit('updated', result)
    notice.value = 'บันทึกชื่อบัญชีเรียบร้อยแล้ว'
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

const payingItem = ref(null)
const payQr = ref(null)
const payQrLoading = ref(false)
const payQrError = ref('')
const savingPayQr = ref(false)

async function downloadPayModalQr() {
  if (!payQr.value?.svg || !payingItem.value || savingPayQr.value) return
  savingPayQr.value = true
  try {
    await savePromptPayQrImage({
      svg: payQr.value.svg,
      recipientName: payQr.value.recipientName || '',
      amountText: Number(payingItem.value.amount ?? payingItem.value.price).toLocaleString('th-TH'),
      eventTitle: payingItem.value.eventTitle || '',
    })
  } finally {
    savingPayQr.value = false
  }
}
const paySlipFile = ref(null)
const payError = ref('')
const paySubmitting = ref(false)
const detailItem = ref(null)
const resultModal = ref({ open: false, tone: 'success', title: '', message: '', bibNumber: '' })
const cancelModal = ref({ open: false, item: null, submitting: false })
const deleteAccountModal = ref({ open: false, confirmText: '', error: '', submitting: false })

function openDeleteAccountModal() {
  deleteAccountModal.value = { open: true, confirmText: '', error: '', submitting: false }
}

function closeDeleteAccountModal() {
  if (deleteAccountModal.value.submitting) return
  deleteAccountModal.value = { open: false, confirmText: '', error: '', submitting: false }
}

const canConfirmDeleteAccount = computed(
  () => deleteAccountModal.value.confirmText.trim().toLowerCase() === 'confirm',
)

async function confirmDeleteAccount() {
  if (!canConfirmDeleteAccount.value || deleteAccountModal.value.submitting) return
  deleteAccountModal.value.submitting = true
  deleteAccountModal.value.error = ''
  try {
    const res = await fetch(apiUrl('/api/me/account'), {
      method: 'DELETE',
      credentials: apiCredentials,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmText: deleteAccountModal.value.confirmText.trim() }),
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok) {
      deleteAccountModal.value.error = result.message || 'ลบบัญชีไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      return
    }
    deleteAccountModal.value.open = false
    location.replace(baseUrl)
  } catch {
    deleteAccountModal.value.error = 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    deleteAccountModal.value.submitting = false
  }
}

function promptCancelRegis(item) {
  if (!isUnpaidPending(item) || cancelModal.value.submitting) return
  cancelModal.value = { open: true, item, submitting: false }
}

function closeCancelModal() {
  if (cancelModal.value.submitting) return
  cancelModal.value = { open: false, item: null, submitting: false }
}

async function confirmCancelRegis() {
  const target = cancelModal.value.item
  if (!target || cancelModal.value.submitting) return
  cancelModal.value.submitting = true
  try {
    const res = await fetch(apiUrl(`/api/me/registrations/${target.id}/cancel`), {
      method: 'POST',
      credentials: apiCredentials,
    })
    const result = await res.json().catch(() => ({}))
    cancelModal.value = { open: false, item: null, submitting: false }
    if (!res.ok) {
      resultModal.value = {
        open: true,
        tone: 'error',
        title: 'ยกเลิกไม่สำเร็จ',
        message: result.message || 'ไม่สามารถยกเลิกใบสมัครได้ กรุณาลองใหม่อีกครั้ง',
        bibNumber: '',
      }
      return
    }
    if (detailItem.value?.id === target.id) detailItem.value = null
    const regRes = await api('/api/me/registrations')
    registrations.value = regRes.items || []
    resultModal.value = {
      open: true,
      tone: 'success',
      title: 'ยกเลิกใบสมัครแล้ว',
      message: result.message || 'ยกเลิกใบสมัครและคืนโควตาเรียบร้อยแล้ว',
      bibNumber: '',
    }
  } catch {
    cancelModal.value = { open: false, item: null, submitting: false }
    resultModal.value = {
      open: true,
      tone: 'error',
      title: 'เชื่อมต่อไม่สำเร็จ',
      message: 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
      bibNumber: '',
    }
  }
}

const payQrSrc = computed(() =>
  payQr.value?.svg
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(payQr.value.svg)
    : '',
)

function isUnpaidPending(item) {
  return (
    item.registrationStatus === 'PENDING_PAYMENT' &&
    Number(item.amount ?? item.price ?? 0) > 0 &&
    (!item.paymentStatus || ['PENDING', 'REJECTED'].includes(item.paymentStatus))
  )
}

function canPayLaterItem(item) {
  return isUnpaidPending(item) && (!item.registrationState || item.registrationState === 'OPEN')
}

function isPayWindowClosed(item) {
  return isUnpaidPending(item) && item.registrationState && item.registrationState !== 'OPEN'
}

async function openPayModal(item) {
  payingItem.value = item
  payQr.value = null
  payQrError.value = ''
  paySlipFile.value = null
  payError.value = ''
  if (!item.eventId || !item.distanceId) return
  payQrLoading.value = true
  try {
    payQr.value = await api(
      `/api/v1/events/${encodeURIComponent(item.eventId)}/payment-qr?distanceId=${encodeURIComponent(item.distanceId)}`,
    )
  } catch (err) {
    payQrError.value = err.message
  } finally {
    payQrLoading.value = false
  }
}

function closePayModal() {
  if (paySubmitting.value) return
  payingItem.value = null
}

async function onPaySlipChange(event) {
  const [file] = event.target.files || []
  event.target.value = ''
  payError.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    payError.value = 'รองรับไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 8 MB'
    return
  }
  paySlipFile.value = await optimizeImageFile(file, {
    maxWidth: 1400,
    maxHeight: 1400,
    quality: 0.85,
    preserveAlpha: false,
    preferType: 'image/jpeg',
    skipIfUnderBytes: 250 * 1024,
  })
}

async function submitPayLater() {
  if (!payingItem.value || !paySlipFile.value || paySubmitting.value) return
  paySubmitting.value = true
  payError.value = ''
  try {
    const form = new FormData()
    form.append('slip', paySlipFile.value)
    const res = await fetch(apiUrl(`/api/me/registrations/${payingItem.value.id}/pay`), {
      method: 'POST',
      credentials: apiCredentials,
      body: form,
    })
    const result = await res.json().catch(() => ({}))
    if (!res.ok) {
      const msg = result.message || 'ส่งสลิปไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      payError.value = msg
      const errorTitles = {
        REGISTRATION_NOT_OPEN: 'ยังไม่เปิดรับสมัคร',
        REGISTRATION_CLOSED: 'หมดเขตชำระเงิน',
        DUPLICATE_SLIP: 'สลิปซ้ำ',
      }
      resultModal.value = {
        open: true,
        tone: 'error',
        title: errorTitles[result.code] || (res.status === 409 ? 'ไม่สามารถชำระเงินได้' : 'ไม่ผ่านการตรวจสอบ'),
        message: msg,
        bibNumber: '',
      }
      return
    }
    notice.value = result.message || 'ส่งสลิปเรียบร้อยแล้ว'
    payingItem.value = null
    const isConfirmed = result.registrationStatus === 'CONFIRMED'
    resultModal.value = {
      open: true,
      tone: isConfirmed ? 'success' : 'warning',
      title: isConfirmed ? 'สลิปผ่านการตรวจสอบ' : 'รอตรวจสอบสลิป',
      message: notice.value,
      bibNumber: result.bibNumber || '',
    }
    const regRes = await api('/api/me/registrations')
    registrations.value = regRes.items || []
  } catch {
    payError.value = 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
  } finally {
    paySubmitting.value = false
  }
}

onMounted(loadAll)
</script>

<template>
  <div class="profile-page">
    <header class="profile-topbar">
      <div class="profile-wrap profile-topbar-inner">
        <a :href="baseUrl" class="profile-brand">
          <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="profile-brand-mark" style="background: #fff; object-fit: contain; padding: 2px; border: 1px solid rgba(255,255,255,0.25);" />
          <span v-else class="profile-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <path d="M5 17 11 7M10 17 16 7M15 17 19 10" />
            </svg>
          </span>
          <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
        </a>
        <div class="profile-topbar-actions">
          <a :href="baseUrl" class="profile-nav-link">กลับหน้าหลัก</a>
          <a v-if="profile.isAdmin || profile.canManageEvents || profile.roleName === 'MEMBER'" :href="baseUrl + 'admin/'" class="profile-nav-link is-accent">{{ profile.isAdmin ? 'หน้าผู้ดูแลระบบ' : 'จัดการกิจกรรม / บัญชีรับเงิน' }}</a>
          <button type="button" class="profile-logout-btn" @click="emit('sign-out')">ออกจากระบบ</button>
        </div>
      </div>
    </header>

    <main class="profile-wrap profile-main">
      <section class="profile-hero">
        <div class="profile-hero-copy">
          <p class="profile-eyebrow">MEMBER PROFILE / MSU ATHLETICS</p>
          <h1>สวัสดี, {{ profile.name }}</h1>
          <div class="profile-hero-meta">
            <span v-if="profile.email">{{ profile.email }}</span>
            <span class="profile-role-badge">{{ roleDisplay }}</span>
          </div>
        </div>
        <svg class="profile-hero-lines" viewBox="0 0 420 140" fill="none" aria-hidden="true">
          <path d="M10 150C110 120 150 55 430 15" stroke="#c22133" stroke-opacity="0.34" stroke-width="1.5" />
          <path d="M55 155C145 125 185 68 430 32" stroke="#c22133" stroke-opacity="0.24" stroke-width="1.5" />
          <path d="M105 160C185 132 220 82 430 50" stroke="#c22133" stroke-opacity="0.16" stroke-width="1.5" />
        </svg>
      </section>

      <nav class="profile-tabs" aria-label="เมนูบัญชีสมาชิก">
        <button type="button" :aria-current="activeTab === 'registrations' ? 'page' : undefined" @click="activeTab = 'registrations'; notice = ''; error = ''">
          <span>การสมัครแข่งขัน</span>
          <span class="profile-tab-count">{{ registrations.length }}</span>
        </button>
        <button type="button" :aria-current="activeTab === 'datapacks' ? 'page' : undefined" @click="activeTab = 'datapacks'; notice = ''; error = ''">
          <span>ข้อมูลผู้สมัคร (DataPack)</span>
          <span class="profile-tab-count">{{ dataPacks.length }}</span>
        </button>
        <button type="button" :aria-current="activeTab === 'settings' ? 'page' : undefined" @click="activeTab = 'settings'; notice = ''; error = ''">
          <span>ตั้งค่าบัญชี</span>
        </button>
      </nav>

      <p v-if="error" class="profile-alert is-error" role="alert">{{ error }}</p>
      <p v-if="notice" class="profile-alert is-success" role="status">{{ notice }}</p>

      <p v-if="loading" class="profile-loading" role="status">กำลังโหลดข้อมูลโปรไฟล์…</p>

      <template v-else>
        <!-- Tab 1: Registrations -->
        <section v-if="activeTab === 'registrations'" class="profile-section">
          <div class="profile-section-head">
            <div>
              <h2>ประวัติการสมัครแข่งขัน</h2>
              <p>ติดตามสถานะการสมัคร เลขบิบ และการชำระเงินของคุณ</p>
            </div>
            <a :href="baseUrl + 'events/'" class="profile-btn-outline">ดูกิจกรรมที่เปิดรับ</a>
          </div>

          <div v-if="registrations.length" class="regis-list">
            <article v-for="item in registrations" :key="item.id" class="regis-card is-clickable" role="button" tabindex="0" @click="detailItem = item" @keydown.enter="detailItem = item" @keydown.space.prevent="detailItem = item">
              <div class="regis-card-main">
                <p class="regis-card-eyebrow">{{ item.distance }}<span v-if="item.ageGroupName"> · {{ item.ageGroupName }}</span></p>
                <h3>{{ item.eventTitle }}</h3>
                <p class="regis-card-meta">
                  <span>{{ formatThaiDate(item.eventStartsAt) }}</span>
                  <span v-if="item.location">· {{ item.location }}</span>
                  <span>· ผู้สมัคร: {{ item.athleteName }}</span>
                  <span v-if="item.accessoriesSummary">· {{ item.accessoriesSummary }}</span>
                </p>
              </div>
              <div class="regis-card-side">
                <div class="regis-badges">
                  <span v-if="item.eventStatus === 'CANCELLED'" class="profile-pill is-cancelled">กิจกรรมถูกยกเลิก</span>
                  <span class="profile-pill" :class="regisClass(item.registrationStatus)">{{ regisLabels[item.registrationStatus] || item.registrationStatus }}</span>
                  <span v-if="item.paymentStatus" class="profile-pill" :class="paymentClass(item.paymentStatus)">{{ paymentLabels[item.paymentStatus] || item.paymentStatus }}</span>
                </div>
                <div class="regis-numbers">
                  <span>BIB: <strong>{{ item.bibNumber || 'รอจัดเลข' }}</strong></span>
                  <span>ค่าสมัคร: <strong>฿{{ item.amount ?? item.price }}</strong></span>
                </div>
                <div class="regis-card-actions">
                  <button
                    v-if="canPayLaterItem(item)"
                    type="button"
                    class="profile-btn-primary regis-pay-btn"
                    @click.stop="openPayModal(item)"
                  >
                    ชำระเงิน / แนบสลิป
                  </button>
                  <span v-else-if="isPayWindowClosed(item)" class="profile-pill is-muted">
                    {{ item.eventStatus === 'CANCELLED' ? 'กิจกรรมถูกยกเลิก' : (item.registrationState === 'UPCOMING' ? 'ยังไม่ถึงเวลาเปิดชำระ' : 'หมดเขตชำระเงิน') }}
                  </span>
                  <button
                    v-if="isUnpaidPending(item)"
                    type="button"
                    class="profile-btn-outline regis-cancel-btn"
                    @click.stop="promptCancelRegis(item)"
                  >
                    ยกเลิกใบสมัคร
                  </button>
                  <span class="regis-detail-hint">ดูรายละเอียด <AppIcon name="chevron-right" :size="14" /></span>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="profile-empty">
            <h3>ยังไม่มีรายการสมัครแข่งขัน</h3>
            <p>เตรียมข้อมูลผู้สมัคร (DataPack) ไว้ล่วงหน้าเพื่อให้สมัครกิจกรรมได้รวดเร็วขึ้น</p>
            <div class="profile-empty-actions">
              <button type="button" class="profile-btn-primary" @click="activeTab = 'datapacks'; openNewPack()">+ เพิ่มข้อมูลผู้สมัคร</button>
              <a :href="baseUrl + 'events/'" class="profile-btn-outline">ดูกิจกรรม</a>
            </div>
          </div>
        </section>

        <!-- Tab 2: DataPacks -->
        <section v-else-if="activeTab === 'datapacks'" class="profile-section">
          <div class="profile-section-head">
            <div>
              <h2>ข้อมูลผู้สมัคร (DataPack)</h2>
              <p>เก็บข้อมูลนักกีฬาได้หลายชุดสำหรับสมัครให้ตนเองหรือบุคคลอื่น</p>
            </div>
            <button v-if="!showPackForm" type="button" class="profile-btn-primary" @click="openNewPack">+ เพิ่มข้อมูลผู้สมัคร</button>
          </div>

          <form v-if="showPackForm" class="profile-card dp-form" @submit.prevent="savePack">
            <div class="dp-form-head">
              <h3>{{ editingPackId ? 'แก้ไขข้อมูลผู้สมัคร' : 'เพิ่มข้อมูลผู้สมัครใหม่' }}</h3>
              <button type="button" class="profile-btn-text" @click="closePackForm">ยกเลิก</button>
            </div>

            <div class="dp-group">
              <h4>ข้อมูลส่วนตัว</h4>
              <div class="dp-grid">
                <label>ชื่อจริง *<input v-model="form.firstname" maxlength="155" placeholder="สมชาย" required @input="form.firstname = sanitizeNoDigits(form.firstname, 155)"></label>
                <label>นามสกุล *<input v-model="form.lastname" maxlength="155" placeholder="ใจดี" required @input="form.lastname = sanitizeNoDigits(form.lastname, 155)"></label>
                <label>เลขบัตรประชาชน (13 หลัก) *<input v-model="form.nid" inputmode="numeric" maxlength="13" pattern="\d{13}" placeholder="1234567890123" required @input="form.nid = sanitizeDigits(form.nid, 13)"></label>
                <label>เบอร์โทรศัพท์ (10 หลัก) *<input v-model="form.tel" inputmode="numeric" maxlength="10" pattern="0\d{8,9}" placeholder="0812345678" required @input="form.tel = sanitizeDigits(form.tel, 10)"></label>
                <label>วันเกิด *<ThaiDatePicker v-model="form.birthday" placeholder="เลือกวันเกิด" required /></label>
                <label>อายุ (คำนวณอัตโนมัติ)<input :value="calculatedAge" disabled placeholder="เลือกวันเกิดเพื่อคำนวณ"></label>
                <label class="span-2">อีเมล (ไม่บังคับ)<input v-model="form.email" type="email" maxlength="255" placeholder="name@example.com"></label>
                <label>เพศ *
                  <SearchableSelect
                    v-model="form.genderId"
                    :options="options.genders"
                    placeholder="เลือกเพศ"
                    required
                  />
                </label>
                <label>กรุ๊ปเลือด *
                  <SearchableSelect
                    v-model="form.bloodId"
                    :options="options.bloods"
                    placeholder="เลือกกรุ๊ปเลือด"
                    required
                  />
                </label>
              </div>
            </div>

            <div class="dp-group">
              <h4>ที่อยู่สำหรับติดต่อ / จัดส่ง</h4>
              <div class="dp-grid">
                <label class="span-2">ที่อยู่ (บ้านเลขที่ หมู่ ถนน) *<input v-model="form.addr1" maxlength="255" placeholder="123 หมู่ 4 ต.ขามเรียง" required></label>
                <label class="span-2">รายละเอียดเพิ่มเติม (ไม่บังคับ)<input v-model="form.addr2" maxlength="255" placeholder="อาคาร / ห้อง / ซอย"></label>
                <label>จังหวัด *
                  <SearchableSelect
                    v-model="form.provinceId"
                    :options="options.provinces"
                    placeholder="เลือกหรือพิมพ์ค้นหาจังหวัด"
                    required
                    @change="onProvinceChange"
                  />
                </label>
                <label>อำเภอ / เขต *
                  <SearchableSelect
                    v-model="form.districtId"
                    :options="districts"
                    placeholder="เลือกหรือพิมพ์ค้นหาอำเภอ/เขต"
                    :disabled="!districts.length"
                    required
                    @change="onDistrictChange"
                  />
                </label>
                <label>ตำบล / แขวง *
                  <SearchableSelect
                    v-model="form.subdistId"
                    :options="subdistricts"
                    placeholder="เลือกหรือพิมพ์ค้นหาตำบล/แขวง"
                    :disabled="!subdistricts.length"
                    show-hint
                    required
                  />
                </label>
                <label>รหัสไปรษณีย์<input :value="selectedSubdistrict?.postCode || ''" readonly placeholder="อัตโนมัติ"></label>
              </div>
            </div>

            <div class="dp-group">
              <h4>ผู้ติดต่อฉุกเฉิน (ไม่บังคับ)</h4>
              <div class="dp-grid dp-grid-3">
                <label>ชื่อ-นามสกุล<input v-model="form.emergencyName" maxlength="155" placeholder="ชื่อผู้ติดต่อฉุกเฉิน" @input="form.emergencyName = sanitizeNoDigits(form.emergencyName, 155)"></label>
                <label>เบอร์โทรศัพท์ (10 หลัก)<input v-model="form.emergencyTel" inputmode="numeric" maxlength="10" pattern="0\d{8,9}" placeholder="0812345678" @input="form.emergencyTel = sanitizeDigits(form.emergencyTel, 10)"></label>
                <label>ความสัมพันธ์<input v-model="form.emergencyRelation" maxlength="50" placeholder="เช่น บิดา / มารดา"></label>
              </div>
            </div>

            <div class="dp-form-actions">
              <button type="button" class="profile-btn-outline" @click="closePackForm">ยกเลิก</button>
              <button type="submit" class="profile-btn-primary" :disabled="saving">{{ saving ? 'กำลังบันทึก…' : (editingPackId ? 'บันทึกการแก้ไข' : 'เพิ่มข้อมูลผู้สมัคร') }}</button>
            </div>
          </form>

          <div v-if="dataPacks.length" class="dp-list">
            <article v-for="pack in dataPacks" :key="pack.id" class="dp-card">
              <div class="dp-card-head">
                <div>
                  <h3>{{ pack.firstname }} {{ pack.lastname }}</h3>
                  <p>{{ pack.genderName }} · กรุ๊ปเลือด {{ pack.bloodName }} · เกิด {{ formatThaiDate(pack.birthday) }}</p>
                </div>
                <button type="button" class="profile-btn-outline" @click="openEditPack(pack)">แก้ไข</button>
              </div>
              <dl class="dp-meta">
                <div><dt>เลขบัตรประชาชน</dt><dd>{{ maskNid(pack.nid) }}</dd></div>
                <div><dt>เบอร์โทรศัพท์</dt><dd>{{ pack.tel }}</dd></div>
                <div class="span-2"><dt>ที่อยู่</dt><dd>{{ pack.addr1 }} {{ pack.addr2 || '' }} ต.{{ pack.subdistName }} อ.{{ pack.districtName }} จ.{{ pack.provinceName }} {{ pack.postCode }}</dd></div>
                <div v-if="pack.emergencyName" class="span-2"><dt>ผู้ติดต่อฉุกเฉิน</dt><dd>{{ pack.emergencyName }} ({{ pack.emergencyRelation }}) · {{ pack.emergencyTel }}</dd></div>
              </dl>
            </article>
          </div>
          <div v-else-if="!showPackForm" class="profile-empty">
            <h3>ยังไม่มีข้อมูลผู้สมัคร (DataPack)</h3>
            <p>เพิ่มข้อมูลส่วนตัวและที่อยู่ไว้ก่อน เพื่อให้สมัครงานวิ่งได้ในไม่กี่คลิก</p>
            <button type="button" class="profile-btn-primary" @click="openNewPack">+ เพิ่มข้อมูลผู้สมัครชุดแรก</button>
          </div>
        </section>

        <!-- Tab 3: Account Settings -->
        <section v-else class="profile-section">
          <div class="profile-section-head">
            <div>
              <h2>ตั้งค่าบัญชี</h2>
              <p>จัดการชื่อที่แสดงและดูรายละเอียดบัญชีของคุณ</p>
            </div>
          </div>
          <form class="profile-card settings-card" @submit.prevent="saveProfile">
            <label>ชื่อที่แสดง<input v-model="editName" maxlength="150" required></label>
            <label>อีเมลที่ใช้เข้าสู่ระบบ<input :value="profile.email" readonly></label>
            <label>สิทธิ์บัญชี<input :value="roleDisplay" readonly></label>
            <div class="dp-form-actions">
              <button type="submit" class="profile-btn-primary" :disabled="saving">{{ saving ? 'กำลังบันทึก…' : 'บันทึกข้อมูลบัญชี' }}</button>
            </div>
          </form>

          <section v-if="profile.roleName !== 'ADMIN'" class="profile-card danger-zone-card" aria-labelledby="danger-zone-title">
            <div>
              <h3 id="danger-zone-title">ลบบัญชีผู้ใช้</h3>
              <p>คุณสามารถขอลบบัญชีและข้อมูลส่วนตัว (DataPack) ได้ตลอดเวลา การดำเนินการนี้ไม่สามารถย้อนกลับได้ หากมีประวัติการสมัครแข่งขันเดิม ระบบจะลบข้อมูลส่วนตัวออกและเก็บเฉพาะสถิติการแข่งขันแบบไม่ระบุตัวตน</p>
            </div>
            <button type="button" class="danger-outline-btn" @click="openDeleteAccountModal">
              ลบบัญชีถาวร
            </button>
          </section>
        </section>
      </template>
    </main>

    <div v-if="detailItem" class="pay-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="detail-modal-title" @click.self="detailItem = null">
      <div class="pay-modal-card detail-modal-card">
        <div class="pay-modal-head">
          <div>
            <p class="regis-card-eyebrow">{{ detailItem.distance }}<span v-if="detailItem.ageGroupName"> · {{ detailItem.ageGroupName }}</span></p>
            <h3 id="detail-modal-title">{{ detailItem.eventTitle }}</h3>
          </div>
          <button type="button" class="profile-btn-text" aria-label="ปิด" @click="detailItem = null"><AppIcon name="x" :size="18" /></button>
        </div>

        <div class="detail-bib-box">
          <span>เลขบิบ (BIB)</span>
          <strong>{{ detailItem.bibNumber || 'รอจัดเลข' }}</strong>
        </div>

        <div class="regis-badges">
          <span v-if="detailItem.eventStatus === 'CANCELLED'" class="profile-pill is-cancelled">กิจกรรมถูกยกเลิก</span>
          <span class="profile-pill" :class="regisClass(detailItem.registrationStatus)">{{ regisLabels[detailItem.registrationStatus] || detailItem.registrationStatus }}</span>
          <span v-if="detailItem.paymentStatus" class="profile-pill" :class="paymentClass(detailItem.paymentStatus)">{{ paymentLabels[detailItem.paymentStatus] || detailItem.paymentStatus }}</span>
        </div>
        <p v-if="detailItem.eventStatus === 'CANCELLED'" class="profile-alert is-error" style="margin: 12px 0 0;">
          กิจกรรมนี้ถูกยกเลิกโดยผู้จัดงาน/ผู้ดูแลระบบ หากได้ชำระเงินแล้วกรุณาติดต่อผู้จัดงานเพื่อดำเนินการคืนเงิน
        </p>

        <dl class="detail-rows">
          <div><dt>เลขที่ใบสมัคร</dt><dd>#{{ detailItem.id }}</dd></div>
          <div><dt>ผู้สมัคร</dt><dd>{{ detailItem.athleteName }}</dd></div>
          <div><dt>วันจัดงาน</dt><dd>{{ formatThaiDate(detailItem.eventStartsAt) }}</dd></div>
          <div v-if="detailItem.location"><dt>สถานที่</dt><dd>{{ detailItem.location }}</dd></div>
          <div v-if="detailItem.ageGroupName"><dt>รุ่นอายุ</dt><dd>{{ detailItem.ageGroupName }}</dd></div>
          <div v-if="detailItem.accessoriesSummary"><dt>เสื้อ / ของที่ระลึก</dt><dd>{{ detailItem.accessoriesSummary }}</dd></div>
          <div><dt>ค่าสมัคร</dt><dd>฿{{ Number(detailItem.amount ?? detailItem.price).toLocaleString('th-TH', { minimumFractionDigits: 2 }) }}</dd></div>
          <div v-if="detailItem.registeredAt"><dt>วันที่สมัคร</dt><dd>{{ formatThaiDate(detailItem.registeredAt) }}</dd></div>
        </dl>

        <div class="pay-modal-actions">
          <a v-if="detailItem.eventId" :href="`${baseUrl}register/?event=${encodeURIComponent(detailItem.eventId)}`" class="profile-btn-outline">ดูรายละเอียดงาน</a>
          <button
            v-if="isUnpaidPending(detailItem)"
            type="button"
            class="profile-btn-outline regis-cancel-btn"
            @click="const target = detailItem; detailItem = null; promptCancelRegis(target)"
          >
            ยกเลิกใบสมัคร
          </button>
          <button
            v-if="canPayLaterItem(detailItem)"
            type="button"
            class="profile-btn-primary"
            @click="const target = detailItem; detailItem = null; openPayModal(target)"
          >
            ชำระเงิน / แนบสลิป
          </button>
          <button v-else type="button" class="profile-btn-primary" @click="detailItem = null">ปิด</button>
        </div>
      </div>
    </div>

    <div v-if="payingItem" class="pay-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="pay-modal-title" @click.self="closePayModal">
      <div class="pay-modal-card">
        <div class="pay-modal-head">
          <div>
            <p class="regis-card-eyebrow">{{ payingItem.distance }}</p>
            <h3 id="pay-modal-title">ชำระเงิน — {{ payingItem.eventTitle }}</h3>
          </div>
          <button type="button" class="profile-btn-text" aria-label="ปิด" :disabled="paySubmitting" @click="closePayModal"><AppIcon name="x" :size="18" /></button>
        </div>

        <div class="pay-modal-qr">
          <div v-if="payQrLoading" class="pay-qr-empty">กำลังสร้าง QR พร้อมเพย์…</div>
          <template v-else-if="payQrSrc">
            <img :src="payQrSrc" alt="QR Code พร้อมเพย์สำหรับชำระค่าสมัคร" />
            <strong>{{ payQr.recipientName }}</strong>
            <span>ยอดชำระ ฿{{ Number(payingItem.amount ?? payingItem.price).toLocaleString('th-TH') }}</span>
            <button type="button" class="profile-btn-outline pay-qr-save-btn" :disabled="savingPayQr" @click="downloadPayModalQr">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
              <span>{{ savingPayQr ? 'กำลังเตรียมรูป…' : 'บันทึกรูป QR' }}</span>
            </button>
          </template>
          <div v-else class="pay-qr-empty">{{ payQrError || 'ไม่พบ QR พร้อมเพย์สำหรับกิจกรรมนี้' }}</div>
        </div>

        <label class="pay-slip-picker">
          <span>{{ paySlipFile ? paySlipFile.name : 'เลือกไฟล์สลิปโอนเงิน (JPG, PNG, WebP ไม่เกิน 5 MB)' }}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" @change="onPaySlipChange" />
        </label>

        <p v-if="payError" class="profile-alert is-error" role="alert">{{ payError }}</p>

        <div class="pay-modal-actions">
          <button type="button" class="profile-btn-outline" :disabled="paySubmitting" @click="closePayModal">ยกเลิก</button>
          <button type="button" class="profile-btn-primary" :disabled="!paySlipFile || paySubmitting" @click="submitPayLater">
            {{ paySubmitting ? 'กำลังตรวจสอบสลิป…' : 'ส่งสลิปเพื่อตรวจสอบ' }}
          </button>
        </div>
      </div>
    </div>
    <div
      v-if="deleteAccountModal.open"
      class="pay-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-account-title"
      @click.self="closeDeleteAccountModal"
    >
      <div class="pay-modal-card delete-account-modal">
        <div class="pay-modal-head">
          <div>
            <p class="regis-card-eyebrow" style="color: #b42318;">DANGER ZONE</p>
            <h3 id="delete-account-title">ยืนยันการลบบัญชีถาวร</h3>
          </div>
          <button type="button" class="profile-btn-text" aria-label="ปิด" :disabled="deleteAccountModal.submitting" @click="closeDeleteAccountModal">
            <AppIcon name="x" :size="18" />
          </button>
        </div>

        <p class="delete-account-desc">
          บัญชีและข้อมูลส่วนตัวทั้งหมดของคุณจะถูกลบและ<strong>ไม่สามารถกู้คืนได้</strong> หากต้องการยืนยันกรุณาพิมพ์คำว่า <code>confirm</code> ในช่องด้านล่าง
        </p>

        <form class="delete-account-form" @submit.prevent="confirmDeleteAccount">
          <label>
            <span>พิมพ์คำว่า <strong>confirm</strong> เพื่อยืนยัน</span>
            <input
              v-model="deleteAccountModal.confirmText"
              type="text"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              placeholder="confirm"
              :disabled="deleteAccountModal.submitting"
            >
          </label>
          <p v-if="deleteAccountModal.error" class="profile-alert is-error" role="alert">{{ deleteAccountModal.error }}</p>
          <div class="pay-modal-actions">
            <button type="button" class="profile-btn-outline" :disabled="deleteAccountModal.submitting" @click="closeDeleteAccountModal">ยกเลิก</button>
            <button
              type="submit"
              class="danger-solid-btn"
              :disabled="!canConfirmDeleteAccount || deleteAccountModal.submitting"
            >
              {{ deleteAccountModal.submitting ? 'กำลังลบบัญชี…' : 'ยืนยันลบบัญชีถาวร' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <ConfirmModal
      :open="cancelModal.open"
      title="ยืนยันยกเลิกใบสมัคร"
      :message="cancelModal.item ? `ต้องการยกเลิกใบสมัคร #${cancelModal.item.id} (${cancelModal.item.eventTitle} — ${cancelModal.item.distance}) ใช่หรือไม่? โควตาจะถูกคืนกลับให้ผู้สมัครคนอื่นทันที` : ''"
      confirm-text="ยืนยันยกเลิก"
      tone="danger"
      @confirm="confirmCancelRegis"
      @cancel="closeCancelModal"
    />
    <ResultModal
      :open="resultModal.open"
      :tone="resultModal.tone"
      :title="resultModal.title"
      :message="resultModal.message"
      :bib-number="resultModal.bibNumber"
      @close="resultModal.open = false"
    />
  </div>
</template>

<style scoped>
.profile-page {
  min-height: 100dvh;
  background: #faf7f6;
  color: #271b1d;
}

.profile-wrap {
  width: min(100% - 32px, 1080px);
  margin-inline: auto;
}

.profile-topbar {
  background: #230f15;
  color: #ffffff;
  border-bottom: 1px solid #3a1d26;
}

.profile-topbar-inner {
  min-height: 68px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}

.profile-brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: #ffffff;
  text-decoration: none;
  line-height: 1.25;
}

.profile-brand-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 6px;
  background: #c22133;
}

.profile-brand strong { display: block; font-size: 15px; font-weight: 800; }
.profile-brand small { display: block; font-size: 9px; letter-spacing: 0.1em; color: #dfc0c7; }

.profile-topbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.profile-nav-link {
  color: #e9d7db;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.profile-nav-link:hover { color: #ffffff; }
.profile-nav-link.is-accent { color: #ffc4cf; }

.profile-logout-btn {
  padding: 6px 12px;
  border: 1px solid #6b3b47;
  border-radius: 7px;
  background: transparent;
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.profile-logout-btn:hover { background: #3f1d27; }

.profile-main {
  padding-block: 28px 52px;
  display: grid;
  gap: 20px;
}

.profile-hero {
  position: relative;
  overflow: hidden;
  padding: 28px 30px;
  border-radius: 14px;
  background: linear-gradient(125deg, #2b1017 0%, #441623 65%, #37101b 100%);
  color: #ffffff;
}

.profile-hero-copy { position: relative; z-index: 1; display: grid; gap: 6px; }
.profile-eyebrow { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; color: #f1cdd5; }
.profile-hero h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); font-weight: 850; }
.profile-hero-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; font-size: 13px; color: #e2cfd3; }
.profile-role-badge {
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  font-size: 11px;
  font-weight: 700;
}

.profile-hero-lines {
  position: absolute;
  right: -10px;
  bottom: -10px;
  width: min(50%, 420px);
  height: 100%;
  pointer-events: none;
}

.profile-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-bottom: 1px solid #e7dddb;
}

.profile-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 16px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: #6f5f62;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}

.profile-tabs button[aria-current="page"] {
  color: #c22133;
  border-bottom-color: #c22133;
}

.profile-tab-count {
  padding: 1px 7px;
  border-radius: 999px;
  background: #f0e6e4;
  color: #5b4c4f;
  font-size: 11px;
}

.profile-tabs button[aria-current="page"] .profile-tab-count {
  background: #fbecef;
  color: #c22133;
}

.profile-alert {
  margin: 0;
  padding: 10px 14px;
  border-radius: 8px;
  font-size: 13px;
}

.profile-alert.is-error { background: #fce9ed; color: #921b2e; border: 1px solid #f5cdd6; }
.profile-alert.is-success { background: #eaf7ee; color: #166534; border: 1px solid #c5e8d0; }
.profile-loading { color: #6f5f62; font-size: 14px; }

.profile-section { display: grid; gap: 16px; }
.profile-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.profile-section-head h2 { margin: 0; font-size: 20px; font-weight: 800; }
.profile-section-head p { margin: 2px 0 0; font-size: 13px; color: #7e7073; }

.profile-btn-primary,
.profile-btn-outline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 8px 16px;
  border-radius: 8px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.profile-btn-primary { border: 1px solid #c22133; background: #c22133; color: #ffffff; }
.profile-btn-primary:hover { background: #a4192a; }
.profile-btn-outline { border: 1px solid #dfd5d3; background: #ffffff; color: #271b1d; }
.profile-btn-outline:hover { background: #fbecef; border-color: #ebc2c9; color: #c22133; }
.profile-btn-text { border: 0; background: transparent; color: #7e7073; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }

.profile-card,
.regis-card,
.dp-card,
.profile-empty {
  background: #ffffff;
  border: 1px solid #ece2e0;
  border-radius: 12px;
  padding: 20px 22px;
}

.regis-list,
.dp-list {
  display: grid;
  gap: 12px;
}

.regis-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.regis-card-eyebrow { margin: 0; color: #c22133; font-size: 12px; font-weight: 800; }
.regis-card h3 { margin: 2px 0; font-size: 17px; font-weight: 800; }
.regis-card-meta { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; color: #7e7073; }
.regis-card-side { display: grid; justify-items: end; gap: 6px; }
.regis-badges { display: flex; flex-wrap: wrap; gap: 6px; }
.regis-numbers { display: flex; gap: 14px; font-size: 12px; color: #5b4c4f; }

.profile-pill {
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}
.profile-pill.is-green { background: #e8f8ee; color: #16794a; }
.profile-pill.is-amber { background: #fff4dd; color: #a16207; }
.profile-pill.is-red { background: #fce9ed; color: #a4192a; }
.profile-pill.is-muted { background: #f3eff0; color: #675a5c; }

.dp-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
.dp-card-head h3 { margin: 0; font-size: 17px; font-weight: 800; }
.dp-card-head p { margin: 2px 0 0; font-size: 12px; color: #7e7073; }
.dp-meta { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 18px; }
.dp-meta dt { font-size: 11px; color: #8c7d80; }
.dp-meta dd { margin: 2px 0 0; font-size: 13px; font-weight: 600; }
.span-2 { grid-column: span 2; }

.dp-form { display: grid; gap: 18px; }
.dp-form-head { display: flex; align-items: center; justify-content: space-between; }
.dp-form-head h3 { margin: 0; font-size: 17px; font-weight: 800; }
.dp-group { display: grid; gap: 10px; padding-top: 14px; border-top: 1px solid #f0e8e6; }
.dp-group h4 { margin: 0; font-size: 13px; font-weight: 800; color: #c22133; }
.dp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 14px; }
.dp-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.dp-form label,
.settings-card label { display: grid; gap: 5px; font-size: 12px; font-weight: 700; color: #3d2e31; }
.dp-form input,
.dp-form select,
.settings-card input {
  width: 100%;
  min-height: 40px;
  padding: 8px 11px;
  border: 1px solid #e4dad8;
  border-radius: 8px;
  background: #ffffff;
  color: #271b1d;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
}
.dp-form input[readonly],
.dp-form input:disabled,
.settings-card input[readonly] { background: #f8f4f3; color: #5b4c4f; cursor: not-allowed; }
.dp-form-actions { display: flex; justify-content: flex-end; gap: 10px; padding-top: 8px; }

.settings-card { display: grid; gap: 14px; max-width: 520px; }

.profile-empty { text-align: center; padding: 38px 24px; display: grid; justify-items: center; gap: 8px; }
.profile-empty h3 { margin: 0; font-size: 17px; font-weight: 800; }
.profile-empty p { margin: 0 0 8px; font-size: 13px; color: #7e7073; }
.profile-empty-actions { display: flex; flex-wrap: wrap; gap: 10px; }

.regis-card.is-clickable {
  cursor: pointer;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;
}
.regis-card.is-clickable:hover {
  border-color: #ebc2c9;
  box-shadow: 0 8px 20px rgba(35, 15, 21, 0.06);
  transform: translateY(-1px);
}
.regis-card-actions { display: flex; align-items: center; gap: 10px; margin-top: 2px; }
.regis-detail-hint { font-size: 12px; font-weight: 700; color: #c22133; }
.detail-modal-card { width: min(100%, 460px); }
.detail-bib-box {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 12px;
  border-radius: 8px;
  background: #faf5f4;
  border: 1px solid #ece2e0;
}
.detail-bib-box span { font-size: 11px; font-weight: 700; color: #7e7073; }
.detail-bib-box strong { font-size: 26px; font-weight: 850; letter-spacing: 0.08em; color: #c22133; }
.detail-rows { margin: 0; display: grid; }
.detail-rows > div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0;
  border-bottom: 1px solid #f0e8e6;
  font-size: 13px;
}
.detail-rows > div:last-child { border-bottom: 0; }
.detail-rows dt { color: #7e7073; }
.detail-rows dd { margin: 0; font-weight: 700; color: #271b1d; text-align: right; }

.regis-pay-btn { min-height: 32px; padding: 5px 12px; font-size: 12px; }
.pay-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(35, 15, 21, 0.56);
}
.pay-modal-card {
  width: min(100%, 420px);
  display: grid;
  gap: 14px;
  padding: 20px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid #ece2e0;
  box-shadow: 0 20px 50px rgba(35, 15, 21, 0.25);
}
.pay-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.pay-modal-head h3 { margin: 2px 0 0; font-size: 16px; font-weight: 800; }
.pay-modal-qr {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 14px;
  border: 1px solid #ece2e0;
  border-radius: 8px;
  background: #fbf8f7;
  font-size: 13px;
}
.pay-modal-qr img { width: 180px; height: 180px; border-radius: 6px; border: 1px solid #ece2e0; background: #fff; }
.pay-qr-save-btn { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 4px 12px; font-size: 12px; margin-top: 2px; }
.pay-qr-empty { padding: 18px 0; color: #7e7073; font-size: 12.5px; text-align: center; }
.pay-slip-picker {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px dashed #d8ccca;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  color: #5b4c4f;
  cursor: pointer;
}
.pay-modal-actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 700px) {
  .dp-grid,
  .dp-grid-3,
  .dp-meta { grid-template-columns: 1fr; }
  .span-2 { grid-column: auto; }
  .regis-card-side { justify-items: start; }
}
.profile-pill.is-cancelled {
  background: #fee4e2;
  color: #b42318;
  border: 1px solid #fecdca;
}

.profile-pill.is-cancelled {
  background: #fee4e2;
  color: #b42318;
  border: 1px solid #fecdca;
}

.danger-zone-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 20px;
  margin-top: 16px;
  border: 1px solid #f3c4c0;
  background: #fff9f9;
}

.danger-zone-card h3 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 800;
  color: #b42318;
}

.danger-zone-card p {
  margin: 0;
  max-width: 560px;
  font-size: 12.5px;
  line-height: 1.55;
  color: #6b5b5e;
}

.danger-outline-btn,
.danger-solid-btn {
  min-height: 38px;
  padding: 7px 16px;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.danger-outline-btn {
  border: 1px solid #e6958e;
  background: #ffffff;
  color: #b42318;
}

.danger-outline-btn:hover {
  background: #fef3f2;
  border-color: #d92d20;
}

.danger-solid-btn {
  border: 1px solid #b42318;
  background: #b42318;
  color: #ffffff;
}

.danger-solid-btn:hover:not(:disabled) {
  background: #912018;
}

.danger-solid-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.delete-account-modal {
  max-width: 440px;
}

.delete-account-desc {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.55;
  color: #4f4144;
}

.delete-account-desc code {
  padding: 1px 6px;
  border-radius: 4px;
  background: #fee4e2;
  color: #b42318;
  font-weight: 700;
}

.delete-account-form {
  display: grid;
  gap: 12px;
}

.delete-account-form label {
  display: grid;
  gap: 5px;
  font-size: 12.5px;
  font-weight: 700;
  color: #3d2e31;
}

.delete-account-form input {
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid #e4dad8;
  border-radius: 6px;
  font: inherit;
  font-size: 14px;
}

.delete-account-form input:focus {
  border-color: #b42318;
  outline: none;
  box-shadow: 0 0 0 3px #fee4e2;
}

.regis-cancel-btn {
  color: #b42318;
  border-color: #f3c4c0;
}

.regis-cancel-btn:hover {
  background: #fef3f2;
  border-color: #e6958e;
}
</style>
