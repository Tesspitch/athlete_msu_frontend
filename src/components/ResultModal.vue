<script setup>
defineProps({
  open: Boolean,
  tone: { type: String, default: 'success' }, // 'success' | 'error' | 'warning'
  title: { type: String, default: '' },
  message: { type: String, default: '' },
  bibNumber: { type: String, default: '' },
  closeText: { type: String, default: 'ตกลง' },
  actionText: { type: String, default: '' },
  actionHref: { type: String, default: '' },
})
const emit = defineEmits(['close'])
</script>

<template>
  <Teleport to="body">
    <Transition name="rm-fade">
      <div v-if="open" class="rm-backdrop" role="dialog" aria-modal="true" @click.self="emit('close')">
        <div class="rm-card" :class="'is-' + tone">
          <div class="rm-icon-wrap" aria-hidden="true">
            <svg v-if="tone === 'success'" class="rm-svg" viewBox="0 0 52 52">
              <circle class="rm-circle is-success" cx="26" cy="26" r="24" fill="none" />
              <path class="rm-check" fill="none" d="M15 27.5 22.5 35 37 19" />
            </svg>
            <svg v-else-if="tone === 'error'" class="rm-svg" viewBox="0 0 52 52">
              <circle class="rm-circle is-error" cx="26" cy="26" r="24" fill="none" />
              <path class="rm-cross" fill="none" d="M18 18 34 34M34 18 18 34" />
            </svg>
            <svg v-else class="rm-svg" viewBox="0 0 52 52">
              <circle class="rm-circle is-warning" cx="26" cy="26" r="24" fill="none" />
              <path class="rm-clock" fill="none" d="M26 16v11l7 4" />
            </svg>
          </div>

          <h3>{{ title }}</h3>
          <p v-if="message" class="rm-message">{{ message }}</p>
          <div v-if="bibNumber" class="rm-bib">
            <span>เลขบิบของคุณ</span>
            <strong>{{ bibNumber }}</strong>
          </div>

          <div class="rm-actions">
            <a v-if="actionHref && actionText" :href="actionHref" class="rm-btn rm-btn-outline">{{ actionText }}</a>
            <button type="button" class="rm-btn rm-btn-primary" @click="emit('close')">{{ closeText }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.rm-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(35, 15, 21, 0.56);
  backdrop-filter: blur(2px);
}

.rm-card {
  width: min(100%, 380px);
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: 28px 24px 22px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #ece2e0;
  box-shadow: 0 24px 56px rgba(35, 15, 21, 0.28);
  text-align: center;
}

.rm-icon-wrap {
  width: 64px;
  height: 64px;
  margin-bottom: 4px;
}

.rm-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.rm-circle {
  stroke-width: 3.2;
  stroke-dasharray: 152;
  stroke-dashoffset: 152;
  animation: rm-stroke 0.45s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.rm-circle.is-success { stroke: #16a34a; fill: #f0fdf4; }
.rm-circle.is-error { stroke: #dc2626; fill: #fef2f2; }
.rm-circle.is-warning { stroke: #d97706; fill: #fffbeb; }

.rm-check {
  stroke: #16a34a;
  stroke-width: 3.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 36;
  stroke-dashoffset: 36;
  animation: rm-stroke 0.32s 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.rm-cross {
  stroke: #dc2626;
  stroke-width: 3.6;
  stroke-linecap: round;
  stroke-dasharray: 50;
  stroke-dashoffset: 50;
  animation: rm-stroke 0.32s 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

.rm-clock {
  stroke: #d97706;
  stroke-width: 3.4;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 32;
  stroke-dashoffset: 32;
  animation: rm-stroke 0.32s 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes rm-stroke {
  to { stroke-dashoffset: 0; }
}

.rm-card h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 850;
  color: #271b1d;
}

.rm-message {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.55;
  color: #5b4c4f;
}

.rm-bib {
  margin-top: 2px;
  padding: 8px 18px;
  border-radius: 8px;
  background: #faf5f4;
  border: 1px solid #ece2e0;
  display: grid;
  gap: 1px;
}

.rm-bib span {
  font-size: 11px;
  color: #7e7073;
  font-weight: 600;
}

.rm-bib strong {
  font-size: 22px;
  font-weight: 850;
  letter-spacing: 0.08em;
  color: #c22133;
}

.rm-actions {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  width: 100%;
}

.rm-btn {
  min-height: 38px;
  padding: 7px 18px;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.rm-btn-primary {
  border: 1px solid #230f15;
  background: #230f15;
  color: #ffffff;
}

.rm-btn-primary:hover { background: #3b1c25; }

.rm-btn-outline {
  border: 1px solid #dfd5d3;
  background: #ffffff;
  color: #271b1d;
}

.rm-btn-outline:hover { background: #fbecef; border-color: #ebc2c9; color: #c22133; }

.rm-fade-enter-active,
.rm-fade-leave-active {
  transition: opacity 0.18s ease;
}

.rm-fade-enter-active .rm-card,
.rm-fade-leave-active .rm-card {
  transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.18s ease;
}

.rm-fade-enter-from,
.rm-fade-leave-to {
  opacity: 0;
}

.rm-fade-enter-from .rm-card,
.rm-fade-leave-to .rm-card {
  transform: scale(0.92) translateY(8px);
  opacity: 0;
}
</style>
