<script setup>
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  lat: { type: [String, Number], default: null },
  long: { type: [String, Number], default: null },
  locationName: { type: String, default: '' },
})

const coords = computed(() => {
  if (props.lat === null || props.lat === undefined || props.lat === '') return null
  if (props.long === null || props.long === undefined || props.long === '') return null
  const latNum = Number(props.lat)
  const longNum = Number(props.long)
  if (!Number.isFinite(latNum) || !Number.isFinite(longNum)) return null
  if (Math.abs(latNum) > 90 || Math.abs(longNum) > 180) return null
  return { lat: latNum, long: longNum, text: `${latNum}, ${longNum}` }
})

const embedUrl = computed(() => {
  if (!coords.value) return ''
  const q = encodeURIComponent(`${coords.value.lat},${coords.value.long}`)
  return `https://maps.google.com/maps?q=${q}&hl=th&z=16&output=embed`
})

const openUrl = computed(() => {
  if (!coords.value) return ''
  const q = encodeURIComponent(`${coords.value.lat},${coords.value.long}`)
  return `https://www.google.com/maps/search/?api=1&query=${q}`
})
</script>

<template>
  <div v-if="coords" class="emc-card">
    <div class="emc-head">
      <div class="emc-title-wrap">
        <span class="emc-pin" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
            <circle cx="12" cy="10" r="3" />
          </svg>
        </span>
        <div>
          <span class="emc-label">แผนที่สถานที่จัดงาน</span>
          <p class="emc-sub">{{ locationName || 'พิกัดงาน' }} · <span>{{ coords.text }}</span></p>
        </div>
      </div>
      <a :href="openUrl" target="_blank" rel="noopener noreferrer" class="emc-open-link">
        เปิดใน Google Maps <AppIcon name="arrow-up-right" :size="13" />
      </a>
    </div>
    <div class="emc-frame-wrap">
      <iframe
        :src="embedUrl"
        :title="`แผนที่ ${locationName || 'สถานที่จัดงาน'}`"
        loading="lazy"
        referrerpolicy="no-referrer-when-downgrade"
        allowfullscreen
      ></iframe>
    </div>
  </div>
</template>

<style scoped>
.emc-card {
  display: grid;
  gap: 10px;
  padding: 12px;
  border: 1px solid #ece2e0;
  border-radius: 8px;
  background: #fdfbfb;
}

.emc-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.emc-title-wrap {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.emc-pin {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: #fbecef;
  color: #c22133;
}

.emc-label {
  display: block;
  font-size: 12px;
  font-weight: 800;
  color: #271b1d;
}

.emc-sub {
  margin: 1px 0 0;
  font-size: 11.5px;
  color: #6b5b5e;
}

.emc-sub span {
  font-variant-numeric: tabular-nums;
}

.emc-open-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 11px;
  border: 1px solid #e4d4d7;
  border-radius: 6px;
  background: #ffffff;
  color: #c22133;
  font-size: 12px;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
}

.emc-open-link:hover {
  background: #fbecef;
  border-color: #d9a7b1;
}

.emc-frame-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  min-height: 240px;
  max-height: 360px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid #e6dad8;
  background: #f3eceb;
}

.emc-frame-wrap iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
