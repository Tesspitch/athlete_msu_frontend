<script setup>
import { ref } from 'vue'
import ConfirmModal from '../components/ConfirmModal.vue'

const distances = defineModel({ type: Array, required: true })
const props = defineProps({
  registrations: { type: Array, required: true },
  readOnly: Boolean,
  catalog: { type: Object, default: null },
  canManageTypes: Boolean,
})
const emit = defineEmits(['manage-acc-types'])
const accessoryTypes = { SHIRT: 'เสื้อแข่งขัน', FINISHER_SHIRT: 'เสื้อ Finisher', SOUVENIR: 'ของที่ระลึก' }
const confirmDialog = ref({ open: false, title: '', message: '', onConfirm: null })

function confirmRemoveDistance(distance, index) {
  confirmDialog.value = {
    open: true,
    title: 'ยืนยันนำระยะออก',
    message: `ต้องการลบระยะ “${distance.name || 'ระยะใหม่'}” และรายการของที่ระลึกภายในหรือไม่?`,
    onConfirm: () => distances.value.splice(index, 1),
  }
}

function confirmRemoveAccessory(distance, item, itemIndex) {
  confirmDialog.value = {
    open: true,
    title: 'ยืนยันลบของที่ระลึก',
    message: `ต้องการลบรายการ “${item.name || 'รายการใหม่'}” ออกจากระยะนี้หรือไม่?`,
    onConfirm: () => distance.accessories.splice(itemIndex, 1),
  }
}

function runConfirm() {
  const fn = confirmDialog.value.onConfirm
  confirmDialog.value = { ...confirmDialog.value, open: false, onConfirm: null }
  fn?.()
}

function addDistance() {
  distances.value.push({ id: crypto.randomUUID(), name: '', price: '0.00', capacity: '', ageGroups: [], accessories: [] })
}

function ensureAgeGroups(distance) {
  if (!Array.isArray(distance.ageGroups)) distance.ageGroups = []
  return distance.ageGroups
}

function addAgeGroup(distance) {
  ensureAgeGroups(distance).push({
    id: crypto.randomUUID(),
    name: '',
    genderId: null,
    minAge: null,
    maxAge: null,
  })
}

function applyAgeGroupTemplate(distance) {
  const templates = [
    { name: 'ต่ำกว่า 20 ปี', minAge: null, maxAge: 19 },
    { name: '20–29 ปี', minAge: 20, maxAge: 29 },
    { name: '30–39 ปี', minAge: 30, maxAge: 39 },
    { name: '40–49 ปี', minAge: 40, maxAge: 49 },
    { name: '50 ปีขึ้นไป', minAge: 50, maxAge: null },
  ]
  distance.ageGroups = templates.map((t) => ({
    id: crypto.randomUUID(),
    name: t.name,
    genderId: null,
    minAge: t.minAge,
    maxAge: t.maxAge,
  }))
}

function confirmRemoveAgeGroup(distance, group, groupIndex) {
  confirmDialog.value = {
    open: true,
    title: 'ยืนยันลบรุ่นอายุ',
    message: `ต้องการลบรุ่นอายุ “${group.name || 'รุ่นใหม่'}” ออกจากระยะนี้หรือไม่?`,
    onConfirm: () => distance.ageGroups.splice(groupIndex, 1),
  }
}

function genderLabel(genderId) {
  if (genderId == null || genderId === '') return 'ทุกเพศ'
  return props.catalog?.genders?.find(({ id }) => String(id) === String(genderId))?.label || String(genderId)
}

function ageRangeLabel(group) {
  const hasMin = group.minAge !== null && group.minAge !== undefined && group.minAge !== ''
  const hasMax = group.maxAge !== null && group.maxAge !== undefined && group.maxAge !== ''
  if (hasMin && hasMax) return `${group.minAge}–${group.maxAge} ปี`
  if (hasMin) return `${group.minAge} ปีขึ้นไป`
  if (hasMax) return `ไม่เกิน ${group.maxAge} ปี`
  return 'ไม่จำกัดอายุ'
}

function ageGroupOverlapWarning(distance) {
  const groups = distance.ageGroups
  if (!Array.isArray(groups) || groups.length < 2) return ''
  const buckets = new Map()
  for (const g of groups) {
    const min = g.minAge === '' || g.minAge == null ? 0 : Number(g.minAge)
    const max = g.maxAge === '' || g.maxAge == null ? Infinity : Number(g.maxAge)
    if (Number.isNaN(min) || Number.isNaN(max)) continue
    if (min > max) return `รุ่น “${g.name || 'ใหม่'}” อายุต่ำสุดมากกว่าอายุสูงสุด`
    const key = g.genderId == null || g.genderId === '' ? 'ALL' : String(g.genderId)
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push({ name: g.name || 'รุ่นใหม่', min, max })
  }
  for (const list of buckets.values()) {
    const sorted = [...list].sort((a, b) => a.min - b.min || a.max - b.max)
    for (let i = 1; i < sorted.length; i += 1) {
      if (sorted[i].min <= sorted[i - 1].max) {
        return `ช่วงอายุของรุ่น “${sorted[i - 1].name}” และ “${sorted[i].name}” ซ้อนทับกัน`
      }
    }
  }
  return ''
}

function addAccessory(distance) {
  const type = props.catalog ? props.catalog.accessoryTypes[0]?.id ?? '' : 'SHIRT'
  distance.accessories.push({
    id: crypto.randomUUID(), name: '', type,
    sizes: [],
  })
}

function accessoryLabel(type) {
  return props.catalog?.accessoryTypes.find(({ id }) => id === type)?.label || accessoryTypes[type] || type
}

function closeSizeDropdown(event) {
  const dropdown = event.currentTarget
  if (!dropdown.open) return
  event.stopPropagation()
  dropdown.open = false
  dropdown.querySelector('summary').focus()
}

function hasRegistrations(distance) {
  return props.registrations.some(({ distanceId }) => distanceId === distance.id)
}
</script>

<template>
  <section class="admin-panel">
    <div class="section-heading">
      <h2>ระยะและของที่ระลึก</h2>
      <button v-if="!readOnly" class="secondary-button" type="button" @click="addDistance">+ เพิ่มระยะ</button>
    </div>
    <p v-if="!distances.length" class="muted">ยังไม่มีระยะสำหรับกิจกรรมนี้</p>
    <section v-for="(distance, index) in distances" :key="distance.id" class="distance-panel">
      <div class="section-heading">
        <h3>{{ distance.name || 'ระยะใหม่' }}</h3>
        <button v-if="!readOnly && !hasRegistrations(distance)" type="button" class="remove-button" @click="confirmRemoveDistance(distance, index)">นำระยะออก</button>
      </div>
      <dl v-if="readOnly" class="read-grid">
        <div><dt>ค่าสมัคร</dt><dd>{{ distance.price }} บาท</dd></div>
        <div><dt>โควตา</dt><dd>{{ distance.capacity === '' || distance.capacity == null ? 'ไม่จำกัด' : distance.capacity }}</dd></div>
      </dl>
      <div v-else class="form-grid three-columns">
        <label>ชื่อระยะ <input v-model="distance.name" maxlength="50" placeholder="เช่น 5K Fun Run"></label>
        <label>ค่าสมัคร (บาท) <input v-model="distance.price" inputmode="decimal" placeholder="0.00"></label>
        <label>โควตา <input v-model="distance.capacity" inputmode="numeric" placeholder="เว้นว่างหากไม่จำกัด"></label>
      </div>
      <div class="section-heading accessory-heading">
        <h3>รุ่นอายุการแข่งขัน <span class="optional-label">(ไม่บังคับ)</span></h3>
        <div v-if="!readOnly" class="age-group-actions">
          <button v-if="!distance.ageGroups?.length" type="button" class="secondary-button" @click="applyAgeGroupTemplate(distance)">ใช้เทมเพลตมาตรฐาน</button>
          <button type="button" class="secondary-button" @click="addAgeGroup(distance)">+ เพิ่มรุ่นอายุ</button>
        </div>
      </div>
      <p v-if="!distance.ageGroups?.length" class="muted">ไม่ได้แยกรุ่นอายุ (สมัครรวม Open)</p>
      <template v-else>
        <p v-if="ageGroupOverlapWarning(distance)" class="message message-error" role="alert">{{ ageGroupOverlapWarning(distance) }}</p>
        <div v-for="(group, groupIndex) in distance.ageGroups" :key="group.id">
          <dl v-if="readOnly" class="read-grid three-columns accessory-summary">
            <div><dt>ชื่อรุ่น</dt><dd>{{ group.name }}</dd></div>
            <div><dt>เพศ</dt><dd>{{ genderLabel(group.genderId) }}</dd></div>
            <div><dt>ช่วงอายุ</dt><dd>{{ ageRangeLabel(group) }}</dd></div>
          </dl>
          <div v-else class="age-group-row">
            <label>ชื่อรุ่นอายุ <input v-model="group.name" maxlength="100" placeholder="เช่น รุ่น 20–29 ปี"></label>
            <label>เพศ
              <select v-model="group.genderId">
                <option :value="null">ทุกเพศ</option>
                <option v-for="g in catalog?.genders || []" :key="g.id" :value="g.id">{{ g.label }}</option>
              </select>
            </label>
            <label>อายุต่ำสุด <input v-model.number="group.minAge" type="number" min="0" max="150" placeholder="ไม่จำกัด"></label>
            <label>อายุสูงสุด <input v-model.number="group.maxAge" type="number" min="0" max="150" placeholder="ไม่จำกัด"></label>
            <button type="button" class="remove-button" @click="confirmRemoveAgeGroup(distance, group, groupIndex)">นำออก</button>
          </div>
        </div>
      </template>

      <div class="section-heading accessory-heading">
        <h3>เสื้อและของที่ระลึกรวมในค่าสมัคร</h3>
        <div v-if="!readOnly" class="age-group-actions">
          <button v-if="canManageTypes" type="button" class="secondary-button" @click="emit('manage-acc-types')">จัดการประเภท</button>
          <button type="button" class="secondary-button" @click="addAccessory(distance)">+ เพิ่มรายการ</button>
        </div>
      </div>
      <p v-if="!distance.accessories.length" class="muted">ยังไม่มีของที่ระลึกสำหรับระยะนี้</p>
      <template v-for="(item, itemIndex) in distance.accessories" :key="item.id">
        <dl v-if="readOnly" class="read-grid three-columns accessory-summary">
          <div><dt>ชื่อรายการ</dt><dd>{{ item.name }}</dd></div>
          <div><dt>ประเภท</dt><dd>{{ accessoryLabel(item.type) }}</dd></div>
          <div><dt>ไซส์</dt><dd>{{ item.sizes.length ? item.sizes.join(', ') : 'ไม่ต้องเลือกไซส์' }}</dd></div>
        </dl>
        <div v-else class="accessory-row">
          <label>ชื่อรายการ <input v-model="item.name" maxlength="150" placeholder="เช่น เสื้อวิ่ง 5K หรือ เหรียญ Finisher"></label>
          <label>ประเภท
            <select v-model="item.type">
              <template v-if="catalog">
                <option value="" disabled>เลือกประเภท</option>
                <option v-for="type in catalog.accessoryTypes" :key="type.id" :value="type.id">{{ type.label }}</option>
              </template>
              <option v-for="(label, value) in catalog ? {} : accessoryTypes" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
          <fieldset class="size-options">
            <legend>ไซส์ <span class="optional-label">(เว้นว่างได้หากไม่มีไซส์)</span></legend>
            <details v-if="catalog?.sizes.length" class="size-dropdown" name="accessory-sizes" @keydown.esc="closeSizeDropdown">
              <summary>
                <span>{{ item.sizes.length ? item.sizes.join(', ') : 'ไม่ต้องเลือกไซส์' }}</span>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
              </summary>
              <div class="size-dropdown-options">
                <label v-for="size in catalog.sizes" :key="size"><input v-model="item.sizes" type="checkbox" :value="size">{{ size }}</label>
              </div>
            </details>
            <p v-else class="size-dropdown-empty muted">ยังไม่มีไซส์ในข้อมูลหลัก</p>
          </fieldset>
          <button v-if="!hasRegistrations(distance)" type="button" class="remove-button" @click="confirmRemoveAccessory(distance, item, itemIndex)">นำออก</button>
        </div>
      </template>
    </section>
  </section>
  <ConfirmModal
    :open="confirmDialog.open"
    :title="confirmDialog.title"
    :message="confirmDialog.message"
    confirm-text="ลบรายการ"
    tone="danger"
    @confirm="runConfirm"
    @cancel="confirmDialog.open = false"
  />
</template>

<style scoped>
.age-group-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.age-group-row {
  display: grid;
  grid-template-columns: minmax(160px, 1.4fr) minmax(110px, 0.8fr) minmax(90px, 0.65fr) minmax(90px, 0.65fr) auto;
  gap: 10px;
  align-items: end;
  padding: 10px 0;
  border-bottom: 1px solid var(--border-subtle, #eadfe1);
}

.age-group-row:last-of-type {
  border-bottom: none;
}

@media (max-width: 740px) {
  .age-group-row {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
