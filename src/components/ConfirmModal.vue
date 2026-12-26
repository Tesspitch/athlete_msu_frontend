<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  open: Boolean,
  title: { type: String, required: true },
  message: { type: String, default: '' },
  confirmText: { type: String, default: 'ยืนยัน' },
  cancelText: { type: String, default: 'ยกเลิก' },
  tone: { type: String, default: 'danger' },
})
const emit = defineEmits(['confirm', 'cancel'])
const confirmButton = ref(null)

function onKeydown(event) {
  if (event.key === 'Escape' && props.open) emit('cancel')
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      window.addEventListener('keydown', onKeydown)
      await nextTick()
      confirmButton.value?.focus()
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm-fade">
      <div v-if="open" class="confirm-backdrop" role="presentation" @click.self="emit('cancel')">
        <div
          class="confirm-dialog"
          :class="`is-${tone}`"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
          :aria-describedby="message ? 'confirm-desc' : undefined"
        >
          <button type="button" class="confirm-close" aria-label="ปิดหน้าต่าง" @click="emit('cancel')">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>

          <div class="confirm-icon-wrap" aria-hidden="true">
            <div class="confirm-icon" :class="`is-${tone}`">
              <svg v-if="tone === 'danger'" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 9v4M12 17h.01" />
                <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
              </svg>
              <svg v-else width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="m8.8 12.2 2.2 2.2 4.4-4.8" />
              </svg>
            </div>
          </div>

          <div class="confirm-copy">
            <h2 id="confirm-title">{{ title }}</h2>
            <p v-if="message" id="confirm-desc">{{ message }}</p>
          </div>

          <div class="confirm-actions">
            <button type="button" class="confirm-btn-cancel" @click="emit('cancel')">{{ cancelText }}</button>
            <button ref="confirmButton" type="button" class="confirm-btn-ok" :class="`is-${tone}`" @click="emit('confirm')">{{ confirmText }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(29, 12, 17, 0.56);
  backdrop-filter: blur(4px);
}

.confirm-dialog {
  position: relative;
  width: min(100%, 400px);
  display: grid;
  gap: 18px;
  padding: 30px 26px 24px;
  border-radius: 18px;
  background: #ffffff;
  border: 1px solid #efe6e4;
  box-shadow: 0 28px 70px rgba(29, 12, 17, 0.28), 0 4px 14px rgba(29, 12, 17, 0.08);
  text-align: center;
  overflow: hidden;
}

.confirm-dialog::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 4px;
}

.confirm-dialog.is-danger::before {
  background: linear-gradient(90deg, #c22133, #e04f5f);
}

.confirm-dialog.is-primary::before {
  background: linear-gradient(90deg, #15803d, #22c55e);
}

.confirm-close {
  position: absolute;
  top: 14px;
  right: 14px;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #9b8c8f;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.confirm-close:hover {
  background: #f6efee;
  color: #271b1d;
}

.confirm-icon-wrap {
  display: grid;
  place-items: center;
}

.confirm-icon {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: 999px;
}

.confirm-icon.is-danger {
  background: #fce9ed;
  color: #c22133;
  box-shadow: 0 0 0 7px #fdf3f5;
}

.confirm-icon.is-primary {
  background: #e6f7ec;
  color: #15803d;
  box-shadow: 0 0 0 7px #f1fbf4;
}

.confirm-copy {
  display: grid;
  gap: 8px;
}

.confirm-copy h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 850;
  color: #271b1d;
  line-height: 1.3;
  letter-spacing: -0.01em;
}

.confirm-copy p {
  margin: 0 auto;
  max-width: 310px;
  font-size: 13.5px;
  color: #6b5c5f;
  line-height: 1.65;
}

.confirm-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 6px;
}

.confirm-btn-cancel,
.confirm-btn-ok {
  min-height: 44px;
  padding: 10px 16px;
  border-radius: 10px;
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.1s ease, box-shadow 0.15s ease;
}

.confirm-btn-cancel:active,
.confirm-btn-ok:active {
  transform: translateY(1px);
}

.confirm-btn-cancel {
  border: 1px solid #e2d8d6;
  background: #ffffff;
  color: #3d2e31;
}

.confirm-btn-cancel:hover {
  background: #f8f3f2;
  border-color: #d4c6c4;
}

.confirm-btn-ok {
  border: 1px solid transparent;
  color: #ffffff;
}

.confirm-btn-ok.is-danger {
  background: #c22133;
  box-shadow: 0 4px 12px rgba(194, 33, 51, 0.28);
}

.confirm-btn-ok.is-danger:hover {
  background: #a4192a;
}

.confirm-btn-ok.is-primary {
  background: #15803d;
  box-shadow: 0 4px 12px rgba(21, 128, 61, 0.26);
}

.confirm-btn-ok.is-primary:hover {
  background: #166534;
}

.confirm-fade-enter-active,
.confirm-fade-leave-active {
  transition: opacity 0.18s ease;
}

.confirm-fade-enter-active .confirm-dialog,
.confirm-fade-leave-active .confirm-dialog {
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.confirm-fade-enter-from,
.confirm-fade-leave-to {
  opacity: 0;
}

.confirm-fade-enter-from .confirm-dialog,
.confirm-fade-leave-to .confirm-dialog {
  opacity: 0;
  transform: translateY(8px) scale(0.96);
}
</style>
