<script setup>
import { computed, onMounted, ref } from 'vue'
import { api, baseUrl, currentMember, loginLink } from '../account/authClient.js'
import { apiUrl } from '../config/api.js'
import { useBrand } from '../composables/useBrand.js'
import AppIcon from '../components/AppIcon.vue'

const { brand } = useBrand()

const events = ref([])
const member = ref(null)
const loading = ref(true)
const error = ref('')
const statusFilter = ref('ALL')
const searchQuery = ref('')

const fallbackCover = baseUrl + 'mock/images/banner-track.jpg'

const featuredEvent = computed(() => {
  return events.value.find((item) => item.status === 'PUBLISHED') ?? events.value[0] ?? null
})

const otherEvents = computed(() => {
  const featuredId = featuredEvent.value?.id
  const q = searchQuery.value.trim().toLowerCase()
  return events.value.filter((item) => {
    if (statusFilter.value === 'ALL' && !q && item.id === featuredId) return false
    const matchesStatus =
      statusFilter.value === 'ALL' ||
      (statusFilter.value === 'OPEN' && item.status === 'PUBLISHED' && item.registrationOpen && !allDistancesFull(item)) ||
      (statusFilter.value === 'COMPLETED' && item.status === 'COMPLETED')
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      (item.location || '').toLowerCase().includes(q)
    return matchesStatus && matchesQuery
  })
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
  // Public visitors fall back cleanly if an admin-only preview-media URL is blocked
  return event?.coverImage ? apiUrl(event.coverImage) : fallbackCover
}

function onCoverError(e) {
  if (e.target.src !== location.origin + fallbackCover) {
    e.target.src = fallbackCover
  }
}

async function loadData() {
  loading.value = true
  error.value = ''
  try {
    const result = await api('/api/v1/events')
    events.value = result.items || []
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function loadMember() {
  try {
    member.value = await currentMember()
  } catch {
    member.value = null
  }
}

onMounted(() => {
  loadData()
  loadMember()
})
</script>

<template>
  <div class="events-page">
    <header class="ev-topbar">
      <div class="ev-wrap ev-topbar-inner">
        <a :href="baseUrl" class="ev-brand">
          <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="ev-brand-mark ev-brand-img" />
          <span v-else class="ev-brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
              <path d="M5 17 11 7M10 17 16 7M15 17 19 10" />
            </svg>
          </span>
          <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
        </a>
        <nav class="ev-nav" aria-label="เมนูหลัก">
          <a :href="baseUrl">หน้าแรก</a>
          <a :href="baseUrl + 'events/'" aria-current="page">กิจกรรม</a>
          <a v-if="member?.isAdmin || member?.canManageEvents" :href="baseUrl + 'admin/'" class="ev-admin-link">{{ member.isAdmin ? 'ผู้ดูแล' : 'จัดการกิจกรรม' }}</a>
          <a v-if="member" :href="baseUrl + 'account/'" class="ev-member-btn" :title="member.name">{{ member.name }}</a>
          <a v-else :href="loginLink(baseUrl + 'events/')" class="ev-member-btn">เข้าสู่ระบบ <AppIcon name="arrow-up-right" :size="14" /></a>
        </nav>
      </div>
    </header>

    <section class="ev-hero">
      <div class="ev-wrap ev-hero-inner">
        <p class="ev-eyebrow">— MSU ATHLETICS / EVENT DIRECTORY</p>
        <h1>กิจกรรมวิ่ง</h1>
        <p class="ev-hero-sub">ค้นหางานวิ่งของชมรม ดูรายละเอียด และเลือกกิจกรรมที่อยากลงสมัคร</p>
      </div>
    </section>

    <main class="ev-wrap ev-main">
      <p v-if="error" class="ev-alert" role="alert">{{ error }}</p>
      <p v-if="loading" class="ev-loading" role="status">กำลังโหลดรายการกิจกรรม…</p>

      <template v-else-if="events.length">
        <!-- Featured Event Card -->
        <article v-if="featuredEvent" class="ev-featured">
          <div class="ev-featured-media">
            <img :src="coverSrc(featuredEvent)" :alt="featuredEvent.title" @error="onCoverError" />
          </div>
          <div class="ev-featured-body">
            <div class="ev-badges">
              <span class="ev-badge" :class="statusBadgeClass(featuredEvent)">{{ statusLabel(featuredEvent) }}</span>
              <span class="ev-badge is-rose">วิ่งถนน</span>
            </div>
            <h2>{{ featuredEvent.title }}</h2>
            <p class="ev-featured-meta">
              <strong>{{ formatThaiDate(featuredEvent.startsAt) }}</strong>
              <span v-if="featuredEvent.location"> · {{ featuredEvent.location }}</span>
            </p>
            <p class="ev-featured-sub">
              <span v-if="distanceSummary(featuredEvent)">{{ distanceSummary(featuredEvent) }}</span>
              <span v-if="distanceSummary(featuredEvent) && regisWindowText(featuredEvent)"> · </span>
              <span>{{ regisWindowText(featuredEvent) }}</span>
            </p>
            <p v-if="featuredEvent.organizerName" class="ev-organizer">จัดโดย {{ featuredEvent.organizerName }}</p>
            <a :href="registerUrl(featuredEvent)" class="ev-cta-primary">ดูรายละเอียดงาน <AppIcon name="arrow-right" :size="15" /></a>
          </div>
        </article>

        <!-- Other Events Directory -->
        <section class="ev-directory" aria-labelledby="ev-dir-title">
          <div class="ev-dir-head">
            <div>
              <h2 id="ev-dir-title">กิจกรรมอื่น ๆ</h2>
              <p>เลือกดูตามสถานะ หรือค้นหาจากชื่อกิจกรรม</p>
            </div>
          </div>

          <div class="ev-controls">
            <div class="ev-filter-pills" role="tablist" aria-label="กรองตามสถานะกิจกรรม">
              <button type="button" :class="{ 'is-active': statusFilter === 'ALL' }" @click="statusFilter = 'ALL'">ทั้งหมด</button>
              <button type="button" :class="{ 'is-active': statusFilter === 'OPEN' }" @click="statusFilter = 'OPEN'">เปิดรับสมัคร</button>
              <button type="button" :class="{ 'is-active': statusFilter === 'COMPLETED' }" @click="statusFilter = 'COMPLETED'">จบกิจกรรม</button>
            </div>
            <label class="ev-search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input v-model="searchQuery" type="search" placeholder="ค้นหาชื่อกิจกรรม" aria-label="ค้นหาชื่อกิจกรรม">
            </label>
          </div>

          <div v-if="otherEvents.length" class="ev-grid">
            <article v-for="item in otherEvents" :key="item.id" class="ev-card">
              <div class="ev-card-media">
                <img :src="coverSrc(item)" :alt="item.title" loading="lazy" @error="onCoverError" />
              </div>
              <div class="ev-card-body">
                <span class="ev-badge" :class="statusBadgeClass(item)">{{ statusLabel(item) }}</span>
                <h3>{{ item.title }}</h3>
                <p class="ev-card-meta">
                  <span>{{ formatThaiDate(item.startsAt) }}</span>
                  <span v-if="distanceSummary(item)"> · {{ distanceSummary(item) }}</span>
                </p>
                <p v-if="item.organizerName" class="ev-organizer">จัดโดย {{ item.organizerName }}</p>
                <a :href="registerUrl(item)" class="ev-cta-outline">
                  {{ item.status === 'COMPLETED' ? 'ดูข้อมูลงานที่ผ่านมา' : 'ดูรายละเอียด' }} <AppIcon name="arrow-right" :size="15" />
                </a>
              </div>
            </article>
          </div>
          <p v-else class="ev-empty">
            {{ statusFilter === 'ALL' && !searchQuery ? 'ยังไม่มีกิจกรรมอื่นเพิ่มเติมในขณะนี้' : 'ไม่พบกิจกรรมที่ตรงกับเงื่อนไขการค้นหา' }}
          </p>
        </section>
      </template>

      <section v-else class="ev-empty-card">
        <h2>ยังไม่มีกิจกรรมที่เปิดเผยแพร่</h2>
        <p>โปรดติดตามกิจกรรมงานวิ่งรอบถัดไปจากชมรมกรีฑา มหาวิทยาลัยมหาสารคาม</p>
        <a :href="baseUrl" class="ev-cta-outline">กลับหน้าแรก</a>
      </section>
    </main>

    <footer class="ev-footer">
      <div class="ev-wrap ev-footer-inner">
        <span class="ev-footer-brand">MSU ATHLETICS / EVENTS</span>
        <span>ติดต่อ: เพจชมรมกรีฑา มมส.</span>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.events-page {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: #faf7f6;
  color: #271b1d;
}

.ev-wrap {
  width: min(100% - 32px, 1120px);
  margin-inline: auto;
}

.ev-topbar {
  background: #230f15;
  color: #ffffff;
  border-bottom: 1px solid #3a1d26;
}

.ev-topbar-inner {
  min-height: 68px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
}

.ev-brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  color: #ffffff;
  text-decoration: none;
  line-height: 1.25;
}

.ev-brand-mark {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: 6px;
  background: #c22133;
  object-fit: contain;
}
.ev-brand-img { background: #ffffff; padding: 2px; border: 1px solid rgba(255, 255, 255, 0.25); }

.ev-brand strong { display: block; font-size: 15px; font-weight: 800; }
.ev-brand small { display: block; font-size: 9px; letter-spacing: 0.1em; color: #dfc0c7; }

.ev-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px 20px;
  font-size: 13.5px;
  font-weight: 600;
}

.ev-nav a {
  color: #e9d7db;
  text-decoration: none;
}

.ev-nav a:hover,
.ev-nav a[aria-current="page"] {
  color: #ffffff;
}

.ev-admin-link { color: #ffc4cf !important; }

.ev-member-btn {
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  padding: 6px 13px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 7px;
  color: #ffffff !important;
  font-size: 12.5px;
}

.ev-member-btn:hover { background: #c22133; border-color: #c22133; }

.ev-hero {
  background: #2b1017;
  color: #ffffff;
  padding: 36px 0 64px;
}

.ev-hero-inner { display: grid; gap: 6px; }
.ev-eyebrow { margin: 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; color: #f0c2cb; }
.ev-hero h1 { margin: 0; font-size: clamp(32px, 4vw, 44px); font-weight: 850; line-height: 1.2; }
.ev-hero-sub { margin: 4px 0 0; font-size: 14.5px; color: #dfc9ce; }

.ev-main {
  flex: 1;
  margin-top: -34px;
  padding-bottom: 60px;
  display: grid;
  gap: 36px;
}

.ev-alert {
  padding: 12px 16px;
  border-radius: 10px;
  background: #fce9ed;
  color: #921b2e;
  border: 1px solid #f5cdd6;
  font-size: 13px;
}

.ev-loading { padding: 48px 0; text-align: center; color: #6f5f62; font-size: 14px; }

.ev-featured {
  position: relative;
  cursor: pointer;
  display: grid;
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  background: #ffffff;
  border: 1px solid #ece2e0;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 10px 28px rgba(35, 15, 21, 0.06);
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.ev-featured:hover {
  transform: translateY(-2px);
  border-color: #e4c6cc;
  box-shadow: 0 14px 32px rgba(35, 15, 21, 0.09);
}

.ev-featured-media {
  min-height: 260px;
  background: #2b1017;
}

.ev-featured-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ev-featured-body {
  padding: clamp(22px, 3vw, 34px);
  display: grid;
  align-content: center;
  gap: 10px;
}

.ev-badges { display: flex; flex-wrap: wrap; gap: 6px; }
.ev-badge {
  display: inline-flex;
  align-items: center;
  justify-self: start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
}
.ev-badge.is-open { background: #e8f8ee; color: #16794a; }
.ev-badge.is-amber { background: #fef3c7; color: #92400e; }
.ev-badge.is-rose { background: #fbecef; color: #c22133; }
.ev-badge.is-muted { background: #f2edee; color: #675a5c; }

.ev-featured-body h2 { margin: 0; font-size: clamp(24px, 2.8vw, 32px); font-weight: 850; line-height: 1.25; }
.ev-featured-meta { margin: 0; font-size: 14px; color: #3d2e31; }
.ev-featured-sub { margin: 0; font-size: 13px; color: #7e7073; }
.ev-organizer { margin: 0; font-size: 12px; font-weight: 600; color: #5b4c4f; }

.ev-cta-primary,
.ev-cta-outline {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 18px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  margin-top: 6px;
}

.ev-cta-primary { background: #c22133; color: #ffffff; }
.ev-cta-primary:hover,
.ev-featured:hover .ev-cta-primary { background: #a4192a; }
.ev-cta-outline { border: 1px solid #e4c6cc; background: #ffffff; color: #c22133; }
.ev-cta-outline:hover,
.ev-card:hover .ev-cta-outline { background: #fbecef; border-color: #c22133; }

.ev-featured .ev-cta-primary::after,
.ev-card .ev-cta-outline::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
}

.ev-directory { display: grid; gap: 16px; }
.ev-dir-head h2 { margin: 0; font-size: 24px; font-weight: 850; }
.ev-dir-head p { margin: 2px 0 0; font-size: 13px; color: #7e7073; }

.ev-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ev-filter-pills { display: flex; flex-wrap: wrap; gap: 8px; }
.ev-filter-pills button {
  padding: 7px 14px;
  border: 1px solid #e4dad8;
  border-radius: 8px;
  background: #ffffff;
  color: #4f4144;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.ev-filter-pills button.is-active {
  background: #230f15;
  border-color: #230f15;
  color: #ffffff;
}

.ev-search {
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(260px, 100%);
  height: 38px;
  padding: 0 12px;
  border: 1px solid #e4dad8;
  border-radius: 8px;
  background: #ffffff;
  color: #8c7d80;
}
.ev-search input {
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: 13px;
  color: #271b1d;
}
.ev-search input:focus { outline: none; }

.ev-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

.ev-card {
  position: relative;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  background: #ffffff;
  border: 1px solid #ece2e0;
  border-radius: 12px;
  overflow: hidden;
  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
}

.ev-card:hover {
  transform: translateY(-3px);
  border-color: #e4c6cc;
  box-shadow: 0 12px 26px rgba(35, 15, 21, 0.08);
}

.ev-card-media {
  aspect-ratio: 16 / 9;
  background: #2b1017;
  overflow: hidden;
}

.ev-card-media img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ev-card-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 16px 18px 20px;
}

.ev-card-body h3 { margin: 0; font-size: 18px; font-weight: 800; line-height: 1.3; }
.ev-card-meta { margin: 0; font-size: 12.5px; color: #7e7073; }
.ev-card-body .ev-cta-outline { margin-top: auto; min-height: 36px; padding: 6px 14px; font-size: 12.5px; }

.ev-empty,
.ev-empty-card {
  padding: 40px 24px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #ece2e0;
  text-align: center;
  color: #7e7073;
  font-size: 14px;
}
.ev-empty-card h2 { margin: 0 0 6px; font-size: 20px; color: #271b1d; }
.ev-empty-card p { margin: 0 0 14px; }

.ev-footer {
  margin-top: auto;
  border-top: 1px solid #e9e0de;
  background: #ffffff;
  padding: 18px 0;
}

.ev-footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: #7e7073;
}

.ev-footer-brand { font-weight: 800; color: #c22133; letter-spacing: 0.06em; }

@media (max-width: 860px) {
  .ev-featured { grid-template-columns: 1fr; }
  .ev-featured-media {
    min-height: 0;
    aspect-ratio: 16 / 9;
  }
  .ev-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 560px) {
  .ev-grid { grid-template-columns: 1fr; }
}
</style>
