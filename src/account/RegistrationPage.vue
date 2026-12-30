<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api, baseUrl, currentMember, loginLink } from './authClient.js'
import { apiCredentials, apiUrl } from '../config/api.js'
import { useBrand } from '../composables/useBrand.js'

const { brand } = useBrand()
import { optimizeImageFile } from '../utils/imageOptimize.js'
import { savePromptPayQrImage } from '../utils/savePromptPayQr.js'
import { calculateAge, matchAgeGroup } from './ageGroup.js'
import DataPackForm from './DataPackForm.vue'
import ResultModal from '../components/ResultModal.vue'
import LeaveConfirmModal from '../components/LeaveConfirmModal.vue'
import EventMapCard from '../components/EventMapCard.vue'
import ShareEventButtons from '../components/ShareEventButtons.vue'
import AppIcon from '../components/AppIcon.vue'

const eventId = new URLSearchParams(location.search).get('event') ?? ''
const next = baseUrl + 'register/?event=' + encodeURIComponent(eventId)
const fallbackCover = baseUrl + 'mock/images/banner-track.jpg'

const steps = [
  { id: 1, num: '01', label: 'รายละเอียดงาน' },
  { id: 2, num: '02', label: 'เลือกระยะวิ่ง' },
  { id: 3, num: '03', label: 'เลือกผู้สมัคร' },
  { id: 4, num: '04', label: 'เสื้อและของที่ระลึก' },
  { id: 5, num: '05', label: 'ตรวจทาน' },
  { id: 6, num: '06', label: 'ชำระเงิน' },
]

const content = ref(null)
const member = ref(null)
const message = ref('')
const submitNotice = ref('')
const submitError = ref('')
const submitting = ref(false)
const submitSuccess = ref(false)
const loading = ref(true)
const resultModal = ref({ open: false, tone: 'success', title: '', message: '', bibNumber: '', actionText: '', actionHref: '' })
const currentStep = ref(1)
const visitedSteps = ref(new Set([1]))

const selectedDistanceId = ref('')
const selectedProfileId = ref('')
const selectedSizes = ref({})
const acceptedTerms = ref(false)
const slipFile = ref(null)
const slipError = ref('')
const showNewProfileForm = ref(false)
const profileNotice = ref('')
const fullDataPacks = ref([])
const loadingDataPacks = ref(false)
const editPackFormRef = ref(null)
const qrData = ref(null)
const qrLoading = ref(false)
const qrError = ref('')
const savingQr = ref(false)

const draftStorageKey = eventId ? `ath_msu_reg_draft_${eventId}` : ''
const leaveModalOpen = ref(false)
const pendingLeaveHref = ref('')

const hasRegistrationInput = computed(() => {
  if (submitSuccess.value) return false
  return Boolean(
    selectedDistanceId.value ||
    selectedProfileId.value ||
    Object.values(selectedSizes.value || {}).some(Boolean) ||
    acceptedTerms.value ||
    slipFile.value ||
    editPackFormRef.value?.isDirty ||
    currentStep.value >= 2,
  )
})

function saveRegistrationDraft() {
  if (!draftStorageKey) return
  try {
    localStorage.setItem(
      draftStorageKey,
      JSON.stringify({
        selectedDistanceId: selectedDistanceId.value,
        selectedProfileId: selectedProfileId.value,
        selectedSizes: selectedSizes.value,
        acceptedTerms: acceptedTerms.value,
        currentStep: currentStep.value,
        visitedSteps: [...visitedSteps.value],
        savedAt: Date.now(),
      }),
    )
  } catch {
    // Ignore storage quota errors
  }
}

function clearRegistrationDraft() {
  if (!draftStorageKey) return
  try {
    localStorage.removeItem(draftStorageKey)
  } catch {
    // Ignore storage errors
  }
}

function restoreRegistrationDraft() {
  if (!draftStorageKey || !content.value || !member.value || !isRegistrationOpen.value) return
  try {
    const raw = localStorage.getItem(draftStorageKey)
    if (!raw) return
    const draft = JSON.parse(raw)
    if (!draft || typeof draft !== 'object') return

    const validDist = content.value.distances?.find(
      (d) => String(d.id) === String(draft.selectedDistanceId) && d.available,
    )
    if (validDist) {
      selectedDistanceId.value = validDist.id
      const restoredSizes = {}
      for (const acc of validDist.accessories || []) {
        const chosen = draft.selectedSizes?.[acc.id]
        restoredSizes[acc.id] = chosen && acc.sizes.includes(chosen) ? chosen : ''
      }
      selectedSizes.value = restoredSizes
    }

    const validProfile = content.value.profiles?.find(
      (p) => String(p.id) === String(draft.selectedProfileId),
    )
    if (validProfile) selectedProfileId.value = validProfile.id

    if (typeof draft.acceptedTerms === 'boolean') acceptedTerms.value = draft.acceptedTerms
    if (Array.isArray(draft.visitedSteps) && draft.visitedSteps.length) {
      visitedSteps.value = new Set(draft.visitedSteps.filter((n) => n >= 1 && n <= 6))
    }
    const maxStep = validDist ? (validProfile ? 5 : 3) : 2
    if (Number.isInteger(draft.currentStep) && draft.currentStep >= 2) {
      currentStep.value = Math.min(draft.currentStep, maxStep)
      visitedSteps.value.add(currentStep.value)
    }
    profileNotice.value = 'โหลดข้อมูลฉบับร่างที่บันทึกไว้เรียบร้อยแล้ว'
  } catch {
    clearRegistrationDraft()
  }
}

function onBeforeUnload(event) {
  if (!hasRegistrationInput.value) return
  event.preventDefault()
  event.returnValue = ''
}

function onDocumentLinkClick(event) {
  if (!hasRegistrationInput.value || leaveModalOpen.value) return
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const anchor = event.target?.closest?.('a[href]')
  if (!anchor) return
  if (anchor.target === '_blank' || anchor.hasAttribute('download')) return
  const rawHref = anchor.getAttribute('href') || ''
  if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return
  event.preventDefault()
  pendingLeaveHref.value = anchor.href
  leaveModalOpen.value = true
}

function stayOnPage() {
  leaveModalOpen.value = false
  pendingLeaveHref.value = ''
}

function discardAndLeave() {
  clearRegistrationDraft()
  const target = pendingLeaveHref.value
  leaveModalOpen.value = false
  pendingLeaveHref.value = ''
  window.removeEventListener('beforeunload', onBeforeUnload)
  if (target) location.href = target
}

function saveDraftAndLeave() {
  saveRegistrationDraft()
  const target = pendingLeaveHref.value
  leaveModalOpen.value = false
  pendingLeaveHref.value = ''
  window.removeEventListener('beforeunload', onBeforeUnload)
  if (target) location.href = target
}

async function downloadQr() {
  if (!qrData.value?.svg || savingQr.value) return
  savingQr.value = true
  try {
    await savePromptPayQrImage({
      svg: qrData.value.svg,
      recipientName: qrData.value.recipientName || '',
      amountText: totalAmountText.value,
      eventTitle: content.value?.event?.title || '',
    })
  } finally {
    savingQr.value = false
  }
}

const qrImageSrc = computed(() =>
  qrData.value?.svg
    ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrData.value.svg)
    : '',
)

async function loadPaymentQr() {
  qrData.value = null
  qrError.value = ''
  const dist = selectedDistance.value
  if (!dist || Number(dist.price) <= 0 || !eventId) return
  qrLoading.value = true
  try {
    qrData.value = await api(
      `/api/v1/events/${encodeURIComponent(eventId)}/payment-qr?distanceId=${encodeURIComponent(dist.id)}`,
    )
  } catch (err) {
    qrError.value = err.message
  } finally {
    qrLoading.value = false
  }
}

watch([selectedDistanceId, currentStep], ([distId, step]) => {
  if (step === 6 && distId) loadPaymentQr()
})

const selectedDistance = computed(() =>
  content.value?.distances?.find((d) => String(d.id) === String(selectedDistanceId.value)) ?? null,
)
const selectedProfile = computed(() =>
  content.value?.profiles?.find((p) => String(p.id) === String(selectedProfileId.value)) ?? null,
)
const selectedFullDataPack = computed(() =>
  fullDataPacks.value.find((p) => String(p.id) === String(selectedProfileId.value)) ?? null,
)

const selectedDistanceHasAgeGroups = computed(() =>
  Boolean(selectedDistance.value?.ageGroups?.length),
)

const selectedProfileAgeGroup = computed(() => {
  if (!selectedDistanceHasAgeGroups.value || !selectedProfile.value) return null
  const age = calcAge(selectedProfile.value.birthday)
  return matchAgeGroup(selectedDistance.value.ageGroups, selectedProfile.value.genderId, age)
})

const selectedProfileMatchesAgeGroup = computed(() =>
  !selectedDistanceHasAgeGroups.value || Boolean(selectedProfileAgeGroup.value),
)

function isProfileDuplicateInDistance(profile) {
  if (!profile || !selectedDistanceId.value) return false
  return Array.isArray(profile.registeredDistanceIds) && profile.registeredDistanceIds.includes(String(selectedDistanceId.value))
}

const selectedProfileIsDuplicate = computed(() => isProfileDuplicateInDistance(selectedProfile.value))

const isFreeEvent = computed(() => selectedDistance.value && Number(selectedDistance.value.price) === 0)

const nowMs = ref(Date.now())
let countdownTimer = null
let autoRefreshedOpen = false

function parseThaiIsoMs(value) {
  if (!value || typeof value !== 'string') return NaN
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2}))?$/.exec(value.trim())
  if (m) return Date.parse(`${m[1]}:${m[2] || '00'}+07:00`)
  return Date.parse(value)
}

const registrationState = computed(() => {
  const ev = content.value?.event
  if (!ev) return 'CLOSED'
  if (ev.registrationState) return ev.registrationState
  return ev.registrationOpen ? 'OPEN' : 'CLOSED'
})

const openTargetMs = computed(() => parseThaiIsoMs(content.value?.event?.registrationStartsAt))

const remainingToOpenMs = computed(() => {
  if (!Number.isFinite(openTargetMs.value)) return 0
  return Math.max(0, openTargetMs.value - nowMs.value)
})

const countdownButtonText = computed(() => {
  const totalSec = Math.ceil(remainingToOpenMs.value / 1000)
  if (totalSec <= 0) return 'กำลังเปิดรับสมัคร…'
  const days = Math.floor(totalSec / 86400)
  const hours = Math.floor((totalSec % 86400) / 3600)
  const mins = Math.floor((totalSec % 3600) / 60)
  const secs = totalSec % 60
  const pad = (n) => String(n).padStart(2, '0')
  if (days > 0) return `เปิดรับใน ${days} วัน ${pad(hours)}:${pad(mins)}:${pad(secs)}`
  if (hours > 0) return `เปิดรับใน ${hours} ชม. ${pad(mins)} นาที ${pad(secs)} วิ`
  if (mins > 0) return `เปิดรับใน ${mins} นาที ${pad(secs)} วินาที`
  return `เปิดรับใน ${secs} วินาที`
})

const isRegistrationOpen = computed(() =>
  Boolean(content.value?.event?.registrationOpen) && registrationState.value === 'OPEN',
)

const registrationClosedText = computed(() => {
  const ev = content.value?.event
  if (!ev) return 'ปิดรับสมัครแล้ว'
  if (ev.status === 'COMPLETED') return 'กิจกรรมนี้จบการแข่งขันแล้ว'
  if (registrationState.value === 'UPCOMING') {
    return `ยังไม่ถึงเวลาเปิดรับสมัคร (เปิดวันที่ ${formatThaiDateTime(ev.registrationStartsAt)})`
  }
  return ev.registrationEndsAt
    ? `ปิดรับสมัครแล้ว (สิ้นสุดเมื่อ ${formatThaiDateTime(ev.registrationEndsAt)})`
    : 'ปิดรับสมัครแล้ว'
})

const stepCompletion = computed(() => {
  const detailsDone = Boolean(content.value?.event)
  const distanceDone = Boolean(selectedDistance.value && selectedDistance.value.available)
  const profileDone = Boolean(selectedProfile.value && selectedProfileMatchesAgeGroup.value && !selectedProfileIsDuplicate.value)
  const accessories = selectedDistance.value?.accessories ?? []
  const needsSizeSelection = accessories.some((acc) => acc.sizes?.length)
  const kitDone = distanceDone && (
    needsSizeSelection
      ? accessories.every((acc) => !acc.sizes?.length || Boolean(selectedSizes.value[acc.id]))
      : visitedSteps.value.has(4)
  )
  const reviewDone = Boolean(acceptedTerms.value && distanceDone && profileDone && kitDone)
  const paymentDone = isFreeEvent.value ? visitedSteps.value.has(6) : Boolean(slipFile.value)
  return {
    1: detailsDone,
    2: distanceDone,
    3: profileDone,
    4: kitDone,
    5: reviewDone,
    6: paymentDone,
  }
})

const missingSteps = computed(() =>
  steps.filter((s) => !stepCompletion.value[s.id]),
)

const canSubmit = computed(() => isRegistrationOpen.value && missingSteps.value.length === 0)
const canPayLater = computed(() =>
  isRegistrationOpen.value &&
  !isFreeEvent.value &&
  stepCompletion.value[1] &&
  stepCompletion.value[2] &&
  stepCompletion.value[3] &&
  stepCompletion.value[4] &&
  stepCompletion.value[5],
)

const kitSummaryText = computed(() => {
  const accessories = selectedDistance.value?.accessories ?? []
  if (!accessories.length) return 'ไม่มีรายการเลือกไซส์'
  return accessories
    .map((acc) => `${acc.name} ${acc.sizes?.length ? (selectedSizes.value[acc.id] || 'ยังไม่เลือก') : ''}`.trim())
    .join(' · ')
})

const totalAmountText = computed(() => {
  if (!selectedDistance.value) return '—'
  const price = Number(selectedDistance.value.price || 0)
  return price.toLocaleString('th-TH')
})

function formatThaiDate(value) {
  if (!value) return 'ยังไม่กำหนด'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatThaiDateTime(value) {
  if (!value) return 'ยังไม่กำหนด'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const time = value.slice(11, 16)
  if (!time || time === '00:00') return formatThaiDate(value)
  return `${formatThaiDate(value)} · ${time} น.`
}

function calcAge(birthday) {
  return calculateAge(
    birthday,
    content.value?.event?.startsAt || '',
    content.value?.event?.ageCalcRule || 'YEAR_DIFF',
  )
}

function profileAgeGroup(profile) {
  if (!selectedDistanceHasAgeGroups.value || !profile) return null
  return matchAgeGroup(selectedDistance.value.ageGroups, profile.genderId, calcAge(profile.birthday))
}

function selectDistance(distance) {
  if (!distance.available) return
  selectedDistanceId.value = distance.id
  const nextSizes = {}
  for (const acc of distance.accessories || []) {
    nextSizes[acc.id] = selectedSizes.value[acc.id] && acc.sizes.includes(selectedSizes.value[acc.id])
      ? selectedSizes.value[acc.id]
      : ''
  }
  selectedSizes.value = nextSizes
}

async function goStep(stepId) {
  if (stepId >= 2 && !isRegistrationOpen.value) return
  if (stepId >= 3 && !member.value) {
    location.href = loginLink(next)
    return
  }
  if (currentStep.value === 3 && stepId > 3 && editPackFormRef.value?.isDirty) {
    const ok = await editPackFormRef.value.save()
    if (!ok) return
  }
  if (stepId >= 3 && !fullDataPacks.value.length) loadFullDataPacks()
  currentStep.value = stepId
  const nextVisited = new Set(visitedSteps.value)
  nextVisited.add(stepId)
  visitedSteps.value = nextVisited
  submitNotice.value = ''
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function startRegistration() {
  if (!isRegistrationOpen.value) return
  if (!member.value) {
    location.href = loginLink(next)
    return
  }
  goStep(2)
}

async function onSlipChange(event) {
  const [file] = event.target.files || []
  event.target.value = ''
  slipError.value = ''
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    slipError.value = 'รองรับไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 8 MB'
    return
  }
  slipFile.value = await optimizeImageFile(file, {
    maxWidth: 1400,
    maxHeight: 1400,
    quality: 0.85,
    preserveAlpha: false,
    preferType: 'image/jpeg',
    skipIfUnderBytes: 250 * 1024,
  })
}

async function loadFullDataPacks() {
  if (!member.value || loadingDataPacks.value) return
  loadingDataPacks.value = true
  try {
    const res = await api('/api/me/datapacks')
    fullDataPacks.value = Array.isArray(res.items) ? res.items : []
  } catch {
    fullDataPacks.value = []
  } finally {
    loadingDataPacks.value = false
  }
}

function syncProfilesFromItems(items) {
  const prevById = new Map((content.value?.profiles || []).map((p) => [String(p.id), p.registeredDistanceIds || []]))
  fullDataPacks.value = items
  content.value.profiles = items.map((p) => {
    const digits = String(p.tel || '').replace(/\D/g, '')
    const telMasked = digits.length >= 4 ? `••• ••• ${digits.slice(-4)}` : ''
    return {
      id: String(p.id),
      name: `${p.firstname} ${p.lastname}`.trim(),
      birthday: p.birthday,
      telMasked,
      genderId: p.genderId == null ? null : String(p.genderId),
      genderName: p.genderName || '',
      registeredDistanceIds: prevById.get(String(p.id)) || [],
    }
  })
}

function onDataPackSaved(result) {
  const items = Array.isArray(result.items) ? result.items : []
  syncProfilesFromItems(items)
  if (result.updatedId) {
    selectedProfileId.value = String(result.updatedId)
    profileNotice.value = 'อัปเดตข้อมูลผู้สมัครเรียบร้อยแล้ว'
    return
  }
  const createdId = result.id != null ? String(result.id) : content.value.profiles[0]?.id
  if (createdId) selectedProfileId.value = createdId
  showNewProfileForm.value = false
  profileNotice.value = 'บันทึกข้อมูลผู้สมัครใหม่และเลือกใช้งานเรียบร้อยแล้ว'
}

async function proceedFromStep3() {
  if (editPackFormRef.value?.isDirty) {
    const ok = await editPackFormRef.value.save()
    if (!ok) return
  }
  if (!stepCompletion.value[3]) return
  goStep(4)
}

async function handleSubmit(payLater = false) {
  if (submitting.value || submitSuccess.value) return
  if (payLater ? !canPayLater.value : !canSubmit.value) {
    const firstMissing = missingSteps.value[0]
    if (firstMissing) goStep(firstMissing.id)
    return
  }
  submitting.value = true
  submitError.value = ''
  submitNotice.value = ''
  try {
    const form = new FormData()
    form.append('distanceId', String(selectedDistanceId.value))
    form.append('profileId', String(selectedProfileId.value))
    form.append('acceptedTerms', acceptedTerms.value ? 'true' : 'false')
    form.append('selectedSizes', JSON.stringify(selectedSizes.value))
    if (payLater) form.append('payLater', 'true')
    else if (slipFile.value) form.append('slip', slipFile.value)

    const response = await fetch(
      apiUrl(`/api/v1/events/${encodeURIComponent(eventId)}/register`),
      {
        method: 'POST',
        credentials: apiCredentials,
        body: form,
      },
    )
    const result = await response.json().catch(() => ({}))
    if (!response.ok) {
      const msg = result.message || 'ส่งใบสมัครไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
      submitError.value = msg
      const errorTitles = {
        DUPLICATE_REGISTRATION: 'ลงสมัครซ้ำในระยะนี้',
        REGISTRATION_NOT_OPEN: 'ยังไม่เปิดรับสมัคร',
        REGISTRATION_CLOSED: 'ปิดรับสมัครแล้ว',
        DUPLICATE_SLIP: 'สลิปซ้ำ',
      }
      resultModal.value = {
        open: true,
        tone: 'error',
        title: errorTitles[result.code] || (response.status === 409 ? 'ไม่สามารถสมัครได้' : 'ไม่ผ่านการตรวจสอบ'),
        message: msg,
        bibNumber: '',
        actionText: '',
        actionHref: '',
      }
      return
    }
    submitSuccess.value = true
    clearRegistrationDraft()
    submitNotice.value = result.message || 'ส่งใบสมัครเรียบร้อยแล้ว'
    const isConfirmed = result.registrationStatus === 'CONFIRMED'
    resultModal.value = {
      open: true,
      tone: isConfirmed ? 'success' : 'warning',
      title: isConfirmed ? 'สมัครสำเร็จ' : (payLater ? 'บันทึกใบสมัครแล้ว' : 'รอตรวจสอบสลิป'),
      message: submitNotice.value,
      bibNumber: result.bibNumber || '',
      actionText: 'ดูประวัติการสมัคร',
      actionHref: baseUrl + 'account/',
    }
  } catch {
    submitError.value = 'เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง'
    resultModal.value = {
      open: true,
      tone: 'error',
      title: 'เกิดข้อผิดพลาด',
      message: submitError.value,
      bibNumber: '',
      actionText: '',
      actionHref: '',
    }
  } finally {
    submitting.value = false
  }
}

function plainText(node) {
  if (!node || typeof node !== 'object') return ''
  if (typeof node.text === 'string') return node.text
  if (Array.isArray(node.content)) return node.content.map(plainText).join('')
  return ''
}

function onCoverError(e) {
  if (e.target.src !== location.origin + fallbackCover) {
    e.target.src = fallbackCover
  }
}

onMounted(async () => {
  countdownTimer = window.setInterval(async () => {
    nowMs.value = Date.now()
    if (
      !autoRefreshedOpen &&
      registrationState.value === 'UPCOMING' &&
      Number.isFinite(openTargetMs.value) &&
      nowMs.value >= openTargetMs.value &&
      /^[a-f0-9-]{36}$/i.test(eventId)
    ) {
      autoRefreshedOpen = true
      try {
        content.value = await api('/api/v1/events/' + encodeURIComponent(eventId) + '/registration')
    if (member.value) loadFullDataPacks()
      } catch {
        autoRefreshedOpen = false
      }
    }
  }, 1000)

  try {
    member.value = await currentMember().catch(() => null)
    if (!/^[a-f0-9-]{36}$/i.test(eventId)) {
      message.value = 'เลือกกิจกรรมจากหน้ากิจกรรมก่อนเริ่มสมัคร'
      return
    }
    content.value = await api('/api/v1/events/' + encodeURIComponent(eventId) + '/registration')
    if (member.value) {
      loadFullDataPacks()
      restoreRegistrationDraft()
    }
  } catch (error) {
    message.value = error.message
  } finally {
    loading.value = false
  }
  window.addEventListener('beforeunload', onBeforeUnload)
  document.addEventListener('click', onDocumentLinkClick, true)
})

onBeforeUnmount(() => {
  if (countdownTimer) {
    window.clearInterval(countdownTimer)
    countdownTimer = null
  }
  window.removeEventListener('beforeunload', onBeforeUnload)
  document.removeEventListener('click', onDocumentLinkClick, true)
})
</script>

<template>
  <div class="reg-page">
    <header class="reg-topbar">
      <div class="reg-wrap reg-topbar-inner">
        <a :href="baseUrl" class="reg-brand">
          <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="reg-brand-mark" style="background: #fff; object-fit: contain; padding: 2px; border: 1px solid rgba(255,255,255,0.25);" />
          <span v-else class="reg-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <path d="M5 17 11 7M10 17 16 7M15 17 19 10" />
            </svg>
          </span>
          <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
        </a>
        <div class="reg-topbar-nav">
          <a :href="baseUrl + 'events/'">กิจกรรม</a>
          <span>/</span>
          <strong>สมัครงานวิ่ง</strong>
        </div>
      </div>
    </header>

    <section class="reg-hero" :style="{ backgroundImage: content?.event?.coverImage ? `linear-gradient(90deg, rgba(35,15,21,0.95) 0%, rgba(43,16,23,0.82) 55%, rgba(43,16,23,0.5) 100%), url('${apiUrl(content.event.coverImage)}')` : `linear-gradient(90deg, rgba(35,15,21,0.95) 0%, rgba(43,16,23,0.82) 55%, rgba(43,16,23,0.5) 100%), url('${fallbackCover}')` }">
      <div class="reg-wrap reg-hero-inner">
        <p class="reg-eyebrow">— ROAD RUN / MSU ATHLETICS</p>
        <h1>{{ content?.event?.title || 'สมัครกิจกรรมวิ่ง' }}</h1>
        <p v-if="content?.event" class="reg-hero-meta">
          <span>{{ formatThaiDate(content.event.startsAt) }}</span>
          <span v-if="content.event.location">· {{ content.event.location }}</span>
          <span v-if="content.distances?.length">· {{ content.distances.map((d) => d.name).join(' / ') }}</span>
          <span v-if="content.event.organizerName">· จัดโดย {{ content.event.organizerName }}</span>
        </p>
      </div>
    </section>

    <!-- Clickable 6-step progress bar (free jump, all required before submit) -->
    <nav v-if="content" class="reg-stepper-bar" aria-label="ขั้นตอนการสมัคร">
      <div class="reg-wrap reg-stepper-grid">
        <button
          v-for="step in steps"
          :key="step.id"
          type="button"
          class="reg-step"
          :class="{
            'is-active': currentStep === step.id,
            'is-done': stepCompletion[step.id],
          }"
          :aria-label="`${step.num} ${step.label}`"
          :title="step.id >= 2 && !isRegistrationOpen ? registrationClosedText : step.label"
          :disabled="step.id >= 2 && !isRegistrationOpen"
          :aria-current="currentStep === step.id ? 'step' : undefined"
          @click="goStep(step.id)"
        >
          <span class="reg-step-line" aria-hidden="true"></span>
          <span class="reg-step-body">
            <span class="reg-step-num"><AppIcon v-if="stepCompletion[step.id] && currentStep !== step.id" name="check" :size="14" :stroke-width="2.6" /><template v-else>{{ step.num }}</template></span>
            <span class="reg-step-label">{{ step.label }}</span>
          </span>
        </button>
      </div>
    </nav>

    <main class="reg-wrap reg-main">
      <p v-if="loading" class="reg-loading" role="status">กำลังตรวจสอบบัญชีและกิจกรรม…</p>
      <div v-else-if="message" class="reg-card reg-error-card" role="alert">
        <p>{{ message }}</p>
        <a :href="baseUrl + 'events/'" class="reg-btn-outline"><AppIcon name="arrow-left" :size="15" /> กลับไปหน้ารายการกิจกรรม</a>
      </div>

      <template v-else-if="content">
        <div class="reg-layout" :class="{ 'is-step-one': currentStep === 1 }">
          <!-- Left: Active Step Content -->
          <section class="reg-card reg-content-card">
            <!-- Step 01: Event Details -->
            <template v-if="currentStep === 1">
              <p class="reg-step-eyebrow">01 / EVENT DETAILS</p>
              <h2>เกี่ยวกับงานวิ่ง</h2>
              <p class="reg-step-subtitle">ตรวจสอบข้อมูลและรายละเอียดก่อนเริ่มสมัคร</p>

              <div v-if="content.event.description?.content?.length" class="reg-richtext">
                <template v-for="(block, idx) in content.event.description.content" :key="idx">
                  <h3 v-if="block?.type === 'heading'">{{ plainText(block) }}</h3>
                  <p v-else-if="block?.type === 'paragraph' && plainText(block).trim()">{{ plainText(block) }}</p>
                  <ul v-else-if="block?.type === 'bulletList'">
                    <li v-for="(li, liIdx) in (block.content || [])" :key="liIdx">{{ plainText(li) }}</li>
                  </ul>
                  <ol v-else-if="block?.type === 'orderedList'">
                    <li v-for="(li, liIdx) in (block.content || [])" :key="liIdx">{{ plainText(li) }}</li>
                  </ol>
                  <img
                    v-else-if="block?.type === 'image' && block.attrs?.src"
                    :src="apiUrl(block.attrs.src)"
                    :alt="block.attrs.alt || ''"
                    :style="block.attrs?.width ? { width: Math.min(100, Math.max(25, Number(block.attrs.width))) + '%' } : null"
                    @error="onCoverError"
                  />
                </template>
              </div>
              <p v-else class="reg-muted">ไม่มีรายละเอียดเพิ่มเติม</p>

              <div class="reg-detail-grid">
                <div>
                  <span class="reg-detail-label">วันจัดงาน</span>
                  <strong>{{ formatThaiDateTime(content.event.startsAt) }}</strong>
                </div>
                <div>
                  <span class="reg-detail-label">จุดปล่อยตัว / สถานที่</span>
                  <strong>{{ content.event.location }}</strong>
                </div>
              </div>

              <EventMapCard
                v-if="content.event.lat != null && content.event.long != null && content.event.lat !== '' && content.event.long !== ''"
                :lat="content.event.lat"
                :long="content.event.long"
                :location-name="content.event.location"
              />

              <ShareEventButtons
                :url="`${baseUrl}register/?event=${encodeURIComponent(eventId)}`"
                :title="content.event.title"
              />

              <div v-if="!isRegistrationOpen" class="reg-info-box" :class="registrationState === 'UPCOMING' ? 'is-upcoming' : 'is-closed'" role="status">
                {{ registrationClosedText }}
              </div>

              <div class="reg-card-footer">
                <span class="reg-muted">{{ isRegistrationOpen ? 'สมัครออนไลน์ / 6 ขั้นตอน' : (registrationState === 'UPCOMING' ? 'เปิดรับสมัคร ' + formatThaiDateTime(content.event.registrationStartsAt) : 'ไม่อยู่ในช่วงเวลาเปิดรับสมัคร') }}</span>
                <button v-if="isRegistrationOpen" type="button" class="reg-btn-primary" @click="startRegistration">
                  {{ member ? 'เริ่มสมัคร' : 'เข้าสู่ระบบเพื่อสมัคร' }} <AppIcon name="arrow-right" :size="15" />
                </button>
                <button v-else-if="registrationState === 'UPCOMING'" type="button" class="reg-btn-primary reg-btn-countdown" disabled>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                  <span>{{ countdownButtonText }}</span>
                </button>
                <button v-else type="button" class="reg-btn-primary" disabled>
                  ปิดรับสมัครแล้ว
                </button>
              </div>
            </template>

            <!-- Step 02: Race Category -->
            <template v-else-if="currentStep === 2">
              <p class="reg-step-eyebrow">02 / RACE CATEGORY</p>
              <h2>เลือกระยะวิ่ง</h2>
              <p class="reg-step-subtitle">เลือก 1 ระยะ และตรวจสอบค่าสมัครก่อนดำเนินการต่อ</p>

              <div v-if="content.distances.length" class="reg-distance-grid">
                <button
                  v-for="dist in content.distances"
                  :key="dist.id"
                  type="button"
                  class="reg-choice-card"
                  :class="{ 'is-selected': String(selectedDistanceId) === String(dist.id), 'is-disabled': !dist.available }"
                  :disabled="!dist.available"
                  @click="selectDistance(dist)"
                >
                  <div class="reg-choice-top">
                    <span class="reg-dist-name">{{ dist.name }}</span>
                    <span class="reg-radio" :class="{ 'is-checked': String(selectedDistanceId) === String(dist.id) }">
                      <AppIcon v-if="String(selectedDistanceId) === String(dist.id)" name="check" :size="15" :stroke-width="2.6" />
                    </span>
                  </div>
                  <div class="reg-dist-row">
                    <strong>{{ Number(dist.price).toLocaleString('th-TH') }} บาท</strong>
                    <span class="reg-pill" :class="dist.available ? 'is-green' : 'is-muted'">
                      {{ dist.available ? 'ยังมีที่ว่าง' : 'เต็มแล้ว' }}
                    </span>
                  </div>
                  <small v-if="dist.capacity != null">สมัครแล้ว {{ dist.registeredCount }} / {{ dist.capacity }} คน</small>
                  <small v-else>เปิดรับไม่จำกัดโควตา</small>
                </button>
              </div>
              <p v-else class="reg-muted">ยังไม่มีระยะที่เปิดรับสมัคร</p>

              <div class="reg-card-footer">
                <button type="button" class="reg-btn-back" @click="goStep(1)"><AppIcon name="arrow-left" :size="15" /> รายละเอียดงาน</button>
                <button type="button" class="reg-btn-primary" :disabled="!stepCompletion[2]" @click="goStep(3)">
                  {{ member ? 'ไปเลือกผู้สมัคร' : 'เข้าสู่ระบบเพื่อเลือกผู้สมัคร' }} <AppIcon name="arrow-right" :size="15" />
                </button>
              </div>
            </template>

            <!-- Step 03: Runner Profile -->
            <template v-else-if="currentStep === 3">
              <p class="reg-step-eyebrow">03 / RUNNER PROFILE</p>
              <h2>ใครจะลงวิ่ง?</h2>

              <p v-if="profileNotice" class="reg-alert-success" role="status">{{ profileNotice }}</p>

              <div v-if="content.profiles.length && !showNewProfileForm" class="reg-profile-list">
                <button
                  v-for="(profile, idx) in content.profiles"
                  :key="profile.id"
                  type="button"
                  class="reg-profile-item"
                  :class="{ 'is-selected': String(selectedProfileId) === String(profile.id) }"
                  @click="selectedProfileId = profile.id; profileNotice = ''"
                >
                  <span class="reg-profile-avatar" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4" /><path d="M5 20a7 7 0 0 1 14 0" /></svg>
                  </span>
                  <span class="reg-profile-copy">
                    <span class="reg-profile-title">
                      <strong>{{ profile.name }}</strong>
                      <span class="reg-pill is-muted">{{ idx === 0 ? 'โปรไฟล์ของฉัน' : 'โปรไฟล์ที่บันทึกไว้' }}</span>
                      <span v-if="isProfileDuplicateInDistance(profile)" class="reg-pill is-warn">ลงสมัครระยะนี้แล้ว</span>
                      <span v-else-if="selectedDistanceHasAgeGroups && profileAgeGroup(profile)" class="reg-pill is-green">{{ profileAgeGroup(profile).name }}</span>
                      <span v-else-if="selectedDistanceHasAgeGroups" class="reg-pill is-warn">ไม่เข้าเงื่อนไขรุ่นอายุ</span>
                    </span>
                    <small>
                      <span v-if="profile.genderName">{{ profile.genderName }}</span>
                      <span v-if="profile.genderName && calcAge(profile.birthday) !== null"> · </span>
                      <span v-if="calcAge(profile.birthday) !== null">อายุ {{ calcAge(profile.birthday) }} ปี</span>
                      <span v-if="(profile.genderName || calcAge(profile.birthday) !== null) && profile.telMasked"> · </span>
                      <span v-if="profile.telMasked">โทร. {{ profile.telMasked }}</span>
                    </small>
                  </span>
                  <span class="reg-radio" :class="{ 'is-checked': String(selectedProfileId) === String(profile.id) }">
                    <AppIcon v-if="String(selectedProfileId) === String(profile.id)" name="check" :size="15" :stroke-width="2.6" />
                  </span>
                </button>
              </div>

              <p v-if="!showNewProfileForm && content.profiles.length && selectedProfile && selectedProfileIsDuplicate" class="reg-alert-error" role="alert">
                ผู้สมัครที่เลือกลงสมัครในระยะ {{ selectedDistance?.name }} ไปแล้ว กรุณาเลือกโปรไฟล์อื่น หรือเปลี่ยนไปสมัครระยะวิ่งอื่นของกิจกรรมนี้
              </p>
              <p v-else-if="!showNewProfileForm && content.profiles.length && selectedProfile && selectedDistanceHasAgeGroups && !selectedProfileMatchesAgeGroup" class="reg-alert-error" role="alert">
                ผู้สมัครที่เลือกมีอายุ/เพศไม่ตรงกับรุ่นอายุที่เปิดรับสำหรับระยะ {{ selectedDistance?.name }} กรุณาเลือกโปรไฟล์อื่นหรือเปลี่ยนระยะวิ่ง
              </p>

              <DataPackForm
                v-if="!content.profiles.length || showNewProfileForm"
                :show-cancel="content.profiles.length > 0"
                :reference-date="content.event.startsAt"
                :age-calc-rule="content.event.ageCalcRule || 'YEAR_DIFF'"
                :age-groups="selectedDistance?.ageGroups || []"
                @saved="onDataPackSaved"
                @cancel="showNewProfileForm = false"
              />
              <template v-else>
                <button type="button" class="reg-btn-outline reg-add-profile" @click="showNewProfileForm = true; profileNotice = ''">+ เพิ่มโปรไฟล์ใหม่</button>

                <div v-if="selectedProfileId" class="reg-selected-pack-box">
                  <div class="reg-selected-pack-head">
                    <strong>ตรวจสอบและแก้ไขข้อมูลผู้สมัครที่เลือก</strong>
                    <span>แก้ไขข้อมูลด้านล่างได้ทันทีหากพบจุดที่ไม่ถูกต้อง</span>
                  </div>
                  <p v-if="loadingDataPacks && !selectedFullDataPack" class="reg-muted">กำลังโหลดรายละเอียดข้อมูลผู้สมัคร…</p>
                  <DataPackForm
                    v-else-if="selectedFullDataPack"
                    :key="'edit-pack-' + selectedFullDataPack.id"
                    ref="editPackFormRef"
                    :initial-data="selectedFullDataPack"
                    :reference-date="content.event.startsAt"
                    :age-calc-rule="content.event.ageCalcRule || 'YEAR_DIFF'"
                    :age-groups="selectedDistance?.ageGroups || []"
                    @saved="onDataPackSaved"
                  />
                </div>
              </template>

              <div class="reg-card-footer">
                <button type="button" class="reg-btn-back" @click="goStep(2)"><AppIcon name="arrow-left" :size="15" /> เลือกระยะวิ่ง</button>
                <button type="button" class="reg-btn-primary" :disabled="!stepCompletion[3]" @click="proceedFromStep3">ไปเลือกไซส์เสื้อ <AppIcon name="arrow-right" :size="15" /></button>
              </div>
            </template>

            <!-- Step 04: Race Kit -->
            <template v-else-if="currentStep === 4">
              <p class="reg-step-eyebrow">04 / RACE KIT</p>
              <h2>เลือกเสื้อและของที่ระลึก</h2>
              <p class="reg-step-subtitle">
                {{ selectedDistance ? `สิทธิ์ของระยะ ${selectedDistance.name} · เลือกไซส์แต่ละรายการแยกกัน` : 'กรุณาเลือกระยะวิ่งก่อนเพื่อดูรายการของที่ระลึก' }}
              </p>

              <div v-if="!selectedDistance" class="reg-info-box">
                ยังไม่ได้เลือกระยะวิ่ง <button type="button" class="reg-inline-link" @click="goStep(2)">ไปเลือกระยะวิ่ง</button>
              </div>
              <div v-else-if="selectedDistance.accessories.length" class="reg-kit-list">
                <div v-for="acc in selectedDistance.accessories" :key="acc.id" class="reg-kit-item">
                  <div class="reg-kit-icon" aria-hidden="true">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m20 7-4-3h-2a2 2 0 0 1-4 0H8L4 7l2 4 2-1v10h8V10l2 1 2-4Z" /></svg>
                  </div>
                  <div class="reg-kit-info">
                    <strong>{{ acc.name }}</strong>
                    <small>{{ acc.typeName || 'รวมในค่าสมัคร' }}</small>
                  </div>
                  <label v-if="acc.sizes.length" class="reg-kit-size">
                    <span>ไซส์</span>
                    <select v-model="selectedSizes[acc.id]">
                      <option value="" disabled>เลือกไซส์</option>
                      <option v-for="size in acc.sizes" :key="size" :value="size">{{ size }}</option>
                    </select>
                  </label>
                  <span v-else class="reg-pill is-muted">ไม่ต้องเลือกไซส์</span>
                </div>
              </div>
              <div v-else class="reg-info-box">
                ระยะนี้ไม่มีรายการของที่ระลึกที่ต้องเลือกไซส์ สามารถไปขั้นตอนถัดไปได้เลย
              </div>

              <div class="reg-card-footer">
                <button type="button" class="reg-btn-back" @click="goStep(3)"><AppIcon name="arrow-left" :size="15" /> เลือกผู้สมัคร</button>
                <button type="button" class="reg-btn-primary" :disabled="!stepCompletion[4]" @click="goStep(5)">ไปตรวจทาน <AppIcon name="arrow-right" :size="15" /></button>
              </div>
            </template>

            <!-- Step 05: Review & Confirm -->
            <template v-else-if="currentStep === 5">
              <p class="reg-step-eyebrow">05 / REVIEW &amp; CONFIRM</p>
              <h2>ตรวจทานและยืนยัน</h2>
              <p class="reg-step-subtitle">ตรวจสอบข้อมูลผู้สมัครและยอดชำระก่อนดำเนินการต่อ</p>

              <dl class="reg-review-list">
                <div>
                  <dt>ผู้สมัคร</dt>
                  <dd>
                    <span>{{ selectedProfile?.name || 'ยังไม่เลือก' }}</span>
                    <button type="button" class="reg-inline-link" @click="goStep(3)">แก้ไขผู้สมัคร</button>
                  </dd>
                </div>
                <div v-if="selectedDistanceHasAgeGroups && selectedProfile">
                  <dt>รุ่นอายุ</dt>
                  <dd>
                    <span>{{ selectedProfileAgeGroup?.name || 'ไม่เข้าเงื่อนไขรุ่นอายุ' }}</span>
                  </dd>
                </div>
                <div>
                  <dt>ระยะวิ่ง</dt>
                  <dd>
                    <span>{{ selectedDistance ? `${selectedDistance.name} · ฿${totalAmountText}` : 'ยังไม่เลือก' }}</span>
                    <button type="button" class="reg-inline-link" @click="goStep(2)">แก้ไขระยะ</button>
                  </dd>
                </div>
                <div>
                  <dt>เสื้อและของที่ระลึก</dt>
                  <dd>
                    <span>{{ kitSummaryText }}</span>
                    <button type="button" class="reg-inline-link" @click="goStep(4)">แก้ไขไซส์</button>
                  </dd>
                </div>
              </dl>

              <label class="reg-terms">
                <input v-model="acceptedTerms" type="checkbox">
                <span>ฉันอ่านกติกาการแข่งขันและรับทราบนโยบายความเป็นส่วนตัวแล้ว</span>
              </label>

              <div class="reg-info-box">
                ระบบจะตรวจสอบสิทธิ์ ที่ว่าง และราคาล่าสุดอีกครั้งเมื่อกดยืนยัน
              </div>

              <div class="reg-card-footer">
                <button type="button" class="reg-btn-back" @click="goStep(4)"><AppIcon name="arrow-left" :size="15" /> เลือกเสื้อ</button>
                <button type="button" class="reg-btn-primary" :disabled="!stepCompletion[5]" @click="goStep(6)">ไปชำระเงิน <AppIcon name="arrow-right" :size="15" /></button>
              </div>
            </template>

            <!-- Step 06: Payment -->
            <template v-else>
              <p class="reg-step-eyebrow">06 / PAYMENT</p>
              <h2>{{ isFreeEvent ? 'ยืนยันการสมัคร (ฟรี)' : 'ชำระเงินผ่านพร้อมเพย์' }}</h2>
              <p class="reg-step-subtitle">
                {{ isFreeEvent ? 'กิจกรรมนี้ไม่มีค่าสมัคร กดส่งใบสมัครเมื่อทุกขั้นตอนครบถ้วน' : 'สแกน QR แล้วแนบสลิปเพื่อส่งหลักฐานการชำระเงิน' }}
              </p>

              <div v-if="!isFreeEvent" class="reg-payment-grid">
                <div class="reg-qr-box">
                  <strong>สแกน QR พร้อมเพย์</strong>
                  <div v-if="qrLoading" class="reg-qr-placeholder">
                    <span>กำลังสร้าง QR พร้อมเพย์…</span>
                  </div>
                  <template v-else-if="qrImageSrc">
                    <img class="reg-qr-image" :src="qrImageSrc" alt="QR Code พร้อมเพย์สำหรับชำระค่าสมัคร">
                    <div class="reg-qr-meta">
                      <strong>{{ qrData.recipientName }}</strong>
                      <span>ยอดชำระ ฿{{ totalAmountText }}</span>
                    </div>
                    <button type="button" class="reg-btn-outline reg-qr-save-btn" :disabled="savingQr" @click="downloadQr">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /><path d="M12 15V3" /></svg>
                      <span>{{ savingQr ? 'กำลังเตรียมรูป…' : 'บันทึกรูป QR' }}</span>
                    </button>
                  </template>
                  <div v-else class="reg-qr-placeholder">
                    <span>ยอดชำระ ฿{{ totalAmountText }}</span>
                    <small>{{ qrError || (selectedDistance ? 'กรุณาเลือกระยะวิ่งก่อนสร้าง QR' : 'ยังไม่ได้เลือกระยะวิ่ง') }}</small>
                  </div>
                </div>
                <label class="reg-slip-drop">
                  <span class="reg-slip-left">
                    <span class="reg-slip-icon" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" /></svg>
                    </span>
                    <span class="reg-slip-copy">
                      <strong>{{ slipFile ? slipFile.name : 'แนบสลิปโอนเงิน' }}</strong>
                      <small>JPG, PNG หรือ WebP (ไม่เกิน 5 MB)</small>
                    </span>
                  </span>
                  <span class="reg-btn-outline reg-slip-btn">{{ slipFile ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์' }}</span>
                  <input class="reg-hidden-input" type="file" accept="image/jpeg,image/png,image/webp" @change="onSlipChange">
                </label>
              </div>
              <p v-if="slipError" class="reg-alert-error" role="alert">{{ slipError }}</p>
              <p v-if="submitError" class="reg-alert-error" role="alert">{{ submitError }}</p>

              <div v-if="submitSuccess" class="reg-alert-success" role="status">
                <p style="margin: 0 0 8px;">{{ submitNotice }}</p>
                <a :href="baseUrl + 'account/'" class="reg-btn-outline">ดูประวัติการสมัครในโปรไฟล์ <AppIcon name="arrow-right" :size="15" /></a>
              </div>
              <p v-else-if="submitNotice" class="reg-alert-success" role="status">{{ submitNotice }}</p>

              <div class="reg-card-footer reg-step6-footer">
                <button type="button" class="reg-btn-back" :disabled="submitting" @click="goStep(5)"><AppIcon name="arrow-left" :size="15" /> ตรวจทาน</button>
                <div class="reg-step6-actions">
                  <button
                    v-if="!isFreeEvent && !submitSuccess"
                    type="button"
                    class="reg-btn-outline"
                    :disabled="!canPayLater || submitting"
                    @click="handleSubmit(true)"
                  >
                    สมัครไว้ก่อน / ชำระทีหลัง
                  </button>
                  <button type="button" class="reg-btn-primary" :disabled="!canSubmit || submitting || submitSuccess" @click="handleSubmit(false)">
                    {{ submitting ? 'กำลังตรวจสอบและบันทึก…' : (submitSuccess ? 'ส่งใบสมัครแล้ว' : (isFreeEvent ? 'ยืนยันการสมัคร' : 'ส่งหลักฐานการชำระเงิน')) }}
                  </button>
                </div>
              </div>
            </template>
          </section>

          <!-- Right Sidebar: Summary -->
          <aside class="reg-aside">
            <section class="reg-summary-card">
              <p class="reg-summary-eyebrow">{{ currentStep === 1 ? 'REGISTRATION WINDOW' : 'REGISTRATION SUMMARY' }}</p>
              <h3>{{ currentStep === 1 ? 'ช่วงรับสมัคร' : content.event.title }}</h3>

              <template v-if="currentStep === 1">
                <dl class="reg-summary-rows">
                  <div><dt>เปิด</dt><dd>{{ formatThaiDateTime(content.event.registrationStartsAt) }}</dd></div>
                  <div><dt>ปิด</dt><dd>{{ content.event.registrationEndsAt ? formatThaiDateTime(content.event.registrationEndsAt) : 'เปิดจนกว่าจะเต็ม' }}</dd></div>
                </dl>
                <p class="reg-summary-note">
                  {{ isRegistrationOpen ? 'เปิดรับสมัครอยู่ในขณะนี้ · ปิดก่อนกำหนดได้เมื่อเต็มโควตา' : registrationClosedText }}
                </p>
                <dl v-if="content.distances.length" class="reg-summary-rows reg-summary-divider">
                  <div v-for="d in content.distances" :key="d.id"><dt>{{ d.name }}</dt><dd>฿{{ Number(d.price).toLocaleString('th-TH') }}</dd></div>
                </dl>
                <div class="reg-aside-cta-wrap">
                  <button v-if="isRegistrationOpen" type="button" class="reg-aside-cta" @click="startRegistration">
                    <span>{{ member ? 'เริ่มสมัครกิจกรรม' : 'เข้าสู่ระบบเพื่อสมัคร' }}</span>
                    <AppIcon name="arrow-right" :size="16" />
                  </button>
                  <button v-else-if="registrationState === 'UPCOMING'" type="button" class="reg-aside-cta is-countdown" disabled>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
                    <span>{{ countdownButtonText }}</span>
                  </button>
                  <button v-else type="button" class="reg-aside-cta is-closed" disabled>
                    ปิดรับสมัครแล้ว
                  </button>
                </div>
              </template>
              <template v-else>
                <dl class="reg-summary-rows">
                  <div><dt>ระยะวิ่ง</dt><dd>{{ selectedDistance?.name || 'ยังไม่เลือก' }}</dd></div>
                  <div v-if="currentStep >= 3"><dt>ผู้สมัคร</dt><dd>{{ selectedProfile?.name || 'ยังไม่เลือก' }}</dd></div>
                  <div v-if="currentStep >= 3 && selectedDistanceHasAgeGroups && selectedProfile"><dt>รุ่นอายุ</dt><dd>{{ selectedProfileAgeGroup?.name || 'ไม่เข้าเงื่อนไข' }}</dd></div>
                  <div v-if="currentStep >= 4"><dt>เสื้อ/ของที่ระลึก</dt><dd>{{ kitSummaryText }}</dd></div>
                </dl>
                <div class="reg-summary-total">
                  <span>ยอดชำระ</span>
                  <strong>{{ totalAmountText }} <small>บาท</small></strong>
                </div>
                <span v-if="currentStep === 6" class="reg-summary-status">รอชำระเงิน</span>
              </template>
            </section>
          </aside>
        </div>
      </template>
    </main>

    <footer class="reg-footer">
      <div class="reg-wrap reg-footer-inner">
        <span class="reg-footer-brand">MSU ATHLETICS / {{ content?.event?.title || 'EVENTS' }}</span>
        <span>ติดต่อผู้จัด: เพจชมรมกรีฑา มมส.</span>
      </div>
    </footer>
    <LeaveConfirmModal
      :open="leaveModalOpen"
      title="ต้องการออกจากหน้าสมัครหรือไม่?"
      message="คุณมีข้อมูลการสมัครที่กรอกไว้แต่ยังไม่ได้ส่ง สามารถบันทึกเป็นฉบับร่างไว้กลับมาทำต่อ หรือออกจากหน้านี้ได้"
      @stay="stayOnPage"
      @leave="discardAndLeave"
      @save-draft="saveDraftAndLeave"
    />
    <ResultModal
      :open="resultModal.open"
      :tone="resultModal.tone"
      :title="resultModal.title"
      :message="resultModal.message"
      :bib-number="resultModal.bibNumber"
      :action-text="resultModal.actionText"
      :action-href="resultModal.actionHref"
      @close="resultModal.open = false"
    />
  </div>
</template>

<style scoped>
.reg-page { min-height: 100dvh; display: flex; flex-direction: column; background: #faf7f6; color: #271b1d; }
.reg-wrap { width: min(100% - 28px, 1100px); margin-inline: auto; }
.reg-topbar { background: #230f15; color: #ffffff; border-bottom: 1px solid #3a1d26; }
.reg-topbar-inner { min-height: 54px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.reg-brand { display: inline-flex; align-items: center; gap: 9px; color: #ffffff; text-decoration: none; line-height: 1.2; }
.reg-brand-mark { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 5px; background: #c22133; }
.reg-brand strong { display: block; font-size: 13.5px; font-weight: 800; }
.reg-brand small { display: block; font-size: 8.5px; letter-spacing: 0.1em; color: #dfc0c7; }
.reg-topbar-nav { display: flex; align-items: center; gap: 7px; font-size: 12px; color: #dfc9ce; }
.reg-topbar-nav a { color: #e9d7db; text-decoration: none; }
.reg-topbar-nav a:hover { color: #ffffff; }

.reg-hero { background-size: cover; background-position: center; color: #ffffff; padding: 18px 0 20px; }
.reg-hero-inner { display: grid; gap: 3px; }
.reg-eyebrow { margin: 0; font-size: 10px; font-weight: 700; letter-spacing: 0.12em; color: #f0c2cb; }
.reg-hero h1 { margin: 0; font-size: clamp(22px, 3vw, 30px); font-weight: 850; line-height: 1.18; }
.reg-hero-meta { margin: 0; display: flex; flex-wrap: wrap; gap: 6px; font-size: 12.5px; color: #e6d3d7; }

.reg-stepper-bar { background: #ffffff; border-bottom: 1px solid #ece2e0; overflow-x: auto; }
.reg-stepper-grid { display: grid; grid-template-columns: repeat(6, minmax(112px, 1fr)); gap: 8px; padding: 9px 0; }
.reg-step { border: 0; padding: 0; background: transparent; text-align: left; cursor: pointer; display: grid; gap: 6px; }
.reg-step-line { height: 2px; background: #e8dedc; border-radius: 2px; transition: background-color 0.15s ease; }
.reg-step.is-active .reg-step-line,
.reg-step.is-done .reg-step-line { background: #c22133; }
.reg-step-body { display: flex; align-items: center; gap: 6px; }
.reg-step-num {
  display: grid;
  place-items: center;
  width: 21px;
  height: 21px;
  border-radius: 999px;
  background: #f0e8e6;
  color: #7e7073;
  font-size: 10.5px;
  font-weight: 800;
  flex: none;
}
.reg-step.is-active .reg-step-num,
.reg-step.is-done .reg-step-num { background: #c22133; color: #ffffff; }
.reg-step-label { font-size: 11.5px; font-weight: 700; color: #7e7073; white-space: nowrap; }
.reg-step.is-active .reg-step-label { color: #c22133; }
.reg-step.is-done .reg-step-label { color: #271b1d; }

.reg-main { flex: 1; padding-block: 16px 36px; }
.reg-loading { padding: 36px 0; text-align: center; color: #6f5f62; font-size: 13px; }
.reg-layout { display: grid; grid-template-columns: minmax(0, 1fr) 276px; align-items: start; gap: 16px; }
.reg-card { background: #ffffff; border: 1px solid #ece2e0; border-radius: 6px; padding: 18px 20px; }
.reg-error-card { display: grid; justify-items: start; gap: 10px; }
.reg-content-card { display: grid; gap: 10px; }
.reg-step-eyebrow { margin: 0; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; color: #c22133; }
.reg-content-card h2 { margin: -5px 0 0; font-size: clamp(19px, 2.2vw, 23px); font-weight: 850; line-height: 1.25; }
.reg-step-subtitle { margin: -6px 0 2px; font-size: 12.5px; color: #7e7073; }
.reg-muted { font-size: 12.5px; color: #7e7073; }

.reg-richtext { display: grid; gap: 8px; font-size: 13.5px; line-height: 1.65; color: #3d2e31; }
.reg-richtext h3 { margin: 4px 0 0; font-size: 15.5px; font-weight: 800; }
.reg-richtext p { margin: 0; }
.reg-richtext ul, .reg-richtext ol { margin: 0; padding-left: 18px; }
.reg-richtext img { display: block; width: 100%; max-width: 100%; height: auto; object-fit: contain; background: #faf7f6; border-radius: 6px; border: 1px solid #ece2e0; }

.reg-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding-top: 10px; border-top: 1px solid #f0e8e6; font-size: 13px; }
.reg-detail-label { display: block; font-size: 11px; color: #c22133; font-weight: 700; margin-bottom: 2px; }

.reg-distance-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.reg-choice-card {
  display: grid;
  gap: 5px;
  padding: 13px 15px;
  border: 1.5px solid #e7dddb;
  border-radius: 6px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
}
.reg-choice-card.is-selected { border-color: #c22133; background: #fff9fa; }
.reg-choice-card.is-disabled { opacity: 0.55; cursor: not-allowed; }
.reg-choice-top, .reg-dist-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.reg-dist-name { font-size: 22px; font-weight: 850; color: #271b1d; line-height: 1.15; }
.reg-choice-card.is-selected .reg-dist-name { color: #c22133; }
.reg-choice-card small { font-size: 11.5px; color: #7e7073; }

.reg-radio {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1.5px solid #cfc4c2;
  font-size: 11px;
  font-weight: 800;
  color: #ffffff;
  flex: none;
}
.reg-radio.is-checked { background: #c22133; border-color: #c22133; }

.reg-profile-list { display: grid; gap: 8px; }
.reg-profile-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 13px;
  border: 1.5px solid #e7dddb;
  border-radius: 6px;
  background: #ffffff;
  text-align: left;
  cursor: pointer;
}
.reg-profile-item.is-selected { border-color: #c22133; background: #fff9fa; }
.reg-profile-avatar { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 999px; background: #fbecef; color: #c22133; flex: none; }
.reg-profile-copy { flex: 1; display: grid; gap: 1px; }
.reg-profile-title { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; font-size: 13.5px; }
.reg-profile-copy small { font-size: 11.5px; color: #7e7073; }
.reg-add-profile { justify-self: start; }
.reg-selected-pack-box { display: grid; gap: 8px; margin-top: 4px; padding-top: 12px; border-top: 1px dashed #e4dad8; }
.reg-selected-pack-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; }
.reg-selected-pack-head strong { font-size: 13.5px; font-weight: 800; color: #271b1d; }
.reg-selected-pack-head span { font-size: 11.5px; color: #7e7073; }

.reg-kit-list { display: grid; gap: 8px; }
.reg-kit-item { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 13px; border: 1px solid #e7dddb; border-radius: 6px; }
.reg-kit-icon { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 6px; background: #fbecef; color: #c22133; flex: none; }
.reg-kit-info { flex: 1; display: grid; }
.reg-kit-info strong { font-size: 13.5px; }
.reg-kit-info small { font-size: 11.5px; color: #7e7073; }
.reg-kit-size { display: flex; align-items: center; gap: 7px; font-size: 11.5px; font-weight: 700; color: #6f5f62; }
.reg-kit-size select { min-height: 32px; padding: 3px 9px; border: 1px solid #dfd5d3; border-radius: 4px; background: #fff; font: inherit; font-size: 12.5px; color: #271b1d; }

.reg-review-list { margin: 0; display: grid; }
.reg-review-list > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 0; border-bottom: 1px solid #f0e8e6; font-size: 13px; }
.reg-review-list dt { color: #7e7073; }
.reg-review-list dd { margin: 0; display: flex; align-items: center; gap: 10px; font-weight: 700; }
.reg-inline-link { border: 0; padding: 0; background: transparent; color: #c22133; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; }
.reg-inline-link:hover { text-decoration: underline; }
.reg-terms { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
.reg-terms input { width: 15px; height: 15px; accent-color: #c22133; }

.reg-payment-grid { display: grid; grid-template-columns: 1fr; gap: 10px; }
.reg-qr-box {
  display: grid;
  place-items: center;
  gap: 8px;
  padding: 16px 14px;
  border: 1px solid #e7dddb;
  border-radius: 6px;
  text-align: center;
  font-size: 13px;
}
.reg-slip-drop {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border: 1px dashed #d8ccca;
  border-radius: 6px;
  background: #fbf8f7;
  cursor: pointer;
}
.reg-slip-drop:hover { border-color: #c22133; background: #fff9fa; }
.reg-slip-left { display: flex; align-items: center; gap: 10px; min-width: 0; }
.reg-slip-icon {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 6px;
  background: #fbecef;
  color: #c22133;
  flex: none;
}
.reg-slip-copy { display: grid; gap: 1px; min-width: 0; }
.reg-slip-copy strong { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.reg-slip-drop small, .reg-qr-placeholder small { font-size: 11.5px; color: #7e7073; }
.reg-slip-btn { min-height: 32px; padding: 4px 12px; font-size: 12px; }
.reg-qr-placeholder { display: grid; gap: 3px; padding: 14px; border-radius: 4px; background: #fbf8f7; border: 1px solid #ece2e0; }
.reg-qr-image { display: block; width: 184px; height: 184px; border-radius: 6px; border: 1px solid #ece2e0; background: #ffffff; }
.reg-qr-meta { display: grid; gap: 2px; font-size: 12.5px; color: #3d2e31; }
.reg-qr-meta strong { color: #271b1d; font-size: 13px; }
.reg-qr-save-btn { gap: 6px; min-height: 34px; padding: 5px 14px; font-size: 12px; margin-top: 2px; }
.reg-hidden-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }

.reg-info-box { padding: 8px 12px; border-radius: 4px; background: #f8f4f3; color: #5b4c4f; font-size: 12px; }
.reg-missing-box { padding: 10px 12px; border-radius: 4px; background: #fff7e6; border: 1px solid #f5d89e; display: grid; gap: 6px; font-size: 12px; color: #92400e; }
.reg-missing-links { display: flex; flex-wrap: wrap; gap: 6px; }
.reg-missing-links button { border: 1px solid #e8c27b; border-radius: 4px; background: #ffffff; color: #92400e; padding: 3px 9px; font: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer; }
.reg-step:disabled { opacity: 0.45; cursor: not-allowed; }
.reg-info-box.is-upcoming { background: #fef9ec; border-color: #f3dc9c; color: #854d0e; font-weight: 600; }
.reg-info-box.is-closed { background: #f5f1f2; border-color: #e4dad8; color: #675a5c; font-weight: 600; }
.reg-alert-error { margin: 0; padding: 8px 12px; border-radius: 4px; background: #fce9ed; color: #921b2e; font-size: 12px; }
.reg-alert-success { margin: 0; padding: 8px 12px; border-radius: 4px; background: #eaf7ee; color: #166534; font-size: 12px; font-weight: 600; }

.reg-pill { padding: 2px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; }
.reg-pill.is-green { background: #e8f8ee; color: #16794a; }
.reg-pill.is-warn { background: #fef3c7; color: #92400e; }
.reg-pill.is-muted { background: #f3eff0; color: #675a5c; }

.reg-card-footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-top: 10px; border-top: 1px solid #f0e8e6; margin-top: 2px; }
.reg-step6-actions { display: flex; align-items: center; gap: 8px; }
.reg-step6-actions .reg-btn-outline,
.reg-step6-actions .reg-btn-primary { min-height: 40px; white-space: nowrap; }
@media (max-width: 600px) {
  .reg-step6-footer { flex-direction: column; align-items: stretch; gap: 8px; }
  .reg-step6-footer .reg-btn-back { align-self: flex-start; min-height: 30px; }
  .reg-step6-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
  .reg-step6-actions .reg-btn-outline,
  .reg-step6-actions .reg-btn-primary { padding-inline: 8px; font-size: 11.5px; text-align: center; }
}
.reg-btn-primary, .reg-btn-outline, .reg-btn-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 6px 15px;
  border-radius: 4px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  text-decoration: none;
}
.reg-btn-primary { border: 1px solid #c22133; background: #c22133; color: #ffffff; }
.reg-btn-primary:hover:not(:disabled) { background: #a4192a; }
.reg-btn-primary:disabled { opacity: 0.48; cursor: not-allowed; }
.reg-btn-primary.reg-btn-countdown:disabled {
  opacity: 1;
  gap: 7px;
  background: #2b1017;
  border-color: #2b1017;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}
.reg-btn-outline { border: 1px solid #dfd5d3; background: #ffffff; color: #271b1d; }
.reg-btn-outline:hover { background: #fbecef; border-color: #ebc2c9; color: #c22133; }
.reg-btn-back { border: 0; padding-inline: 0; background: transparent; color: #6f5f62; }
.reg-btn-back:hover { color: #271b1d; }

.reg-aside { display: grid; gap: 10px; position: sticky; top: 14px; }
.reg-summary-card { padding: 16px; border-radius: 6px; background: #2b1017; color: #ffffff; display: grid; gap: 8px; }
.reg-summary-eyebrow { margin: 0; font-size: 9.5px; font-weight: 800; letter-spacing: 0.1em; color: #f0c2cb; }
.reg-summary-card h3 { margin: -3px 0 2px; font-size: 17px; font-weight: 850; }
.reg-summary-rows { margin: 0; display: grid; gap: 6px; font-size: 12px; }
.reg-summary-rows > div { display: flex; justify-content: space-between; gap: 10px; }
.reg-summary-rows dt { color: #d8bfc4; }
.reg-summary-rows dd { margin: 0; font-weight: 700; text-align: right; }
.reg-summary-divider { padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.16); }
.reg-summary-note { margin: 0; font-size: 10.5px; color: #cfaeb5; }
.reg-summary-total { display: flex; align-items: baseline; justify-content: space-between; padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.16); font-size: 12.5px; }
.reg-summary-total strong { font-size: 22px; font-weight: 850; }
.reg-summary-total small { font-size: 11px; font-weight: 600; }
.reg-summary-status { justify-self: start; padding: 2px 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.14); font-size: 10.5px; font-weight: 700; }

.reg-aside-cta-wrap { padding-top: 10px; border-top: 1px solid rgba(255, 255, 255, 0.16); }
.reg-aside-cta {
  width: 100%;
  min-height: 44px;
  padding: 10px 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid #d92d40;
  border-radius: 6px;
  background: linear-gradient(180deg, #d12539 0%, #b51b2c 100%);
  color: #ffffff;
  font: inherit;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(194, 33, 51, 0.38);
  transition: transform 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
}
.reg-aside-cta:hover:not(:disabled) {
  background: linear-gradient(180deg, #de2b40 0%, #a4192a 100%);
  box-shadow: 0 8px 22px rgba(194, 33, 51, 0.48);
  transform: translateY(-1px);
}
.reg-aside-cta:active:not(:disabled) { transform: translateY(0); }
.reg-aside-cta.is-countdown:disabled {
  opacity: 1;
  cursor: not-allowed;
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.22);
  color: #ffe3e8;
  box-shadow: none;
  font-variant-numeric: tabular-nums;
}
.reg-aside-cta.is-closed:disabled {
  opacity: 0.72;
  cursor: not-allowed;
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.16);
  color: #dfc9ce;
  box-shadow: none;
}

.reg-tip-card { padding: 12px 14px; border-radius: 6px; background: #ffffff; border: 1px solid #ece2e0; display: grid; gap: 3px; }
.reg-tip-card strong { font-size: 12px; }
.reg-tip-card p { margin: 0; font-size: 11.5px; color: #7e7073; line-height: 1.5; }

.reg-footer { margin-top: auto; border-top: 1px solid #e9e0de; background: #ffffff; padding: 12px 0; }
.reg-footer-inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; font-size: 11.5px; color: #7e7073; }
.reg-footer-brand { font-weight: 800; color: #c22133; }

@media (max-width: 900px) {
  .reg-layout { grid-template-columns: 1fr; }
  .reg-aside { position: static; }
  .reg-layout.is-step-one .reg-aside { order: -1; }
}
@media (max-width: 760px) {
  .reg-stepper-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; padding: 10px 0; }
  .reg-step { justify-items: center; gap: 6px; }
  .reg-step-line { width: 100%; }
  .reg-step-body { justify-content: center; }
  .reg-step-num { width: 28px; height: 28px; font-size: 11px; }
  .reg-step-label { display: none; }
}
@media (max-width: 600px) {
  .reg-detail-grid, .reg-distance-grid, .reg-payment-grid { grid-template-columns: 1fr; }
}
</style>
