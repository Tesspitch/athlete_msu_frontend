<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { api } from './authClient.js'
import { calculateAge, matchAgeGroup } from './ageGroup.js'
import { sanitizeDigits, sanitizeNoDigits, validateDataPackForm } from './validateDataPack.js'
import SearchableSelect from '../components/SearchableSelect.vue'
import ThaiDatePicker from '../components/ThaiDatePicker.vue'

const emit = defineEmits(['saved', 'cancel'])
const props = defineProps({
  initialData: { type: Object, default: null },
  showCancel: Boolean,
  referenceDate: { type: String, default: '' },
  ageCalcRule: { type: String, default: 'YEAR_DIFF' },
  ageGroups: { type: Array, default: () => [] },
})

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

const options = ref({ genders: [], bloods: [], provinces: [] })
const districts = ref([])
const subdistricts = ref([])
const saving = ref(false)
const error = ref('')
const savedSnapshot = ref('')

function emptyForm() {
  return {
    firstname: '',
    lastname: '',
    nid: '',
    tel: '',
    birthday: '',
    email: '',
    genderId: options.value.genders[0]?.id ?? '',
    bloodId: options.value.bloods[0]?.id ?? '',
    provinceId: '',
    districtId: '',
    subdistId: '',
    addr1: '',
    addr2: '',
    emergencyName: '',
    emergencyTel: '',
    emergencyRelation: '',
  }
}

const form = ref(emptyForm())

function serializeForm(f) {
  return JSON.stringify({
    firstname: String(f.firstname || '').trim(),
    lastname: String(f.lastname || '').trim(),
    nid: String(f.nid || '').trim(),
    tel: String(f.tel || '').trim(),
    birthday: String(f.birthday || ''),
    email: String(f.email || '').trim(),
    genderId: String(f.genderId ?? ''),
    bloodId: String(f.bloodId ?? ''),
    provinceId: String(f.provinceId ?? ''),
    districtId: String(f.districtId ?? ''),
    subdistId: String(f.subdistId ?? ''),
    addr1: String(f.addr1 || '').trim(),
    addr2: String(f.addr2 || '').trim(),
    emergencyName: String(f.emergencyName || '').trim(),
    emergencyTel: String(f.emergencyTel || '').trim(),
    emergencyRelation: String(f.emergencyRelation || '').trim(),
  })
}

const isEditing = computed(() => Boolean(props.initialData?.id))
const isDirty = computed(() => Boolean(savedSnapshot.value) && serializeForm(form.value) !== savedSnapshot.value)

const selectedSubdistrict = computed(() =>
  subdistricts.value.find((item) => Number(item.id) === Number(form.value.subdistId)),
)

const calculatedAgeValue = computed(() =>
  calculateAge(form.value.birthday, props.referenceDate, props.ageCalcRule),
)

const calculatedAge = computed(() =>
  calculatedAgeValue.value !== null ? `${calculatedAgeValue.value} ปี` : '',
)

const hasAgeGroups = computed(() => Array.isArray(props.ageGroups) && props.ageGroups.length > 0)

const calculatedAgeGroup = computed(() => {
  if (!hasAgeGroups.value || calculatedAgeValue.value === null) return ''
  const matched = matchAgeGroup(props.ageGroups, form.value.genderId, calculatedAgeValue.value)
  return matched ? matched.name : 'ไม่เข้าเงื่อนไขรุ่นอายุ'
})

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

async function applyInitialData(pack) {
  error.value = ''
  if (!pack || !pack.id) {
    form.value = emptyForm()
    districts.value = []
    subdistricts.value = []
    savedSnapshot.value = ''
    return
  }
  const nextForm = {
    firstname: pack.firstname || '',
    lastname: pack.lastname || '',
    nid: pack.nid || '',
    tel: pack.tel || '',
    birthday: pack.birthday || '',
    email: pack.email || '',
    genderId: pack.genderId ?? '',
    bloodId: pack.bloodId ?? '',
    provinceId: pack.provinceId ?? '',
    districtId: pack.districtId ?? '',
    subdistId: pack.subdistId ?? '',
    addr1: pack.addr1 || '',
    addr2: pack.addr2 || '',
    emergencyName: pack.emergencyName || '',
    emergencyTel: pack.emergencyTel || '',
    emergencyRelation: pack.emergencyRelation || '',
  }
  form.value = nextForm
  savedSnapshot.value = serializeForm(nextForm)
  if (pack.provinceId) await loadDistricts(pack.provinceId)
  if (pack.districtId) await loadSubdistricts(pack.districtId)
}

watch(() => props.initialData, (pack) => {
  applyInitialData(pack)
}, { immediate: true })

async function save() {
  if (saving.value) return false
  const validationError = validateDataPackForm(form.value)
  if (validationError) {
    error.value = validationError
    return false
  }
  saving.value = true
  error.value = ''
  try {
    const targetId = props.initialData?.id
    const path = targetId ? `/api/me/datapacks/${encodeURIComponent(targetId)}` : '/api/me/datapacks'
    const method = targetId ? 'PATCH' : 'POST'
    const result = await api(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form.value),
    })
    savedSnapshot.value = serializeForm(form.value)
    emit('saved', { ...result, updatedId: targetId ? String(targetId) : undefined })
    return true
  } catch (err) {
    error.value = err.message
    return false
  } finally {
    saving.value = false
  }
}

defineExpose({ isDirty, save })

onMounted(async () => {
  try {
    options.value = await fetchCachedMaster('options', '/api/master/options')
    if (!props.initialData?.id) {
      if (options.value.genders.length && !form.value.genderId) form.value.genderId = options.value.genders[0].id
      if (options.value.bloods.length && !form.value.bloodId) form.value.bloodId = options.value.bloods[0].id
    }
  } catch (err) {
    error.value = err.message
  }
})
</script>

<template>
  <form class="dpf-form" @submit.prevent="save">
    <p v-if="error" class="dpf-error" role="alert">{{ error }}</p>

    <div class="dpf-group">
      <h4>ข้อมูลส่วนตัว</h4>
      <div class="dpf-grid">
        <label>ชื่อจริง *<input v-model="form.firstname" maxlength="155" placeholder="สมชาย" required @input="form.firstname = sanitizeNoDigits(form.firstname, 155)"></label>
        <label>นามสกุล *<input v-model="form.lastname" maxlength="155" placeholder="ใจดี" required @input="form.lastname = sanitizeNoDigits(form.lastname, 155)"></label>
        <label>เลขบัตรประชาชน (13 หลัก) *<input v-model="form.nid" inputmode="numeric" maxlength="13" pattern="\d{13}" placeholder="1234567890123" required @input="form.nid = sanitizeDigits(form.nid, 13)"></label>
        <label>เบอร์โทรศัพท์ (10 หลัก) *<input v-model="form.tel" inputmode="numeric" maxlength="10" pattern="0\d{8,9}" placeholder="0812345678" required @input="form.tel = sanitizeDigits(form.tel, 10)"></label>
        <label>วันเกิด *<ThaiDatePicker v-model="form.birthday" placeholder="เลือกวันเกิด" required /></label>
        <label>อายุ (คำนวณอัตโนมัติ)<input :value="calculatedAge" disabled placeholder="เลือกวันเกิดเพื่อคำนวณ"></label>
        <label v-if="hasAgeGroups" class="span-2">รุ่นอายุ (คำนวณอัตโนมัติ)<input :value="calculatedAgeGroup" disabled placeholder="เลือกวันเกิดและเพศเพื่อคำนวณ"></label>
        <label class="span-2">อีเมล (ไม่บังคับ)<input v-model="form.email" type="email" maxlength="255" placeholder="name@example.com"></label>
        <label>เพศ *<SearchableSelect v-model="form.genderId" :options="options.genders" placeholder="เลือกเพศ" required /></label>
        <label>กรุ๊ปเลือด *<SearchableSelect v-model="form.bloodId" :options="options.bloods" placeholder="เลือกกรุ๊ปเลือด" required /></label>
      </div>
    </div>

    <div class="dpf-group">
      <h4>ที่อยู่สำหรับติดต่อ / จัดส่ง</h4>
      <div class="dpf-grid">
        <label class="span-2">ที่อยู่ (บ้านเลขที่ หมู่ ถนน) *<input v-model="form.addr1" maxlength="255" placeholder="123 หมู่ 4 ต.ขามเรียง" required></label>
        <label class="span-2">รายละเอียดเพิ่มเติม (ไม่บังคับ)<input v-model="form.addr2" maxlength="255" placeholder="อาคาร / ห้อง / ซอย"></label>
        <label>จังหวัด *<SearchableSelect v-model="form.provinceId" :options="options.provinces" placeholder="เลือกหรือพิมพ์ค้นหาจังหวัด" required @change="onProvinceChange" /></label>
        <label>อำเภอ / เขต *<SearchableSelect v-model="form.districtId" :options="districts" placeholder="เลือกหรือพิมพ์ค้นหาอำเภอ/เขต" :disabled="!districts.length" required @change="onDistrictChange" /></label>
        <label>ตำบล / แขวง *<SearchableSelect v-model="form.subdistId" :options="subdistricts" placeholder="เลือกหรือพิมพ์ค้นหาตำบล/แขวง" :disabled="!subdistricts.length" show-hint required /></label>
        <label>รหัสไปรษณีย์<input :value="selectedSubdistrict?.postCode || ''" readonly placeholder="อัตโนมัติ"></label>
      </div>
    </div>

    <div class="dpf-group">
      <h4>ผู้ติดต่อฉุกเฉิน (ไม่บังคับ)</h4>
      <div class="dpf-grid dpf-grid-3">
        <label>ชื่อ-นามสกุล<input v-model="form.emergencyName" maxlength="155" placeholder="ชื่อผู้ติดต่อฉุกเฉิน" @input="form.emergencyName = sanitizeNoDigits(form.emergencyName, 155)"></label>
        <label>เบอร์โทรศัพท์ (10 หลัก)<input v-model="form.emergencyTel" inputmode="numeric" maxlength="10" pattern="0\d{8,9}" placeholder="0812345678" @input="form.emergencyTel = sanitizeDigits(form.emergencyTel, 10)"></label>
        <label>ความสัมพันธ์<input v-model="form.emergencyRelation" maxlength="50" placeholder="เช่น บิดา / มารดา"></label>
      </div>
    </div>

    <div class="dpf-actions">
      <button v-if="showCancel" type="button" class="dpf-btn-outline" @click="emit('cancel')">ยกเลิก</button>
      <button type="submit" class="dpf-btn-primary" :disabled="saving || (isEditing && !isDirty)">
        {{ saving ? 'กำลังบันทึก…' : (isEditing ? (isDirty ? 'บันทึกการแก้ไขข้อมูล' : 'ข้อมูลล่าสุดแล้ว') : 'บันทึกโปรไฟล์ใหม่') }}
      </button>
      <span v-if="isEditing && isDirty" class="dpf-dirty-note">มีการแก้ไขข้อมูล — กดบันทึกหรือกดไปขั้นตอนถัดไปเพื่อบันทึกอัตโนมัติ</span>
    </div>
  </form>
</template>

<style scoped>
.dpf-form { display: grid; gap: 14px; padding: 14px 16px; border: 1px solid #ece2e0; border-radius: 6px; background: #fdfbfb; }
.dpf-error { margin: 0; padding: 8px 12px; border-radius: 4px; background: #fce9ed; color: #921b2e; font-size: 12px; }
.dpf-group { display: grid; gap: 8px; }
.dpf-group + .dpf-group { padding-top: 10px; border-top: 1px solid #f0e8e6; }
.dpf-group h4 { margin: 0; font-size: 12.5px; font-weight: 800; color: #c22133; }
.dpf-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
.dpf-grid-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.span-2 { grid-column: span 2; }
.dpf-form label { display: grid; gap: 4px; font-size: 12px; font-weight: 700; color: #3d2e31; }
.dpf-form input {
  width: 100%;
  min-height: 38px;
  padding: 6px 10px;
  border: 1px solid #e4dad8;
  border-radius: 6px;
  background: #ffffff;
  color: #271b1d;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
}
.dpf-form input:focus { border-color: #c22133; outline: none; box-shadow: 0 0 0 3px #fbecef; }
.dpf-form input[readonly],
.dpf-form input:disabled { background: #f8f4f3; color: #5b4c4f; cursor: not-allowed; }
.dpf-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px 12px; padding-top: 6px; }
.dpf-dirty-note { font-size: 11.5px; font-weight: 600; color: #92400e; }
.dpf-btn-primary, .dpf-btn-outline {
  min-height: 36px;
  padding: 6px 18px;
  border-radius: 4px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.dpf-btn-primary { border: 1px solid #230f15; background: #230f15; color: #ffffff; }
.dpf-btn-primary:hover:not(:disabled) { background: #3d1d27; }
.dpf-btn-primary:disabled { opacity: 0.6; cursor: wait; }
.dpf-btn-outline { border: 1px solid #dfd5d3; background: #ffffff; color: #271b1d; }
.dpf-btn-outline:hover { background: #fbecef; color: #c22133; }
@media (max-width: 640px) {
  .dpf-grid, .dpf-grid-3 { grid-template-columns: 1fr; }
  .span-2 { grid-column: auto; }
}
</style>
