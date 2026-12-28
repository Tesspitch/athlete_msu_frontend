<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { baseUrl } from '../account/authClient.js'
import { apiUrl } from '../config/api.js'
import AppIcon from './AppIcon.vue'

const props = defineProps({ section: { type: Object, required: true } })

const endpoint = apiUrl(import.meta.env.VITE_EVENTS_API_URL?.trim() || '/api/v1/events')
const fallbackCover = baseUrl + 'mock/images/banner-track.jpg'
const events = ref([])
const status = ref('loading')

const items = computed(() => events.value)

const featuredItem = computed(() => {
  return items.value.find((item) => item.status === 'PUBLISHED') ?? items.value[0] ?? null
})

const otherItems = computed(() => {
  const featuredId = featuredItem.value?.id
  return items.value.filter((item) => item.id !== featuredId).slice(0, 3)
})

function formatThaiDate(value) {
  if (!value) return 'ยังไม่กำหนด'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

function distanceSummary(event) {
  if (!event?.distances?.length) return ''
  return event.distances.map((d) => d.name).filter(Boolean).join(' / ')
}

function regisWindowText(event) {
  if (!event?.registrationStartsAt) return ''
  const start = formatThaiDate(event.registrationStartsAt)
  if (!event.registrationEndsAt) return `เปิดรับสมัคร ${start} เป็นต้นไป`
  return `เปิดรับสมัคร ${start} – ${formatThaiDate(event.registrationEndsAt)}`
}

function allDistancesFull(event) {
  return Boolean(event?.distances?.length) && event.distances.every(
    (d) => d.capacity != null && Number(d.registeredCount || 0) >= Number(d.capacity),
  )
}

function statusLabel(event) {
  if (event.status === 'COMPLETED') return 'จบกิจกรรม'
  if (event.registrationState === 'UPCOMING') return 'ยังไม่เปิดรับสมัคร'
  if (!event.registrationOpen || event.registrationState === 'CLOSED') return 'ปิดรับสมัครแล้ว'
  if (allDistancesFull(event)) return 'เต็มโควตาแล้ว'
  return 'เปิดรับสมัคร'
}

function statusBadgeClass(event) {
  if (event.status === 'COMPLETED') return 'is-muted'
  if (event.registrationState === 'UPCOMING') return 'is-amber'
  if (!event.registrationOpen || event.registrationState === 'CLOSED' || allDistancesFull(event)) return 'is-muted'
  return 'is-open'
}

function registerUrl(event) {
  return `${baseUrl}register/?event=${encodeURIComponent(event.id)}`
}

function coverSrc(event) {
  return event?.coverImage ? apiUrl(event.coverImage) : fallbackCover
}

function onCoverError(e) {
  if (e.target.src !== location.origin + fallbackCover) {
    e.target.src = fallbackCover
  }
}

let request

onMounted(async () => {
  if (!endpoint) {
    status.value = 'empty'
    return
  }

  request = new AbortController()
  try {
    const response = await fetch(endpoint, { signal: request.signal })
    if (!response.ok) throw new Error('Unable to load events')

    const result = await response.json()
    if (!Array.isArray(result.items) || !result.items.every((item) =>
      typeof item?.id === 'string'
      && typeof item.title === 'string'
      && typeof item.startsAt === 'string'
      && Number.isFinite(Date.parse(item.startsAt))
      && (item.description == null || typeof item.description === 'string'),
    )) {
      throw new Error('Invalid events payload')
    }

    events.value = result.items
    status.value = events.value.length ? 'live' : 'empty'
  } catch {
    if (!request.signal.aborted) status.value = 'empty'
  }
})

onBeforeUnmount(() => request?.abort())
</script>

<template>
  <div class="home-events-block">
    <p v-if="status === 'loading'" class="events-note" role="status">กำลังโหลดกิจกรรม…</p>
    <div v-else-if="status === 'empty'" class="he-empty-card" role="status">
      <div class="he-empty-icon" aria-hidden="true">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="18" height="17" rx="2" />
          <path d="M16 2v4M8 2v4M3 10h18" />
          <path d="M9 15h6" />
        </svg>
      </div>
      <h3>ยังไม่มีกิจกรรมที่เปิดรับสมัครในขณะนี้</h3>
      <p>รอติดตามกิจกรรมงานวิ่งและการแข่งขันรอบถัดไปจากชมรมกรีฑา มมส. ได้เร็วๆ นี้</p>
      <a :href="baseUrl + 'events/'" class="he-empty-cta">ไปหน้ากิจกรรมทั้งหมด <AppIcon name="arrow-right" :size="15" /></a>
    </div>
    <template v-else>
      <div class="home-events-toolbar">
        <span class="events-note">คัดสรรงานวิ่งล่าสุดจากชมรมกรีฑา มมส.</span>
        <a :href="baseUrl + 'events/'" class="home-events-all">ดูกิจกรรมทั้งหมด <AppIcon name="arrow-right" :size="15" /></a>
      </div>

      <article v-if="featuredItem" class="he-featured is-clickable">
        <div class="he-featured-media">
          <img :src="coverSrc(featuredItem)" :alt="featuredItem.title" @error="onCoverError" />
        </div>
        <div class="he-featured-body">
          <div class="he-badges">
            <span class="he-badge" :class="statusBadgeClass(featuredItem)">{{ statusLabel(featuredItem) }}</span>
            <span class="he-badge is-rose">วิ่งถนน</span>
          </div>
          <h3>{{ featuredItem.title }}</h3>
          <p class="he-meta">
            <strong>{{ formatThaiDate(featuredItem.startsAt) }}</strong>
            <span v-if="featuredItem.location || featuredItem.description"> · {{ featuredItem.location || featuredItem.description }}</span>
          </p>
          <p v-if="distanceSummary(featuredItem) || regisWindowText(featuredItem)" class="he-sub">
            <span v-if="distanceSummary(featuredItem)">{{ distanceSummary(featuredItem) }}</span>
            <span v-if="distanceSummary(featuredItem) && regisWindowText(featuredItem)"> · </span>
            <span>{{ regisWindowText(featuredItem) }}</span>
          </p>
          <p v-if="featuredItem.organizerName" class="he-organizer">จัดโดย {{ featuredItem.organizerName }}</p>
          <a
            :href="registerUrl(featuredItem)"
            class="he-cta-primary"
          >
            {{ featuredItem.status === 'COMPLETED' ? 'ดูข้อมูลงานที่ผ่านมา' : 'ดูรายละเอียดงาน' }} <AppIcon name="arrow-right" :size="15" />
          </a>
        </div>
      </article>

      <div v-if="otherItems.length" class="he-grid">
        <article v-for="item in otherItems" :key="item.id" class="he-card is-clickable">
          <div class="he-card-media">
            <img :src="coverSrc(item)" :alt="item.title" loading="lazy" @error="onCoverError" />
          </div>
          <div class="he-card-body">
            <span class="he-badge" :class="statusBadgeClass(item)">{{ statusLabel(item) }}</span>
            <h3>{{ item.title }}</h3>
            <p class="he-card-meta">
              <span>{{ formatThaiDate(item.startsAt) }}</span>
              <span v-if="distanceSummary(item)"> · {{ distanceSummary(item) }}</span>
            </p>
            <p v-if="item.location || item.description" class="he-card-loc">{{ item.location || item.description }}</p>
            <a
              :href="registerUrl(item)"
              class="he-cta-outline"
            >
              {{ item.status === 'COMPLETED' ? 'ดูข้อมูลงานที่ผ่านมา' : 'ดูรายละเอียด' }} <AppIcon name="arrow-right" :size="15" />
            </a>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>

<style scoped>
.home-events-block {
  margin-top: 16px;
  display: grid;
  gap: 18px;
}

.home-events-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.home-events-toolbar .events-note {
  margin-top: 0;
  font-size: 14px;
  color: #e6ccd3;
}

.home-events-all {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #ffd1da;
  font-size: 13.5px;
  font-weight: 700;
  text-decoration: none;
}

.home-events-all:hover {
  color: #ffffff;
  text-decoration: underline;
}

.he-featured {
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  background: #ffffff;
  color: #271b1d;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 14px 34px rgba(0, 0, 0, 0.24);
  transition: transform 200ms ease, box-shadow 200ms ease;
}

.he-featured.is-clickable,
.he-card.is-clickable {
  position: relative;
  cursor: pointer;
}

.he-featured.is-clickable:hover {
  transform: translateY(-2px);
  box-shadow: 0 18px 38px rgba(0, 0, 0, 0.32);
}

.he-featured-media {
  min-height: 250px;
  background: #3a1a23;
}

.he-featured-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.he-featured-body {
  padding: clamp(22px, 3vw, 32px);
  display: grid;
  align-content: center;
  gap: 9px;
}

.he-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.he-badge {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}

.he-badge.is-open { background: #e8f8ee; color: #16794a; }
.he-badge.is-amber { background: #fef3c7; color: #92400e; }
.he-badge.is-rose { background: #fbecef; color: #c22133; }
.he-badge.is-muted { background: #f2edee; color: #675a5c; }

.he-featured-body h3 {
  margin: 0;
  font-size: clamp(23px, 2.6vw, 30px);
  font-weight: 850;
  line-height: 1.25;
  color: #271b1d;
}

.he-meta {
  margin: 0;
  font-size: 14px !important;
  color: #3d2e31;
}

.he-sub {
  margin: 0;
  font-size: 13px !important;
  color: #7e7073;
}

.he-organizer {
  margin: 0;
  font-size: 12px !important;
  font-weight: 600;
  color: #5b4c4f;
}

.he-cta-primary,
.he-cta-outline {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  padding: 8px 16px;
  border-radius: 5px;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  margin-top: 6px;
  transition: background-color 180ms ease, border-color 180ms ease, transform 180ms ease;
}

.he-cta-primary {
  background: #c22133;
  color: #ffffff;
}

.he-cta-primary:hover,
.he-featured.is-clickable:hover .he-cta-primary {
  background: #a4192a;
}

.he-cta-outline {
  border: 1px solid #e4c6cc;
  background: #ffffff;
  color: #c22133;
}

.he-cta-outline:hover,
.he-card.is-clickable:hover .he-cta-outline {
  background: #fbecef;
  border-color: #c22133;
}

.he-featured.is-clickable .he-cta-primary::after,
.he-card.is-clickable .he-cta-outline::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
}

.he-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.he-card {
  display: flex;
  flex-direction: column;
  background: #ffffff;
  color: #271b1d;
  border-radius: 6px;
  overflow: hidden;
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.18);
  transition: transform 200ms ease, box-shadow 200ms ease;
}

.he-card:hover {
  transform: translateY(-3px);
  box-shadow: 0 14px 30px rgba(0, 0, 0, 0.28);
}

.he-card-media {
  aspect-ratio: 16 / 9;
  background: #3a1a23;
  overflow: hidden;
}

.he-card-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.he-card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding: 14px 16px 18px;
}

.he-card-body h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  line-height: 1.3;
  color: #271b1d;
}

.he-card-meta,
.he-card-loc {
  margin: 0;
  font-size: 12.5px !important;
  color: #7e7073;
  line-height: 1.45 !important;
}

.he-card-body .he-cta-outline {
  margin-top: auto;
  min-height: 34px;
  padding: 6px 13px;
  font-size: 12.5px;
}

.he-empty-card {
  display: grid;
  justify-items: center;
  gap: 10px;
  padding: clamp(32px, 5vw, 52px) 24px;
  text-align: center;
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.he-empty-icon {
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border-radius: 6px;
  background: rgba(194, 33, 51, 0.24);
  border: 1px solid rgba(255, 196, 207, 0.28);
  color: #ffd1da;
}

.he-empty-card h3 {
  margin: 2px 0 0;
  font-size: clamp(19px, 2.2vw, 24px);
  font-weight: 800;
  color: #ffffff;
}

.he-empty-card p {
  margin: 0;
  max-width: 480px;
  font-size: 14.5px !important;
  color: #e6ccd3;
}

.he-empty-cta {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 38px;
  margin-top: 8px;
  padding: 8px 18px;
  border-radius: 5px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 180ms ease, border-color 180ms ease;
}

.he-empty-cta:hover {
  background: #c22133;
  border-color: #c22133;
}

@media (max-width: 860px) {
  .he-featured {
    grid-template-columns: 1fr;
  }
  .he-featured-media {
    min-height: 0;
    aspect-ratio: 16 / 9;
  }
  .he-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .he-grid {
    grid-template-columns: 1fr;
  }
}
</style>
