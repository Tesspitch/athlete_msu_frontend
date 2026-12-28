<script setup>
import { computed, defineAsyncComponent, onMounted, ref } from 'vue'
import HomeHero from './components/HomeHero.vue'
import HomeSection from './components/HomeSection.vue'
import CookieBanner from './components/CookieBanner.vue'
import AppIcon from './components/AppIcon.vue'
import { baseUrl, currentMember, loginLink } from './account/authClient.js'
import { apiUrl } from './config/api.js'
import { applyFavicon } from './composables/useBrand.js'

const HomeTrackDiorama = defineAsyncComponent(() => import('./components/HomeTrackDiorama.vue'))

const sections = ref([])
const brand = ref({
  name: 'ชมรมกรีฑา มมส.',
  subtitle: 'MSU ATHLETICS CLUB',
  logoUrl: '',
})
const status = ref('loading')
const menuOpen = ref(false)
const member = ref(null)
const navLabels = {
  history: 'ประวัติชมรม',
  achievements: 'ผลงาน',
  events: 'กิจกรรม',
  members: 'สมาชิก',
  blog: 'บล็อก',
}
const visibleSections = computed(() => sections.value.filter(({ enabled }) => enabled))
const navigation = computed(() =>
  visibleSections.value.filter(({ id }) => Object.hasOwn(navLabels, id)),
)

async function loadHome() {
  status.value = 'loading'
  try {
    let response = await fetch(apiUrl('/api/v1/home'), { cache: 'no-store' })
    if (!response.ok) {
      response = await fetch(import.meta.env.BASE_URL + 'mock/home.json')
    }
    if (!response.ok) throw new Error('Unable to load home content')
    const content = await response.json()
    if (content.schemaVersion !== 1 || !Array.isArray(content.sections)) {
      throw new Error('Invalid home content')
    }
    sections.value = content.sections
    if (content.brand && typeof content.brand === 'object') {
      brand.value = {
        name: content.brand.name || brand.value.name,
        subtitle: content.brand.subtitle || brand.value.subtitle,
        logoUrl: content.brand.logoUrl ? apiUrl(content.brand.logoUrl) : '',
      }
      if (brand.value.logoUrl) applyFavicon(brand.value.logoUrl)
    }
    status.value = 'ready'
    if (window.location.hash) {
      requestAnimationFrame(() => {
        document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
      })
    }
  } catch {
    status.value = 'error'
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
  loadHome()
  loadMember()
})
</script>

<template>
  <div id="top" class="site">
    <a href="#main-content" class="skip-link">ข้ามไปยังเนื้อหาหลัก</a>
    <header class="site-header">
      <div class="wrap header-inner">
        <a href="#top" class="brand" @click="menuOpen = false">
          <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="brand-mark brand-mark-img" />
          <span v-else class="brand-mark" aria-hidden="true"><AppIcon name="arrow-up-right" :size="18" /></span>
          <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
        </a>
        <button
          type="button"
          class="menu-toggle"
          aria-controls="main-nav"
          :aria-expanded="menuOpen"
          @click="menuOpen = !menuOpen"
        >{{ menuOpen ? 'ปิดเมนู' : 'เมนู' }}</button>
        <nav id="main-nav" :class="{ 'is-open': menuOpen }" aria-label="เมนูหลัก">
          <a href="#top" @click="menuOpen = false">หน้าแรก</a>
          <a
            v-for="section in navigation"
            :key="section.id"
            :href="section.id === 'events' ? baseUrl + 'events/' : '#' + section.id"
            @click="menuOpen = false"
          >{{ navLabels[section.id] }}</a>
          <div class="mobile-nav-auth">
            <template v-if="member">
              <a v-if="member.isAdmin || member.canManageEvents" class="mobile-nav-admin" :href="baseUrl + 'admin/'" @click="menuOpen = false">{{ member.isAdmin ? 'หน้าผู้ดูแลระบบ' : 'จัดการกิจกรรม' }}</a>
              <a class="mobile-nav-cta" :href="baseUrl + 'account/'" @click="menuOpen = false">{{ member.name }}</a>
            </template>
            <a v-else class="mobile-nav-cta" :href="loginLink(baseUrl)" @click="menuOpen = false">เข้าสู่ระบบ <AppIcon name="arrow-up-right" :size="15" /></a>
          </div>
        </nav>
        <div v-if="member" class="header-account">
          <a v-if="member.isAdmin || member.canManageEvents" class="header-admin-link" :href="baseUrl + 'admin/'">{{ member.isAdmin ? 'ผู้ดูแล' : 'จัดการกิจกรรม' }}</a>
          <a class="header-action header-member" :href="baseUrl + 'account/'" :title="member.name">
            <span class="header-member-name">{{ member.name }}</span>
          </a>
        </div>
        <a v-else class="header-action" :href="loginLink(baseUrl)">เข้าสู่ระบบ <AppIcon name="arrow-up-right" :size="15" /></a>
      </div>
    </header>

    <main id="main-content">
      <div v-if="status === 'loading'" class="wrap page-message" role="status">กำลังโหลดหน้าแรก…</div>
      <div v-else-if="status === 'error'" class="wrap page-message" role="alert">
        <p>โหลดข้อมูลหน้าแรกไม่สำเร็จ</p>
        <button type="button" class="button button-primary" @click="loadHome">ลองใหม่</button>
      </div>
      <template v-else>
        <h1 v-if="!visibleSections.some(({ type, items }) => type === 'banner' && items?.length)" class="sr-only">ชมรมกรีฑา มหาวิทยาลัยมหาสารคาม</h1>
        <template v-for="section in visibleSections" :key="section.id">
          <HomeHero v-if="section.type === 'banner' && section.items?.length" :section="section" />
          <HomeSection v-else :section="section" />
        </template>
        <HomeTrackDiorama />
      </template>
    </main>

    <footer class="site-footer">
      <div class="wrap">
        <div class="footer-main">
          <a href="#top" class="brand">
            <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="brand-mark brand-mark-img" />
            <span v-else class="brand-mark" aria-hidden="true"><AppIcon name="arrow-up-right" :size="18" /></span>
            <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
          </a>
          <div class="footer-right">
            <div class="footer-contact-intro">
              <strong>ช่องทางติดต่อ</strong>
              <p>ติดตามข่าวสาร ตารางฝึกซ้อม กิจกรรมวิ่ง และสอบถามข้อมูลเพิ่มเติมได้ผ่านช่องทางด้านล่าง</p>
            </div>
            <div class="footer-socials" aria-label="ช่องทางติดต่อ">
              <a href="https://www.facebook.com/athletemsu/" target="_blank" rel="noopener noreferrer" class="footer-social-link" title="Facebook: athletemsu" aria-label="Facebook">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.6c0-.9.3-1.6 1.6-1.6h1.7V4.1c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.4H7.5v3.2h2.7V22h3.3Z" /></svg>
                <span>Facebook</span>
              </a>
              <a href="https://www.instagram.com/msu_athletics.club/" target="_blank" rel="noopener noreferrer" class="footer-social-link" title="Instagram: msu_athletics.club" aria-label="Instagram">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
                <span>Instagram</span>
              </a>
              <a href="https://maps.app.goo.gl/F1hD9iiFJ1wGmdWZ8" target="_blank" rel="noopener noreferrer" class="footer-social-link" title="Google Maps: มหาวิทยาลัยมหาสารคาม" aria-label="Google Maps">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-5.3-7-11a7 7 0 1 1 14 0c0 5.7-7 11-7 11Z" /><circle cx="12" cy="10" r="2.5" /></svg>
                <span>แผนที่ มมส.</span>
              </a>
            </div>
          </div>
        </div>
        <div class="footer-bottom">
          <span>MSU Athletics Club</span>
          <a :href="baseUrl + 'account/'">บัญชีผู้ใช้</a>
          <a href="#top">กลับด้านบน <AppIcon name="arrow-up" :size="14" /></a>
        </div>
      </div>
    </footer>
    <CookieBanner />
  </div>
</template>
