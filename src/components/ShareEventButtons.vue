<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  url: { type: String, required: true },
  title: { type: String, default: '' },
  compact: Boolean,
})

const copied = ref(false)
let copyTimer = null

const isNativeShareAvailable = typeof navigator !== 'undefined' && typeof navigator.share === 'function'

const absoluteUrl = computed(() => {
  if (!props.url) return ''
  if (/^https?:\/\//i.test(props.url)) return props.url
  return `${location.origin}${props.url.startsWith('/') ? '' : '/'}${props.url}`
})

const facebookShareUrl = computed(() =>
  `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(absoluteUrl.value)}`,
)

const lineShareUrl = computed(() =>
  `https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(absoluteUrl.value)}`,
)

async function copyLink() {
  if (!absoluteUrl.value) return
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(absoluteUrl.value)
    } else {
      const ta = document.createElement('textarea')
      ta.value = absoluteUrl.value
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
    copied.value = true
    if (copyTimer) window.clearTimeout(copyTimer)
    copyTimer = window.setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    copied.value = false
  }
}

async function nativeShare() {
  if (!isNativeShareAvailable || !absoluteUrl.value) return
  try {
    await navigator.share({
      title: props.title || 'กิจกรรมวิ่ง ชมรมกรีฑา มมส.',
      text: props.title ? `ชวนไปวิ่งงาน ${props.title}` : 'ชวนไปร่วมกิจกรรมวิ่งจากชมรมกรีฑา มมส.',
      url: absoluteUrl.value,
    })
  } catch {
    // User cancelled share sheet
  }
}

onBeforeUnmount(() => {
  if (copyTimer) window.clearTimeout(copyTimer)
})
</script>

<template>
  <div class="seb-wrap" :class="{ 'is-compact': compact }" role="group" aria-label="แชร์กิจกรรม">
    <span class="seb-label">แชร์กิจกรรม</span>
    <div class="seb-actions">
      <button type="button" class="seb-btn" :class="{ 'is-copied': copied }" @click="copyLink">
        <AppIcon v-if="copied" name="check" :size="14" />
        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <span>{{ copied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์' }}</span>
      </button>

      <a :href="facebookShareUrl" target="_blank" rel="noopener noreferrer" class="seb-btn is-fb">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5Z" />
        </svg>
        <span>Facebook</span>
      </a>

      <a :href="lineShareUrl" target="_blank" rel="noopener noreferrer" class="seb-btn is-line">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 3C6.48 3 2 6.58 2 11c0 3.96 3.55 7.26 8.35 7.89.33.07.77.22.88.5.1.26.07.67.03.93l-.14.84c-.04.26-.2 1.02.9.56 1.1-.46 5.95-3.51 8.12-6.01C21.6 14.08 22 12.59 22 11c0-4.42-4.48-8-10-8Z" />
        </svg>
        <span>LINE</span>
      </a>

      <button v-if="isNativeShareAvailable" type="button" class="seb-btn" @click="nativeShare">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
        </svg>
        <span>เพิ่มเติม</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.seb-wrap {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  padding: 10px 12px;
  border: 1px solid #ece2e0;
  border-radius: 8px;
  background: #fdfbfb;
}

.seb-wrap.is-compact {
  padding: 8px 10px;
}

.seb-label {
  font-size: 12px;
  font-weight: 800;
  color: #5d4c4f;
}

.seb-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.seb-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 5px 11px;
  border: 1px solid #dfd3d5;
  border-radius: 6px;
  background: #ffffff;
  color: #271b1d;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.seb-btn:hover {
  background: #f7f2f1;
}

.seb-btn.is-copied {
  border-color: #16794a;
  background: #e8f8ee;
  color: #16794a;
}

.seb-btn.is-fb {
  border-color: #1877f2;
  background: #1877f2;
  color: #ffffff;
}

.seb-btn.is-fb:hover {
  background: #1465d1;
  border-color: #1465d1;
}

.seb-btn.is-line {
  border-color: #06c755;
  background: #06c755;
  color: #ffffff;
}

.seb-btn.is-line:hover {
  background: #05a848;
  border-color: #05a848;
}
</style>
