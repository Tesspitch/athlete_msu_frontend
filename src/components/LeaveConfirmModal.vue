<script setup>
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  open: Boolean,
  title: { type: String, default: 'ต้องการออกจากหน้านี้หรือไม่?' },
  message: {
    type: String,
    default: 'คุณมีข้อมูลที่กรอกไว้แต่ยังไม่ได้บันทึก หากออกตอนนี้ข้อมูลที่ยังไม่ได้บันทึกอาจสูญหาย',
  },
  showSaveDraft: { type: Boolean, default: true },
  saveDraftText: { type: String, default: 'บันทึกฉบับร่าง' },
  stayText: { type: String, default: 'ไม่' },
  leaveText: { type: String, default: 'ใช่, ออกจากหน้านี้' },
  savingDraft: Boolean,
})

const emit = defineEmits(['stay', 'leave', 'save-draft'])

function onKeydown(event) {
  if (event.key === 'Escape' && props.open && !props.savingDraft) emit('stay')
}

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) window.addEventListener('keydown', onKeydown)
    else window.removeEventListener('keydown', onKeydown)
  },
  { immediate: true },
)

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="lm">
      <div
        v-if="open"
        class="lm-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lm-title"
        @click.self="!savingDraft && emit('stay')"
      >
        <div class="lm-card">
          <div class="lm-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4M12 16h.01" />
            </svg>
          </div>
          <h3 id="lm-title">{{ title }}</h3>
          <p class="lm-msg">{{ message }}</p>
          <div class="lm-actions">
            <button
              v-if="showSaveDraft"
              type="button"
              class="lm-btn is-draft"
              :disabled="savingDraft"
              @click="emit('save-draft')"
            >
              {{ savingDraft ? 'กำลังบันทึก…' : saveDraftText }}
            </button>
            <div class="lm-row">
              <button type="button" class="lm-btn is-stay" :disabled="savingDraft" @click="emit('stay')">
                {{ stayText }}
              </button>
              <button type="button" class="lm-btn is-leave" :disabled="savingDraft" @click="emit('leave')">
                {{ leaveText }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(24, 10, 14, 0.56);
  backdrop-filter: blur(3px);
}

.lm-card {
  width: min(100%, 400px);
  padding: 26px 24px 22px;
  border-radius: 14px;
  background: #ffffff;
  color: #271b1d;
  text-align: center;
  box-shadow: 0 24px 56px rgba(24, 10, 14, 0.28);
}

.lm-icon {
  width: 50px;
  height: 50px;
  margin: 0 auto 14px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
}

.lm-card h3 {
  margin: 0;
  font-size: 18px;
  font-weight: 800;
  color: #271b1d;
}

.lm-msg {
  margin: 8px 0 20px;
  font-size: 13.5px;
  line-height: 1.55;
  color: #5d4c4f;
}

.lm-actions {
  display: grid;
  gap: 8px;
}

.lm-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.lm-btn {
  min-height: 40px;
  padding: 8px 14px;
  border-radius: 8px;
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
}

.lm-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.lm-btn.is-draft {
  border: 0;
  background: #c22133;
  color: #ffffff;
}

.lm-btn.is-draft:hover:not(:disabled) {
  background: #a4192a;
}

.lm-btn.is-stay {
  border: 1px solid #dfd3d5;
  background: #ffffff;
  color: #271b1d;
}

.lm-btn.is-stay:hover:not(:disabled) {
  background: #f7f2f1;
}

.lm-btn.is-leave {
  border: 1px solid #f3c4c0;
  background: #fef3f2;
  color: #b42318;
}

.lm-btn.is-leave:hover:not(:disabled) {
  background: #fee4e2;
  border-color: #e6958e;
}

.lm-enter-active,
.lm-leave-active {
  transition: opacity 0.18s ease;
}

.lm-enter-active .lm-card,
.lm-leave-active .lm-card {
  transition: transform 0.18s ease, opacity 0.18s ease;
}

.lm-enter-from,
.lm-leave-to {
  opacity: 0;
}

.lm-enter-from .lm-card,
.lm-leave-to .lm-card {
  transform: translateY(8px) scale(0.97);
}
</style>
