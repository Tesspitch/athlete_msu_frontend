<script setup>
import { onMounted, ref } from 'vue'

const storageKey = 'ath_msu_cookie_consent'
const visible = ref(false)

onMounted(() => {
  try {
    if (!localStorage.getItem(storageKey)) {
      visible.value = true
    }
  } catch {
    visible.value = true
  }
})

function accept() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ accepted: true, at: new Date().toISOString() }))
  } catch {}
  visible.value = false
}
</script>

<template>
  <Transition name="cookie-slide">
    <aside v-if="visible" class="cookie-banner" role="region" aria-label="การแจ้งเตือนการใช้คุกกี้">
      <div class="cookie-icon" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5Z" />
          <path d="M8.5 8.5v.01M16 15.5v.01M12 12v.01M11 17v.01M7 14v.01" />
        </svg>
      </div>
      <div class="cookie-copy">
        <strong>การใช้งานคุกกี้</strong>
        <p>เว็บไซต์นี้ใช้คุกกี้ที่จำเป็น (HttpOnly Session) เพื่อรักษาสถานะการเข้าสู่ระบบและความปลอดภัยของบัญชีคุณ</p>
      </div>
      <div class="cookie-actions">
        <button type="button" class="cookie-accept" @click="accept">ยอมรับ</button>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
.cookie-banner {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 900;
  width: min(calc(100vw - 32px), 380px);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 12px 14px;
  padding: 16px 18px;
  border-radius: 14px;
  background: #230f15;
  color: #ffffff;
  border: 1px solid #4a2630;
  box-shadow: 0 16px 40px rgba(20, 8, 12, 0.34);
}

.cookie-icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(194, 33, 51, 0.24);
  color: #ffc4cf;
}

.cookie-copy {
  display: grid;
  gap: 3px;
}

.cookie-copy strong {
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.3;
}

.cookie-copy p {
  margin: 0;
  font-size: 12px;
  line-height: 1.55;
  color: #e2cfd3;
}

.cookie-actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.cookie-accept {
  min-height: 34px;
  padding: 6px 16px;
  border: 0;
  border-radius: 8px;
  background: #c22133;
  color: #ffffff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.cookie-accept:hover {
  background: #a4192a;
}

.cookie-slide-enter-active,
.cookie-slide-leave-active {
  transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
}

.cookie-slide-enter-from,
.cookie-slide-leave-to {
  opacity: 0;
  transform: translateY(14px);
}
</style>
