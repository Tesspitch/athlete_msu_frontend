<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  placeholder: { type: String, default: 'เลือกวันที่' },
  withTime: Boolean,
  defaultTime: { type: String, default: '' },
  required: Boolean,
  disabled: Boolean,
})
const emit = defineEmits(['update:modelValue'])

const thaiMonths = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]
const thaiMonthsShort = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
const weekdays = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส']
const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const minutes = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'))

const root = ref(null)
const open = ref(false)
const today = new Date()
const currentYear = today.getFullYear()
const years = Array.from({ length: 115 }, (_, i) => currentYear + 5 - i)

function pad2(n) {
  return String(n).padStart(2, '0')
}

function parseIso(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value || '')
  if (!match) return null
  return {
    y: Number(match[1]),
    m: Number(match[2]) - 1,
    d: Number(match[3]),
    hh: match[4] ?? null,
    mm: match[5] ?? null,
  }
}

function defaultHourMinute() {
  const m = /^(\d{2}):(\d{2})$/.exec(props.defaultTime || '')
  if (m) return { hh: m[1], mm: m[2] }
  const now = new Date()
  return { hh: pad2(now.getHours()), mm: pad2(now.getMinutes()) }
}

function formatModel(y, m, d, hh, mm) {
  const datePart = `${String(y).padStart(4, '0')}-${pad2(m + 1)}-${pad2(d)}`
  if (!props.withTime) return datePart
  const def = defaultHourMinute()
  return `${datePart}T${hh ?? def.hh}:${mm ?? def.mm}`
}

const selected = computed(() => parseIso(props.modelValue))
const viewYear = ref(selected.value?.y ?? currentYear)
const viewMonth = ref(selected.value?.m ?? today.getMonth())
const timeHour = ref(selected.value?.hh ?? defaultHourMinute().hh)
const timeMinute = ref(selected.value?.mm ?? defaultHourMinute().mm)

watch(
  () => props.modelValue,
  (val) => {
    const parsed = parseIso(val)
    if (parsed) {
      viewYear.value = parsed.y
      viewMonth.value = parsed.m
      if (parsed.hh != null) timeHour.value = parsed.hh
      if (parsed.mm != null) timeMinute.value = parsed.mm
    }
  },
)

const displayText = computed(() => {
  if (!selected.value) return ''
  const { y, m, d, hh, mm } = selected.value
  const dateText = `${d} ${thaiMonthsShort[m]} ${y + 543}`
  if (!props.withTime) return dateText
  const def = defaultHourMinute()
  return `${dateText} · ${hh ?? def.hh}:${mm ?? def.mm} น.`
})

const calendarDays = computed(() => {
  const firstDay = new Date(viewYear.value, viewMonth.value, 1).getDay()
  const daysInMonth = new Date(viewYear.value, viewMonth.value + 1, 0).getDate()
  const prevMonthDays = new Date(viewYear.value, viewMonth.value, 0).getDate()
  const cells = []

  for (let i = firstDay - 1; i >= 0; i--) {
    const d = prevMonthDays - i
    const prevDate = new Date(viewYear.value, viewMonth.value - 1, d)
    cells.push({ y: prevDate.getFullYear(), m: prevDate.getMonth(), d, outside: true })
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ y: viewYear.value, m: viewMonth.value, d, outside: false })
  }
  let nextDay = 1
  while (cells.length < 42) {
    const nextDate = new Date(viewYear.value, viewMonth.value + 1, nextDay++)
    cells.push({ y: nextDate.getFullYear(), m: nextDate.getMonth(), d: nextDate.getDate(), outside: true })
  }
  return cells
})

function isSelected(cell) {
  return selected.value && selected.value.y === cell.y && selected.value.m === cell.m && selected.value.d === cell.d
}

function isToday(cell) {
  return cell.y === today.getFullYear() && cell.m === today.getMonth() && cell.d === today.getDate()
}

function toggle() {
  if (props.disabled) return
  if (!open.value) {
    if (selected.value) {
      viewYear.value = selected.value.y
      viewMonth.value = selected.value.m
      if (selected.value.hh != null) timeHour.value = selected.value.hh
      if (selected.value.mm != null) timeMinute.value = selected.value.mm
    } else {
      const now = new Date()
      viewYear.value = now.getFullYear()
      viewMonth.value = now.getMonth()
      const def = defaultHourMinute()
      timeHour.value = def.hh
      timeMinute.value = def.mm
    }
  }
  open.value = !open.value
}

function pick(cell) {
  emit('update:modelValue', formatModel(cell.y, cell.m, cell.d, timeHour.value, timeMinute.value))
  if (!props.withTime) open.value = false
}

function onTimeChange() {
  if (!props.withTime) return
  const base = selected.value ?? {
    y: today.getFullYear(),
    m: today.getMonth(),
    d: today.getDate(),
  }
  emit('update:modelValue', formatModel(base.y, base.m, base.d, timeHour.value, timeMinute.value))
}

function prevMonth() {
  if (viewMonth.value === 0) {
    viewMonth.value = 11
    viewYear.value -= 1
  } else {
    viewMonth.value -= 1
  }
}

function nextMonth() {
  if (viewMonth.value === 11) {
    viewMonth.value = 0
    viewYear.value += 1
  } else {
    viewMonth.value += 1
  }
}

function pickToday() {
  const now = new Date()
  viewYear.value = now.getFullYear()
  viewMonth.value = now.getMonth()
  const def = props.withTime ? { hh: pad2(now.getHours()), mm: pad2(now.getMinutes()) } : { hh: null, mm: null }
  if (props.withTime) {
    timeHour.value = def.hh
    timeMinute.value = def.mm
  }
  emit('update:modelValue', formatModel(now.getFullYear(), now.getMonth(), now.getDate(), def.hh, def.mm))
  if (!props.withTime) open.value = false
}

function clearValue() {
  emit('update:modelValue', '')
  open.value = false
}

function onKeydown(event) {
  if (event.key === 'Escape' && open.value) open.value = false
}

function onClickOutside(event) {
  if (root.value && !root.value.contains(event.target)) open.value = false
}

onMounted(() => {
  document.addEventListener('mousedown', onClickOutside)
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onClickOutside)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="tdp-root" :class="{ 'is-open': open }">
    <button
      type="button"
      class="tdp-trigger"
      :class="{ 'is-placeholder': !displayText }"
      :disabled="disabled"
      :aria-expanded="open"
      @click="toggle"
    >
      <span>{{ displayText || placeholder }}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true">
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    </button>
    <input v-if="required" class="tdp-validator" tabindex="-1" aria-hidden="true" :value="modelValue" required />

    <div v-if="open" class="tdp-popover" role="dialog" aria-label="เลือกวันที่">
      <div class="tdp-head">
        <button type="button" class="tdp-nav" aria-label="เดือนก่อนหน้า" @click="prevMonth">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m15 18-6-6 6-6" /></svg>
        </button>
        <div class="tdp-selectors">
          <select v-model.number="viewMonth" aria-label="เดือน">
            <option v-for="(label, idx) in thaiMonths" :key="label" :value="idx">{{ label }}</option>
          </select>
          <select v-model.number="viewYear" aria-label="ปี พ.ศ.">
            <option v-for="year in years" :key="year" :value="year">{{ year + 543 }}</option>
          </select>
        </div>
        <button type="button" class="tdp-nav" aria-label="เดือนถัดไป" @click="nextMonth">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m9 18 6-6-6-6" /></svg>
        </button>
      </div>

      <div class="tdp-weekdays" aria-hidden="true">
        <span v-for="day in weekdays" :key="day">{{ day }}</span>
      </div>

      <div class="tdp-grid">
        <button
          v-for="cell in calendarDays"
          :key="`${cell.y}-${cell.m}-${cell.d}`"
          type="button"
          class="tdp-day"
          :class="{ 'is-outside': cell.outside, 'is-today': isToday(cell), 'is-selected': isSelected(cell) }"
          @click="pick(cell)"
        >
          {{ cell.d }}
        </button>
      </div>

      <div v-if="withTime" class="tdp-time-row">
        <span class="tdp-time-label">เวลา</span>
        <div class="tdp-time-inputs">
          <select v-model="timeHour" aria-label="ชั่วโมง" @change="onTimeChange">
            <option v-for="h in hours" :key="h" :value="h">{{ h }}</option>
          </select>
          <span class="tdp-time-sep">:</span>
          <select v-model="timeMinute" aria-label="นาที" @change="onTimeChange">
            <option v-for="m in minutes" :key="m" :value="m">{{ m }}</option>
          </select>
          <span class="tdp-time-unit">น.</span>
        </div>
      </div>

      <div class="tdp-footer">
        <button type="button" class="tdp-link" @click="clearValue">ล้างค่า</button>
        <div class="tdp-footer-right">
          <button type="button" class="tdp-link is-primary" @click="pickToday">วันนี้</button>
          <button v-if="withTime" type="button" class="tdp-done-btn" @click="open = false">ตกลง</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tdp-root {
  position: relative;
  width: 100%;
}

.tdp-trigger {
  width: 100%;
  min-height: 40px;
  padding: 8px 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  border: 1px solid #e4dad8;
  border-radius: 8px;
  background: #ffffff;
  color: #271b1d;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.tdp-trigger.is-placeholder {
  color: #8c7d80;
}

.tdp-root.is-open .tdp-trigger,
.tdp-trigger:focus {
  border-color: #c22133;
  outline: none;
  box-shadow: 0 0 0 3px #fbecef;
}

.tdp-trigger svg {
  flex: none;
  color: #7e7073;
}

.tdp-validator {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  width: 100%;
  height: 100%;
}

.tdp-popover {
  position: absolute;
  z-index: 50;
  top: calc(100% + 6px);
  left: 0;
  width: 296px;
  max-width: calc(100vw - 40px);
  padding: 14px;
  border: 1px solid #ece2e0;
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 14px 34px rgba(35, 15, 21, 0.16);
}

.tdp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 12px;
}

.tdp-selectors {
  display: flex;
  align-items: center;
  gap: 6px;
}

.tdp-selectors select {
  min-height: 32px;
  padding: 2px 6px;
  border: 1px solid #e7dddb;
  border-radius: 7px;
  background: #fbf8f7;
  color: #271b1d;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.tdp-selectors select:focus {
  border-color: #c22133;
  outline: none;
}

.tdp-nav {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid #ece2e0;
  border-radius: 7px;
  background: #ffffff;
  color: #4f4144;
  cursor: pointer;
}

.tdp-nav:hover {
  background: #fbecef;
  border-color: #ebc2c9;
  color: #c22133;
}

.tdp-weekdays,
.tdp-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
  text-align: center;
}

.tdp-weekdays {
  margin-bottom: 6px;
  font-size: 11px;
  font-weight: 700;
  color: #8c7d80;
}

.tdp-day {
  height: 34px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: #271b1d;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.tdp-day:hover {
  background: #f8eff0;
}

.tdp-day.is-outside {
  color: #b8acae;
  font-weight: 500;
}

.tdp-day.is-today {
  border-color: #e8b3bd;
  color: #c22133;
  font-weight: 700;
}

.tdp-day.is-selected {
  background: #c22133;
  border-color: #c22133;
  color: #ffffff;
  font-weight: 700;
}

.tdp-time-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #f0e8e6;
}

.tdp-time-label {
  font-size: 12px;
  font-weight: 700;
  color: #5d4c4f;
}

.tdp-time-inputs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.tdp-time-inputs select {
  min-height: 32px;
  padding: 2px 6px;
  border: 1px solid #e7dddb;
  border-radius: 7px;
  background: #fbf8f7;
  color: #271b1d;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}

.tdp-time-inputs select:focus {
  border-color: #c22133;
  outline: none;
}

.tdp-time-sep {
  font-weight: 800;
  color: #5d4c4f;
}

.tdp-time-unit {
  margin-left: 2px;
  font-size: 12px;
  font-weight: 600;
  color: #7e7073;
}

.tdp-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #f0e8e6;
}

.tdp-footer-right {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tdp-done-btn {
  border: 0;
  padding: 5px 12px;
  border-radius: 7px;
  background: #c22133;
  color: #ffffff;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.tdp-done-btn:hover {
  background: #a4192a;
}

.tdp-link {
  border: 0;
  padding: 4px 8px;
  border-radius: 6px;
  background: transparent;
  color: #7e7073;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.tdp-link:hover {
  background: #f7f2f1;
  color: #271b1d;
}

.tdp-link.is-primary {
  color: #c22133;
}

.tdp-link.is-primary:hover {
  background: #fbecef;
}
</style>
