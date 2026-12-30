<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { api, baseUrl, currentMember, logout, safeReturn } from './authClient.js'
import { apiUrl } from '../config/api.js'
import { useBrand } from '../composables/useBrand.js'

const { brand } = useBrand()
import ConfirmModal from '../components/ConfirmModal.vue'
import MemberProfile from './MemberProfile.vue'
import AppIcon from '../components/AppIcon.vue'

const next = new URLSearchParams(location.search).get('next')
const authError = new URLSearchParams(location.search).get('error')
const googleErrorMessages = {
  google_config: 'ยังไม่ได้ตั้งค่า Google Client ID / Secret ใน backend/.env',
  google_cancelled: 'ยกเลิกการเข้าสู่ระบบด้วย Google แล้ว',
  google_unverified: 'บัญชี Google นี้ยังไม่ยืนยันอีเมลหรือไม่ผ่านการตรวจสอบ',
  google_failed: 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง',
}
const destination = safeReturn(next)
const adminDestination = new URL(destination, location.origin).pathname === baseUrl + 'admin/'
function hasWorkspaceAccess(m) {
  return Boolean(m?.isAdmin || m?.canManageEvents || m?.roleName === 'MEMBER')
}
const defaultLoginConfig = {
  imageUrl: '',
  kicker: 'TRACK & FIELD / MAHASARAKHAM UNIVERSITY',
  title: 'MSU ATHLETICS',
  subtitle: 'พบกันที่เส้นสตาร์ท',
  captionLeft: 'ชมรมกรีฑา มหาวิทยาลัยมหาสารคาม',
  captionRight: '01 / CLUB ACCESS',
  heading: 'เข้าสู่ระบบ',
  intro: 'เข้าสู่บัญชีเพื่อสมัครกิจกรรมวิ่งและดูรายการสมัครของคุณ',
  allowGoogle: true,
}
const loginConfig = ref({ ...defaultLoginConfig })
const loginVisualStyle = computed(() => {
  const url = loginConfig.value.imageUrl ? apiUrl(loginConfig.value.imageUrl) : ''
  return url ? { '--login-bg-image': `url('${url}')` } : {}
})
const mode = ref(new URLSearchParams(location.search).get('mode') === 'register' && !adminDestination ? 'register' : 'login'), name = ref(''), username = ref(''), password = ref(''), message = ref(googleErrorMessages[authError] || ''), busy = ref(false), ready = ref(false), showPassword = ref(false), googleEnabled = ref(false), member = ref(null), challenge = ref(null), challengeToken = ref(''), siteKey = ref('')
const googleLoginUrl = computed(() => apiUrl('/api/auth/google/start' + (next ? '?next=' + encodeURIComponent(destination) : '')))
const passwordRules = computed(() => [
  { key: 'length', label: 'อย่างน้อย 8 ตัวอักษร', passed: [...password.value].length >= 8 },
  { key: 'lower', label: 'ตัวพิมพ์เล็ก (a-z)', passed: /[a-z]/.test(password.value) },
  { key: 'upper', label: 'ตัวพิมพ์ใหญ่ (A-Z)', passed: /[A-Z]/.test(password.value) },
  { key: 'number', label: 'ตัวเลข (0-9)', passed: /[0-9]/.test(password.value) },
])
let widget, active = true
function renderChallenge() {
  challengeToken.value = ''
  if (!window.turnstile || !siteKey.value || !challenge.value || !active) return
  if (widget !== undefined) window.turnstile.remove(widget)
  widget = window.turnstile.render(challenge.value, { sitekey: siteKey.value, action: mode.value, callback: token => { challengeToken.value = token }, 'expired-callback': () => { challengeToken.value = '' }, 'error-callback': () => { challengeToken.value = '' } })
}
async function loadLoginContent() {
  try {
    const res = await fetch(apiUrl('/api/v1/home'), { cache: 'no-store' })
    if (!res.ok) return
    const doc = await res.json()
    if (doc?.login && typeof doc.login === 'object') {
      loginConfig.value = { ...defaultLoginConfig, ...doc.login }
    }
  } catch { /* fallback to defaults */ }
}
onMounted(async () => {
  loadLoginContent()
  try {
    const config = await api('/api/auth/config')
    siteKey.value = config.turnstileSiteKey || ''
    googleEnabled.value = Boolean(config.googleEnabled)
    if (siteKey.value) {
      const script = document.createElement('script')
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      script.async = true
      script.onload = () => window.turnstile?.ready(renderChallenge)
      script.onerror = () => { message.value = 'โหลดการยืนยันความปลอดภัยไม่สำเร็จ กรุณาลองใหม่ภายหลัง' }
      document.head.append(script)
    }
    ready.value = true
    member.value = await currentMember()
    if (next && (!adminDestination || hasWorkspaceAccess(member.value))) location.replace(destination)
  } catch (error) { if (error.status !== 401) message.value = error.message }
})
watch(mode, renderChallenge, { flush: 'post' })
onBeforeUnmount(() => { active = false; if (widget !== undefined) window.turnstile?.remove(widget) })
async function submit() {
  if (busy.value) return
  if (mode.value === 'register' && passwordRules.value.some(rule => !rule.passed)) {
    message.value = 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร และประกอบด้วยตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ และตัวเลข'
    return
  }
  if (siteKey.value && !challengeToken.value) { message.value = 'กรุณายืนยันความปลอดภัยก่อนดำเนินการ'; return }
  busy.value = true
  message.value = ''
  try {
    member.value = await api('/api/auth/' + mode.value, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: username.value, password: password.value, name: name.value, turnstileToken: challengeToken.value }) })
    password.value = ''
    if (!adminDestination || hasWorkspaceAccess(member.value)) {
      location.replace(destination)
      return
    }
  } catch (error) {
    message.value = error.message
    password.value = ''
    if (widget !== undefined) window.turnstile?.reset(widget)
    challengeToken.value = ''
  } finally { busy.value = false }
}
const logoutConfirmOpen = ref(false)
async function signOut() {
  logoutConfirmOpen.value = false
  try { await logout(); member.value = null; renderChallenge() } catch (error) { message.value = error.message }
}
function startGoogleSignIn() {
  if (!googleEnabled.value) {
    message.value = googleErrorMessages.google_config
    return
  }
  location.assign(googleLoginUrl.value)
}
</script>

<template>
  <MemberProfile v-if="member && !adminDestination" :member="member" @sign-out="logoutConfirmOpen = true" @updated="member = $event" />
  <main v-else class="account-page">
    <aside class="account-visual" :style="loginVisualStyle">
      <a class="account-visual-brand" :href="baseUrl">
        <img v-if="brand.logoUrl" :src="brand.logoUrl" alt="" class="account-mark" style="background: #fff; object-fit: contain; padding: 2px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.25);" />
        <span v-else class="account-mark" aria-hidden="true"><AppIcon name="arrow-up-right" :size="18" /></span>
        <span><strong>{{ brand.name }}</strong><small>{{ brand.subtitle }}</small></span>
      </a>
      <div class="account-visual-copy">
        <p class="account-kicker">{{ loginConfig.kicker || defaultLoginConfig.kicker }}</p>
        <h2>{{ loginConfig.title || defaultLoginConfig.title }}</h2>
        <h3>{{ loginConfig.subtitle || defaultLoginConfig.subtitle }}</h3>
        <div class="account-visual-caption"><span>{{ loginConfig.captionLeft || defaultLoginConfig.captionLeft }}</span><span>{{ loginConfig.captionRight || defaultLoginConfig.captionRight }}</span>
        </div>
      </div>
    </aside>
    <section class="account-content">
      <a class="account-back" :href="baseUrl"><AppIcon name="arrow-left" :size="15" /> กลับหน้าแรก</a>
      <section class="account-panel" aria-labelledby="member-heading">
        <p v-if="adminDestination" class="account-eyebrow">WORKSPACE ACCESS</p>
        <h1 id="member-heading">{{ member ? (adminDestination ? 'ต้องใช้บัญชีผู้จัดงานหรือผู้ดูแล' : 'บัญชีของคุณ') : mode ===
          'login' ? (adminDestination ? 'เข้าสู่ระบบ' : (loginConfig.heading || defaultLoginConfig.heading)) : 'สมัครสมาชิก' }}</h1>
        <p class="account-intro">{{ member ? `ขณะนี้เข้าสู่ระบบในชื่อ ${member.name}` : adminDestination ?
          'เข้าสู่ระบบด้วยบัญชีสมาชิกผู้จัดงาน (MEMBER) หรือผู้ดูแล (ADMIN) เพื่อจัดการกิจกรรม' : (mode === 'login' ? (loginConfig.intro || defaultLoginConfig.intro) : 'เข้าสู่บัญชีเพื่อสมัครกิจกรรมวิ่งและดูรายการสมัครของคุณ') }}</p>
        <p v-if="message" class="account-error" role="alert">{{ message }}</p>
        <template v-if="member"><a v-if="hasWorkspaceAccess(member)" :href="baseUrl + 'admin/'" class="account-button">{{ member.isAdmin ? 'เปิดหน้า Admin' : 'เปิดหน้าจัดการกิจกรรม' }} <AppIcon name="arrow-right" :size="15" /></a><button class="account-secondary-button" type="button"
            @click="logoutConfirmOpen = true">ออกจากระบบ</button></template>
        <form v-else class="account-form" @submit.prevent="submit">
          <label v-if="mode === 'register'">ชื่อที่แสดง<input v-model="name" autocomplete="name" maxlength="150"
              placeholder="ชื่อและนามสกุล" required></label>
          <label>อีเมล<input v-model="username" type="email" autocomplete="username" autocapitalize="none"
              spellcheck="false" maxlength="64" placeholder="name@example.com" required></label>
          <label>รหัสผ่าน<span class="password-wrap"><input v-model="password"
                :type="showPassword ? 'text' : 'password'"
                :autocomplete="mode === 'login' ? 'current-password' : 'new-password'"
                :minlength="mode === 'register' ? 8 : undefined" maxlength="128" placeholder="กรอกรหัสผ่าน"
                required><button type="button" class="password-visibility"
                :aria-label="showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'" @click="showPassword = !showPassword"><svg
                  width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                  aria-hidden="true">
                  <path d="M3 12s3-7 9-7 9 7 9 7-3 7-9 7-9-7-9-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg></button></span></label>
          <button v-if="mode === 'login'" type="button" class="account-forgot"
            @click="message = 'หากลืมรหัสผ่าน กรุณาติดต่อผู้ดูแลชมรมเพื่อรีเซ็ตบัญชี'">ลืมรหัสผ่าน?</button>
          <ul v-if="mode === 'register'" class="account-password-rules" aria-live="polite">
            <li v-for="rule in passwordRules" :key="rule.key" :class="rule.passed ? 'is-pass' : 'is-fail'">
              <svg v-if="rule.passed" width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="7" fill="currentColor" />
                <path d="M4.8 8.2 7 10.4 11.4 5.8" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"
                  stroke-linejoin="round" />
              </svg>
              <svg v-else width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <circle cx="8" cy="8" r="6.25" stroke="currentColor" stroke-width="1.5" />
              </svg>
              <span>{{ rule.label }}</span>
            </li>
          </ul>
          <div v-if="siteKey" ref="challenge" class="account-turnstile"></div>
          <template v-if="loginConfig.allowGoogle !== false">
          <div class="account-divider"><span>หรือ</span></div>
          <button type="button" class="account-google-button" :disabled="busy || !ready" @click="startGoogleSignIn">
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82Z"/>
              <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24Z"/>
              <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09Z"/>
              <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96Z"/>
            </svg>
            <span>{{ mode === 'login' ? 'เข้าสู่ระบบด้วย Google' : 'สมัครสมาชิกด้วย Google' }}</span>
          </button>
          </template>
          <button class="account-button" :disabled="busy || !ready">
            <span v-if="busy" class="account-spinner" aria-hidden="true"></span>
            <span>{{ busy ? 'กำลังตรวจสอบ…' : mode === 'login' ? 'เข้าสู่ระบบ' : 'สมัครสมาชิก' }}</span>
            <AppIcon v-if="!busy" name="arrow-right" :size="16" />
          </button>
        </form>
        <p v-if="!adminDestination && !member" class="account-switch">{{ mode === 'login' ? 'ยังไม่มีบัญชี?' :
          'มีบัญชีอยู่แล้ว?' }} <button type="button" :disabled="busy"
            @click="mode = mode === 'login' ? 'register' : 'login'; message = ''">{{ mode === 'login' ? 'สมัครสมาชิก' :
            'เข้าสู่ระบบ' }}</button></p>
      </section>
      <footer class="account-footer"><span>MSU ATHLETICS</span><span>นโยบายความเป็นส่วนตัว</span></footer>
    </section>
  </main>
  <ConfirmModal
    :open="logoutConfirmOpen"
    title="ยืนยันออกจากระบบ"
    message="ต้องการออกจากระบบตอนนี้หรือไม่?"
    confirm-text="ออกจากระบบ"
    tone="danger"
    @confirm="signOut"
    @cancel="logoutConfirmOpen = false"
  />
</template>
