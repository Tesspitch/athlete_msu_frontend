<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'เลือกหรือพิมพ์ค้นหา' },
  disabled: Boolean,
  required: Boolean,
  showHint: Boolean,
})
const emit = defineEmits(['update:modelValue', 'change'])

const root = ref(null)
const inputEl = ref(null)
const open = ref(false)
const query = ref('')
const highlighted = ref(0)

const selectedOption = computed(() =>
  props.options.find((opt) => String(opt.id) === String(props.modelValue)) ?? null,
)

const filteredOptions = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return props.options
  return props.options.filter((opt) => {
    const nameMatch = String(opt.name ?? '').toLowerCase().includes(term)
    const hintMatch = opt.postCode ? String(opt.postCode).includes(term) : false
    return nameMatch || hintMatch
  })
})

watch(filteredOptions, () => {
  highlighted.value = 0
})

function openMenu() {
  if (props.disabled) return
  open.value = true
  query.value = ''
  highlighted.value = 0
}

function closeMenu() {
  open.value = false
  query.value = ''
}

function selectOption(opt) {
  emit('update:modelValue', opt.id)
  emit('change', opt)
  closeMenu()
}

function onInputFocus() {
  openMenu()
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    closeMenu()
    inputEl.value?.blur()
  } else if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!open.value) openMenu()
    else if (highlighted.value < filteredOptions.value.length - 1) highlighted.value++
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (highlighted.value > 0) highlighted.value--
  } else if (event.key === 'Enter' && open.value) {
    event.preventDefault()
    const opt = filteredOptions.value[highlighted.value]
    if (opt) selectOption(opt)
  }
}

function onClickOutside(event) {
  if (root.value && !root.value.contains(event.target)) {
    closeMenu()
  }
}

onMounted(() => document.addEventListener('mousedown', onClickOutside))
onBeforeUnmount(() => document.removeEventListener('mousedown', onClickOutside))
</script>

<template>
  <div ref="root" class="ss-root" :class="{ 'is-open': open, 'is-disabled': disabled }">
    <div class="ss-control">
      <input
        ref="inputEl"
        type="text"
        class="ss-input"
        :value="open ? query : (selectedOption?.name || '')"
        :placeholder="open ? (selectedOption?.name || placeholder) : placeholder"
        :disabled="disabled"
        autocomplete="off"
        role="combobox"
        :aria-expanded="open"
        aria-autocomplete="list"
        @focus="onInputFocus"
        @input="query = $event.target.value; open = true"
        @keydown="onKeydown"
      />
      <!-- Hidden required validator -->
      <input
        v-if="required"
        class="ss-validator"
        tabindex="-1"
        aria-hidden="true"
        :value="modelValue"
        required
      />
      <button
        type="button"
        class="ss-chevron"
        tabindex="-1"
        :disabled="disabled"
        aria-hidden="true"
        @click="open ? closeMenu() : (openMenu(), inputEl?.focus())"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>

    <ul v-if="open" class="ss-menu" role="listbox">
      <li
        v-for="(opt, index) in filteredOptions"
        :key="opt.id"
        role="option"
        :aria-selected="String(opt.id) === String(modelValue)"
        class="ss-option"
        :class="{ 'is-selected': String(opt.id) === String(modelValue), 'is-active': index === highlighted }"
        @mouseenter="highlighted = index"
        @mousedown.prevent="selectOption(opt)"
      >
        <span>{{ opt.name }}</span>
        <small v-if="showHint && opt.postCode" class="ss-hint">{{ opt.postCode }}</small>
      </li>
      <li v-if="!filteredOptions.length" class="ss-empty">ไม่พบรายการที่ค้นหา</li>
    </ul>
  </div>
</template>

<style scoped>
.ss-root {
  position: relative;
  width: 100%;
}

.ss-control {
  position: relative;
  display: flex;
  align-items: center;
}

.ss-input {
  width: 100%;
  min-height: 40px;
  padding: 8px 34px 8px 11px;
  border: 1px solid #e4dad8;
  border-radius: 8px;
  background: #ffffff;
  color: #271b1d;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
}

.ss-input:focus {
  border-color: #c22133;
  outline: none;
  box-shadow: 0 0 0 3px #fbecef;
}

.ss-root.is-disabled .ss-input {
  background: #f8f4f3;
  color: #9e9193;
  cursor: not-allowed;
}

.ss-validator {
  position: absolute;
  inset: 0;
  opacity: 0;
  pointer-events: none;
  width: 100%;
  height: 100%;
}

.ss-chevron {
  position: absolute;
  right: 8px;
  display: grid;
  place-items: center;
  border: 0;
  padding: 4px;
  background: transparent;
  color: #7e7073;
  cursor: pointer;
  transition: transform 0.15s ease;
}

.ss-root.is-open .ss-chevron {
  transform: rotate(180deg);
}

.ss-menu {
  position: absolute;
  z-index: 40;
  inset-inline: 0;
  top: calc(100% + 4px);
  max-height: 230px;
  overflow-y: auto;
  margin: 0;
  padding: 4px;
  list-style: none;
  border: 1px solid #e4dad8;
  border-radius: 10px;
  background: #ffffff;
  box-shadow: 0 10px 26px rgba(35, 15, 21, 0.14);
}

.ss-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 7px;
  font-size: 13px;
  color: #271b1d;
  cursor: pointer;
}

.ss-option.is-active {
  background: #f9f1f2;
}

.ss-option.is-selected {
  background: #fbecef;
  color: #c22133;
  font-weight: 700;
}

.ss-hint {
  color: #8c7d80;
  font-size: 11px;
  font-weight: 500;
}

.ss-empty {
  padding: 12px 10px;
  text-align: center;
  color: #8c7d80;
  font-size: 12px;
}
</style>
