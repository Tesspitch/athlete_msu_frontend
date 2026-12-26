<script setup>
import { onMounted, ref } from 'vue'
import { api } from '../account/authClient.js'
import { apiCredentials, apiUrl } from '../config/api.js'
import { optimizeImageFile } from '../utils/imageOptimize.js'
import { useBrand } from '../composables/useBrand.js'
import ConfirmModal from '../components/ConfirmModal.vue'
import ResultModal from '../components/ResultModal.vue'
import ImageCropModal from '../components/ImageCropModal.vue'
import AppIcon from '../components/AppIcon.vue'

const { brand: globalBrand } = useBrand()

const emit = defineEmits(['session-expired'])

const content = ref(null)
const source = ref('mock')
const loading = ref(true)
const saving = ref(false)
const editingId = ref(null)
const error = ref('')
const notice = ref('')
const publishConfirmOpen = ref(false)
const uploadingKey = ref('')
const uploadError = ref('')
const resultModal = ref({ open: false, tone: 'success', title: '', message: '' })

function showResult(tone, title, message = '') {
  resultModal.value = { open: true, tone, title, message }
}

function ensureBrand(doc) {
  if (!doc || typeof doc !== 'object') return
  if (!doc.brand || typeof doc.brand !== 'object') {
    doc.brand = {
      name: 'ชมรมกรีฑา มมส.',
      subtitle: 'MSU ATHLETICS CLUB',
      logoUrl: '',
    }
  }
}

function ensureLogin(doc) {
  if (!doc || typeof doc !== 'object') return
  if (!doc.login || typeof doc.login !== 'object') {
    doc.login = {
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
  }
  if (typeof doc.login.allowGoogle !== 'boolean') {
    doc.login.allowGoogle = true
  }
}

const cropState = ref({
  open: false,
  file: null,
  imageObj: null,
  key: '',
  aspect: 16 / 9,
  aspectLabel: '16:9',
  outputWidth: 1600,
  preserveAlpha: false,
  title: 'ครอบตัดรูปภาพ',
})

function openCropper(event, imageObj, key, config = {}) {
  const input = event.target
  const [file] = input.files || []
  input.value = ''
  if (!file || uploadingKey.value) return
  uploadError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
    uploadError.value = 'เลือกรูป JPEG, PNG หรือ WebP ขนาดไม่เกิน 8 MB'
    showResult('error', 'ไฟล์ไม่รองรับ', uploadError.value)
    return
  }
  cropState.value = {
    open: true,
    file,
    imageObj,
    key,
    aspect: config.aspect ?? 16 / 9,
    aspectLabel: config.aspectLabel ?? '16:9',
    outputWidth: config.outputWidth ?? 1600,
    preserveAlpha: Boolean(config.preserveAlpha),
    title: config.title ?? 'ครอบตัดรูปภาพ',
  }
}

async function onCropConfirmed(croppedFile) {
  const target = cropState.value
  cropState.value = { ...cropState.value, open: false, file: null }
  if (!target.imageObj) return
  await performUploadToR2(croppedFile, target.imageObj, target.key)
}

async function performUploadToR2(file, imageObj, key) {
  uploadingKey.value = key
  try {
    const response = await fetch(apiUrl('/api/admin/preview-media'), {
      method: 'POST',
      credentials: apiCredentials,
      body: file,
    })
    if (response.status === 401) {
      emit('session-expired')
      return
    }
    if (!response.ok) throw new Error('อัปโหลดรูปไม่สำเร็จ')
    const media = await response.json()
    if (!media.url?.startsWith('/api/admin/preview-media/')) {
      throw new Error('การตอบกลับจากพื้นที่จัดเก็บไม่ถูกต้อง')
    }
    imageObj.url = apiUrl(media.url)
    showResult('success', 'อัปโหลดรูปสำเร็จ', 'อย่าลืมกดปุ่ม “บันทึก” เพื่อยืนยันการเปลี่ยนแปลง')
  } catch (err) {
    uploadError.value = err.message || 'อัปโหลดรูปไม่สำเร็จ'
    showResult('error', 'อัปโหลดรูปไม่สำเร็จ', uploadError.value)
  } finally {
    uploadingKey.value = ''
  }
}

const sectionLabels = {
  banner: 'Banner หน้าแรก',
  history: 'ประวัติชมรม',
  achievements: 'ผลงานชมรม',
  events: 'อีเวนต์และการแข่งขัน',
  members: 'สมาชิกชมรม',
  blog: 'บล็อก / ข่าวสาร',
}

async function loadHome() {
  loading.value = true
  error.value = ''
  try {
    const r2Res = await api('/api/admin/home', { cache: 'no-store' })
    if (r2Res.exists && r2Res.content) {
      ensureBrand(r2Res.content)
      ensureLogin(r2Res.content)
      content.value = r2Res.content
      source.value = 'r2'
      return
    }
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
  }
  try {
    const mockRes = await fetch('/mock/home.json')
    if (!mockRes.ok) throw new Error('โหลดไฟล์ตัวอย่างไม่สำเร็จ')
    const mockContent = await mockRes.json()
    ensureBrand(mockContent)
    ensureLogin(mockContent)
    content.value = mockContent
    source.value = 'mock'
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function publishToR2() {
  publishConfirmOpen.value = false
  if (!content.value || saving.value) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await api('/api/admin/home', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(content.value),
    })
    ensureBrand(result.content)
    ensureLogin(result.content)
    content.value = result.content
    if (result.content.brand) {
      const logo = result.content.brand.logoUrl || ''
      globalBrand.value = {
        name: result.content.brand.name || 'ชมรมกรีฑา มมส.',
        subtitle: result.content.brand.subtitle || 'MSU ATHLETICS CLUB',
        logoUrl: logo.startsWith('/api/') ? apiUrl(logo) : logo,
      }
    }
    source.value = 'r2'
    editingId.value = null
    showResult('success', 'บันทึกสำเร็จ', 'บันทึกข้อมูลหน้าแรกเรียบร้อยแล้ว')
  } catch (err) {
    if (err.status === 401) {
      emit('session-expired')
      return
    }
    error.value = err.message
    showResult('error', 'บันทึกไม่สำเร็จ', err.message)
  } finally {
    saving.value = false
  }
}

function toggleEdit(sectionId) {
  editingId.value = editingId.value === sectionId ? null : sectionId
}

function addParagraph(section) {
  if (!Array.isArray(section.blocks)) section.blocks = []
  section.blocks.push({ type: 'paragraph', text: '' })
}

function addSlide(section) {
  if (!Array.isArray(section.items)) section.items = []
  section.items.push({
    id: 'slide-' + Date.now(),
    eyebrow: 'MSU Athletics',
    title: 'หัวข้อใหม่',
    subtitle: '',
    description: '',
    image: { url: '/mock/images/banner-track.jpg', alt: '' },
    cta: { label: 'ดูกิจกรรม', href: '/events/' },
  })
}

function addItem(section) {
  if (!Array.isArray(section.items)) section.items = []
  if (section.type === 'members') {
    section.items.push({
      id: 'member-' + Date.now(),
      name: 'สมาชิกใหม่',
      role: 'ตำแหน่ง',
      description: '',
      image: { url: '/mock/images/member-01.jpg', alt: '' },
    })
  } else if (section.type === 'blog') {
    section.items.push({
      id: 'blog-' + Date.now(),
      slug: 'post-' + Date.now(),
      publishedAt: new Date().toISOString(),
      category: 'ข่าวสาร',
      title: 'หัวข้อบทความใหม่',
      excerpt: '',
      image: { url: '/mock/images/blog-warm-up.jpg', alt: '' },
    })
  } else {
    section.items.push({
      id: 'item-' + Date.now(),
      category: 'หมวดหมู่',
      title: 'หัวข้อใหม่',
      description: '',
    })
  }
}

function uploadBrandLogo(event) {
  openCropper(event, content.value.brand, 'brand-logo', {
    aspect: 1,
    aspectLabel: '1:1 (โลโก้)',
    outputWidth: 512,
    preserveAlpha: true,
    title: 'ครอบตัดโลโก้ชมรม',
  })
}

function uploadLoginBg(event) {
  const holder = {
    get url() { return content.value.login.imageUrl },
    set url(v) { content.value.login.imageUrl = v },
  }
  openCropper(event, holder, 'login-bg', {
    aspect: 4 / 5,
    aspectLabel: '4:5 (ภาพหน้าเข้าสู่ระบบ)',
    outputWidth: 1200,
    title: 'ครอบตัดภาพพื้นหลังหน้าเข้าสู่ระบบ',
  })
}

function sectionSummary(section) {
  if (section.type === 'banner') return `${section.items?.length || 0} สไลด์`
  if (section.type === 'richText') return `${section.blocks?.length || 0} ย่อหน้า`
  if (section.type === 'events') return 'ดึงจากรายการกิจกรรมอัตโนมัติ'
  return `${section.items?.length || 0} รายการ`
}

function formatUpdatedAt(iso) {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })
}

onMounted(async () => {
  await loadHome()
  loading.value = false
})
</script>

<template>
  <section class="cms-view">
    <header class="page-heading">
      <div>
        <p class="page-eyebrow">HOME CMS</p>
        <h1>จัดการหน้าแรก</h1>
      </div>
      <div class="setup-header-actions">
        <button type="button" class="primary-button create-event-btn" :disabled="loading || saving || !content" @click="publishConfirmOpen = true">
          {{ saving ? 'กำลังบันทึก…' : 'บันทึก' }}
        </button>
      </div>
    </header>

    <div v-if="content" class="cms-status-bar">
      <span class="status-pill" :class="source === 'r2' ? 'status-open' : 'status-draft'">
        {{ source === 'r2' ? 'ใช้งานข้อมูลล่าสุดแล้ว' : 'กำลังใช้ข้อมูลตั้งต้น' }}
      </span>
      <span class="cms-updated">อัปเดตล่าสุด: {{ formatUpdatedAt(content.updatedAt) }}</span>
    </div>

    <p v-if="loading" class="muted" role="status">กำลังโหลดข้อมูลหน้าแรก…</p>

    <div v-else-if="content" class="cms-layout">
      <div class="cms-sections">
      <!-- 00: Top Navbar / Brand Editor -->
      <article class="cms-card" :class="{ 'is-open': editingId === '__brand__' }">
        <div class="cms-card-head" @click="toggleEdit('__brand__')">
          <div class="cms-card-title">
            <span class="cms-step-num">00</span>
            <div class="cms-title-stack">
              <h2>Top Navbar / โลโก้ชมรม</h2>
              <span class="cms-section-meta">{{ content.brand?.name || 'ชมรมกรีฑา มมส.' }}</span>
            </div>
          </div>
          <div class="cms-head-actions" @click.stop>
            <button type="button" class="cms-edit-btn" :class="{ 'is-active': editingId === '__brand__' }" @click="toggleEdit('__brand__')">
              {{ editingId === '__brand__' ? 'เสร็จสิ้น' : 'แก้ไข' }}
            </button>
          </div>
        </div>
        <div v-if="editingId === '__brand__' && content.brand" class="cms-editor-body">
          <div class="form-grid setup-fields">
            <label>ชื่อบน Navbar<input v-model="content.brand.name" maxlength="80" placeholder="ชมรมกรีฑา มมส."></label>
            <label>ชื่อรอง (ภาษาอังกฤษ)<input v-model="content.brand.subtitle" maxlength="80" placeholder="MSU ATHLETICS CLUB"></label>
            <div class="cms-upload-field span-all">
              <span class="cms-field-label">โลโก้ (ไม่บังคับ — หากไม่อัปโหลดจะใช้ไอคอนเริ่มต้น)</span>
              <div class="cms-upload-control">
                <img v-if="content.brand.logoUrl" :src="apiUrl(content.brand.logoUrl)" alt="" class="cms-logo-thumb" />
                <label class="secondary-button cms-upload-btn" :class="{ 'is-busy': uploadingKey === 'brand-logo' }">
                  <span>{{ uploadingKey === 'brand-logo' ? 'กำลังอัปโหลด…' : 'อัปโหลดโลโก้' }}</span>
                  <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="Boolean(uploadingKey)" @change="uploadBrandLogo($event)" />
                </label>
                <button v-if="content.brand.logoUrl" type="button" class="remove-button" @click="content.brand.logoUrl = ''">ลบโลโก้</button>
              </div>
            </div>
          </div>
        </div>
      </article>

      <article
        v-for="(section, secIdx) in content.sections"
        :key="section.id"
        class="cms-card"
        :class="{ 'is-disabled': !section.enabled, 'is-open': editingId === section.id }"
      >
        <!-- Compact Section Row Header -->
        <div class="cms-card-head" @click="toggleEdit(section.id)">
          <div class="cms-card-title">
            <span class="cms-step-num">{{ String(secIdx + 1).padStart(2, '0') }}</span>
            <div class="cms-title-stack">
              <h2>{{ sectionLabels[section.id] || section.title || section.id }}</h2>
              <span class="cms-section-meta">{{ sectionSummary(section) }}</span>
            </div>
          </div>
          <div class="cms-head-actions" @click.stop>
            <label class="cms-toggle" :title="section.enabled ? 'กำลังแสดงบนหน้าแรก' : 'ซ่อนอยู่'">
              <input v-model="section.enabled" type="checkbox">
              <span>{{ section.enabled ? 'แสดง' : 'ซ่อน' }}</span>
            </label>
            <button type="button" class="cms-edit-btn" :class="{ 'is-active': editingId === section.id }" @click="toggleEdit(section.id)">
              {{ editingId === section.id ? 'เสร็จสิ้น' : 'แก้ไข' }}
            </button>
          </div>
        </div>

        <!-- Inline Editor (opens cleanly when selected) -->
        <div v-if="editingId === section.id" class="cms-editor-body">
          <!-- Banner Editor -->
          <template v-if="section.type === 'banner'">
            <div v-for="(slide, idx) in section.items" :key="slide.id" class="cms-item-box">
              <div class="cms-item-box-head">
                <strong>สไลด์ที่ {{ idx + 1 }}</strong>
                <button v-if="section.items.length > 1" type="button" class="remove-button" @click="section.items.splice(idx, 1)">ลบสไลด์</button>
              </div>
              <div class="form-grid setup-fields">
                <label>Eyebrow<input v-model="slide.eyebrow"></label>
                <label>หัวข้อหลัก (Title)<input v-model="slide.title"></label>
                <label>หัวข้อรอง (Subtitle)<input v-model="slide.subtitle"></label>
                <div class="cms-upload-field">
                  <span class="cms-field-label">รูปพื้นหลัง</span>
                  <div class="cms-upload-control">
                    <img v-if="slide.image?.url" :src="apiUrl(slide.image.url)" alt="" class="cms-upload-thumb" />
                    <label class="secondary-button cms-upload-btn" :class="{ 'is-busy': uploadingKey === `banner-${slide.id}` }">
                      <span>{{ uploadingKey === `banner-${slide.id}` ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปใหม่' }}</span>
                      <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="Boolean(uploadingKey)" @change="openCropper($event, slide.image, `banner-${slide.id}`, { aspect: 16 / 9, aspectLabel: '16:9 (Banner)', outputWidth: 1600, title: 'ครอบตัดรูป Banner' })" />
                    </label>
                  </div>
                </div>
                <label class="span-all">คำอธิบาย<input v-model="slide.description"></label>
                <label>ข้อความปุ่มหลัก<input v-model="slide.cta.label"></label>
                <label>ลิงก์ปุ่มหลัก<input v-model="slide.cta.href"></label>
              </div>
            </div>
            <button type="button" class="secondary-button" @click="addSlide(section)">+ เพิ่มสไลด์</button>
          </template>

          <!-- History / Rich Text Editor -->
          <template v-else-if="section.type === 'richText'">
            <div class="form-grid setup-fields">
              <label>Eyebrow<input v-model="section.eyebrow"></label>
              <label>หัวข้อ<input v-model="section.title"></label>
              <div class="cms-upload-field span-all">
                <span class="cms-field-label">รูปประกอบ</span>
                <div class="cms-upload-control">
                  <img v-if="section.image?.url" :src="apiUrl(section.image.url)" alt="" class="cms-upload-thumb" />
                  <label class="secondary-button cms-upload-btn" :class="{ 'is-busy': uploadingKey === `section-${section.id}` }">
                    <span>{{ uploadingKey === `section-${section.id}` ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปใหม่' }}</span>
                    <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="Boolean(uploadingKey)" @change="openCropper($event, section.image, `section-${section.id}`, { aspect: 1.85, aspectLabel: '1.85:1 (ประวัติชมรม)', outputWidth: 1400, title: 'ครอบตัดรูปประกอบ' })" />
                  </label>
                </div>
              </div>
            </div>
            <div class="cms-paragraphs">
              <div v-for="(block, bIdx) in section.blocks" :key="bIdx" class="cms-para-row">
                <label>ย่อหน้าที่ {{ bIdx + 1 }}
                  <textarea v-model="block.text" rows="2"></textarea>
                </label>
                <button type="button" class="remove-button" @click="section.blocks.splice(bIdx, 1)">ลบ</button>
              </div>
              <button type="button" class="secondary-button" @click="addParagraph(section)">+ เพิ่มย่อหน้า</button>
            </div>
          </template>

          <!-- List Sections (Achievements / Events / Members / Blog) -->
          <template v-else>
            <div class="form-grid setup-fields">
              <label v-if="'eyebrow' in section">Eyebrow<input v-model="section.eyebrow"></label>
              <label>หัวข้อ<input v-model="section.title"></label>
            </div>
            <div v-if="section.type === 'events'" class="cms-auto-note">
              รายการกิจกรรมจะดึงอัตโนมัติจากเมนู “จัดการกิจกรรม”
            </div>
            <template v-else>
              <div v-for="(item, idx) in section.items" :key="item.id" class="cms-item-box">
                <div class="cms-item-box-head">
                  <strong>รายการที่ {{ idx + 1 }}: {{ item.title || item.name }}</strong>
                  <button type="button" class="remove-button" @click="section.items.splice(idx, 1)">ลบ</button>
                </div>
                <div class="form-grid setup-fields">
                  <label v-if="'name' in item">ชื่อ<input v-model="item.name"></label>
                  <label v-if="'title' in item">หัวข้อ<input v-model="item.title"></label>
                  <label v-if="'role' in item">ตำแหน่ง / หน้าที่<input v-model="item.role"></label>
                  <label v-if="'category' in item">หมวดหมู่<input v-model="item.category"></label>
                  <label v-if="'description' in item" class="span-all">คำอธิบาย<input v-model="item.description"></label>
                  <label v-if="'excerpt' in item" class="span-all">เกริ่นนำ<input v-model="item.excerpt"></label>
                  <div v-if="item.image" class="cms-upload-field span-all">
                    <span class="cms-field-label">รูปภาพ</span>
                    <div class="cms-upload-control">
                      <img v-if="item.image?.url" :src="apiUrl(item.image.url)" alt="" class="cms-upload-thumb" />
                      <label class="secondary-button cms-upload-btn" :class="{ 'is-busy': uploadingKey === `item-${item.id}` }">
                        <span>{{ uploadingKey === `item-${item.id}` ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปใหม่' }}</span>
                        <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="Boolean(uploadingKey)" @change="openCropper($event, item.image, `item-${item.id}`, section.type === 'members' ? { aspect: 4 / 5, aspectLabel: '4:5 (แนวตั้งสมาชิก)', outputWidth: 1000, title: 'ครอบตัดรูปสมาชิก' } : { aspect: 1.7, aspectLabel: '1.7:1 (การ์ด)', outputWidth: 1200, title: 'ครอบตัดรูปภาพ' })" />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
              <button type="button" class="secondary-button" @click="addItem(section)">+ เพิ่มรายการ</button>
            </template>
          </template>
        </div>
      </article>
      <!-- 07: Login Page Editor -->
      <article class="cms-card" :class="{ 'is-open': editingId === '__login__' }">
        <div class="cms-card-head" @click="toggleEdit('__login__')">
          <div class="cms-card-title">
            <span class="cms-step-num">{{ String((content.sections?.length || 0) + 1).padStart(2, '0') }}</span>
            <div class="cms-title-stack">
              <h2>หน้าเข้าสู่ระบบ (Login)</h2>
              <span class="cms-section-meta">{{ content.login?.title || 'MSU ATHLETICS' }} · {{ content.login?.allowGoogle !== false ? 'เปิด Google Login' : 'ปิด Google Login' }}</span>
            </div>
          </div>
          <div class="cms-head-actions" @click.stop>
            <button type="button" class="cms-edit-btn" :class="{ 'is-active': editingId === '__login__' }" @click="toggleEdit('__login__')">
              {{ editingId === '__login__' ? 'เสร็จสิ้น' : 'แก้ไข' }}
            </button>
          </div>
        </div>
        <div v-if="editingId === '__login__' && content.login" class="cms-editor-body">
          <div class="form-grid setup-fields">
            <div class="cms-upload-field span-all">
              <span class="cms-field-label">ภาพพื้นหลังฝั่งซ้าย (ไม่บังคับ — อัตราส่วน 4:5)</span>
              <div class="cms-upload-control">
                <img v-if="content.login.imageUrl" :src="apiUrl(content.login.imageUrl)" alt="" class="cms-login-thumb" />
                <label class="secondary-button cms-upload-btn" :class="{ 'is-busy': uploadingKey === 'login-bg' }">
                  <span>{{ uploadingKey === 'login-bg' ? 'กำลังอัปโหลด…' : 'อัปโหลดภาพพื้นหลัง' }}</span>
                  <input class="admin-visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" :disabled="Boolean(uploadingKey)" @change="uploadLoginBg($event)" />
                </label>
                <button v-if="content.login.imageUrl" type="button" class="remove-button" @click="content.login.imageUrl = ''">ใช้ภาพเริ่มต้น</button>
              </div>
            </div>
            <label class="span-all">ข้อความบนหัว (Kicker)<input v-model="content.login.kicker" maxlength="120" placeholder="TRACK & FIELD / MAHASARAKHAM UNIVERSITY"></label>
            <label>หัวข้อใหญ่ฝั่งซ้าย<input v-model="content.login.title" maxlength="80" placeholder="MSU ATHLETICS"></label>
            <label>หัวข้อรองฝั่งซ้าย<input v-model="content.login.subtitle" maxlength="120" placeholder="พบกันที่เส้นสตาร์ท"></label>
            <label>คำบรรยายมุมซ้ายล่าง<input v-model="content.login.captionLeft" maxlength="100" placeholder="ชมรมกรีฑา มหาวิทยาลัยมหาสารคาม"></label>
            <label>คำบรรยายมุมขวาล่าง<input v-model="content.login.captionRight" maxlength="60" placeholder="01 / CLUB ACCESS"></label>
            <label>หัวข้อฟอร์มเข้าสู่ระบบ<input v-model="content.login.heading" maxlength="80" placeholder="เข้าสู่ระบบ"></label>
            <label>คำอธิบายใต้หัวข้อ<input v-model="content.login.intro" maxlength="180" placeholder="เข้าสู่บัญชีเพื่อสมัครกิจกรรมวิ่งและดูรายการสมัครของคุณ"></label>
            <label class="cms-toggle span-all" style="justify-self: start; padding-top: 4px;">
              <input v-model="content.login.allowGoogle" type="checkbox">
              <span>แสดงปุ่มเข้าสู่ระบบด้วย Google</span>
            </label>
          </div>
        </div>
      </article>
      </div>

      <!-- Realtime Live Preview -->
      <aside class="cms-live-aside" aria-label="ตัวอย่างหน้าเว็บแบบเรียลไทม์">
        <div class="cms-live-head">
          <span class="cms-live-dot" aria-hidden="true"></span>
          <strong>ตัวอย่างหน้าเว็บ (Realtime)</strong>
        </div>
        <div class="cms-live-frame">
          <div v-if="content.brand" class="cms-lp-navbar">
            <img v-if="content.brand.logoUrl" :src="apiUrl(content.brand.logoUrl)" alt="" class="cms-lp-logo-img" />
            <span v-else class="cms-lp-logo-mark" aria-hidden="true"><AppIcon name="arrow-up-right" :size="13" /></span>
            <span class="cms-lp-brand-copy">
              <strong>{{ content.brand.name || 'ชมรมกรีฑา มมส.' }}</strong>
              <small>{{ content.brand.subtitle || 'MSU ATHLETICS CLUB' }}</small>
            </span>
          </div>
          <template v-for="sec in content.sections" :key="'pv-' + sec.id">
            <template v-if="sec.enabled">
              <div
                v-if="sec.type === 'banner' && sec.items?.[0]"
                class="cms-lp-banner"
                :style="{ backgroundImage: `linear-gradient(90deg, rgba(35,15,21,0.9), rgba(35,15,21,0.35)), url('${apiUrl(sec.items[0].image?.url || '')}')` }"
              >
                <small>{{ sec.items[0].eyebrow }}</small>
                <h4>{{ sec.items[0].title }}</h4>
                <p class="cms-lp-sub">{{ sec.items[0].subtitle }}</p>
                <p v-if="sec.items[0].description" class="cms-lp-desc">{{ sec.items[0].description }}</p>
                <span v-if="sec.items[0].cta?.label" class="cms-lp-cta">{{ sec.items[0].cta.label }}</span>
              </div>

              <div v-else-if="sec.type === 'richText'" class="cms-lp-section">
                <small v-if="sec.eyebrow" class="cms-lp-eyebrow">{{ sec.eyebrow }}</small>
                <h4>{{ sec.title }}</h4>
                <img v-if="sec.image?.url" :src="apiUrl(sec.image.url)" alt="" class="cms-lp-photo" />
                <p v-for="(block, bIdx) in sec.blocks" :key="bIdx" class="cms-lp-text">{{ block.text }}</p>
              </div>

              <div v-else class="cms-lp-section" :class="{ 'is-dark': sec.type === 'events' }">
                <small v-if="sec.eyebrow" class="cms-lp-eyebrow">{{ sec.eyebrow }}</small>
                <h4>{{ sec.title }}</h4>
                <div v-if="sec.items?.length" class="cms-lp-grid" :class="{ 'is-portrait': sec.type === 'members' }">
                  <div v-for="item in sec.items.slice(0, 4)" :key="'lp-' + item.id" class="cms-lp-mini">
                    <img v-if="item.image?.url" :src="apiUrl(item.image.url)" alt="" />
                    <strong>{{ item.title || item.name }}</strong>
                    <span v-if="item.role || item.category">{{ item.role || item.category }}</span>
                  </div>
                </div>
              </div>
            </template>
          </template>
        </div>

        <template v-if="content.login">
          <div class="cms-live-head cms-live-subhead">
            <span class="cms-live-dot" aria-hidden="true"></span>
            <strong>ตัวอย่างหน้าเข้าสู่ระบบ</strong>
          </div>
          <div class="cms-lp-login">
            <div
              class="cms-lp-login-left"
              :style="{ backgroundImage: `linear-gradient(180deg, rgba(38,22,25,0.28), rgba(38,15,21,0.9)), url('${apiUrl(content.login.imageUrl || '/mock/images/banner-track.jpg')}')` }"
            >
              <small>{{ content.login.kicker || 'TRACK & FIELD' }}</small>
              <strong>{{ content.login.title || 'MSU ATHLETICS' }}</strong>
              <span>{{ content.login.subtitle || 'พบกันที่เส้นสตาร์ท' }}</span>
            </div>
            <div class="cms-lp-login-right">
              <strong>{{ content.login.heading || 'เข้าสู่ระบบ' }}</strong>
              <p>{{ content.login.intro || 'เข้าสู่บัญชีเพื่อสมัครกิจกรรมวิ่ง' }}</p>
              <div class="cms-lp-field"></div>
              <div class="cms-lp-field"></div>
              <div v-if="content.login.allowGoogle !== false" class="cms-lp-google">Google</div>
              <div class="cms-lp-submit">เข้าสู่ระบบ</div>
            </div>
          </div>
        </template>
      </aside>
    </div>

    <ConfirmModal
      :open="publishConfirmOpen"
      title="ยืนยันบันทึกข้อมูลหน้าแรก"
      message="การเปลี่ยนแปลงทั้งหมดจะถูกบันทึกและแสดงผลบนหน้าเว็บไซต์หลักทันที"
      confirm-text="บันทึก"
      tone="primary"
      @confirm="publishToR2"
      @cancel="publishConfirmOpen = false"
    />
    <ResultModal
      :open="resultModal.open"
      :tone="resultModal.tone"
      :title="resultModal.title"
      :message="resultModal.message"
      @close="resultModal.open = false"
    />
    <ImageCropModal
      :open="cropState.open"
      :file="cropState.file"
      :aspect="cropState.aspect"
      :aspect-label="cropState.aspectLabel"
      :output-width="cropState.outputWidth"
      :preserve-alpha="cropState.preserveAlpha"
      :title="cropState.title"
      @confirm="onCropConfirmed"
      @cancel="cropState.open = false"
    />
  </section>
</template>

<style scoped>
.cms-status-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
}
.cms-updated { font-size: 12px; color: #7e7073; }
.cms-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(300px, 0.85fr);
  align-items: start;
  gap: 18px;
}
.cms-sections { display: grid; gap: 14px; }
.cms-live-aside {
  position: sticky;
  top: 16px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #ffffff;
  overflow: hidden;
  box-shadow: 0 8px 24px rgba(35, 15, 21, 0.06);
}
.cms-live-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  background: #fbf8f7;
  border-bottom: 1px solid #f0e8e6;
  font-size: 12.5px;
  color: #3d2e31;
}
.cms-live-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #16a34a;
  box-shadow: 0 0 0 3px #dcfce7;
}
.cms-live-frame {
  max-height: calc(100dvh - 140px);
  overflow-y: auto;
  display: grid;
}
.cms-lp-banner {
  padding: 20px 16px;
  background-size: cover;
  background-position: center;
  color: #ffffff;
  display: grid;
  gap: 3px;
}
.cms-lp-banner small { font-size: 9px; font-weight: 700; letter-spacing: 0.1em; color: #f2ccd4; text-transform: uppercase; }
.cms-lp-banner h4 { margin: 0; font-size: 20px; font-weight: 850; line-height: 1.15; }
.cms-lp-sub { margin: 0; font-size: 11.5px; font-weight: 700; color: #fff1f4; }
.cms-lp-desc { margin: 0; font-size: 10.5px; color: #e2cfd3; line-height: 1.45; }
.cms-lp-cta {
  justify-self: start;
  margin-top: 6px;
  padding: 4px 10px;
  border-radius: 3px;
  background: var(--wine);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}
.cms-lp-section {
  padding: 14px 16px;
  border-top: 1px solid #f0e8e6;
  display: grid;
  gap: 5px;
}
.cms-lp-section.is-dark { background: #230f15; color: #ffffff; border-top-color: #3a1d26; }
.cms-lp-section.is-dark .cms-lp-eyebrow { color: #f2ccd4; }
.cms-lp-eyebrow { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; color: var(--wine); text-transform: uppercase; }
.cms-lp-section h4 { margin: 0; font-size: 14px; font-weight: 800; }
.cms-lp-photo { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 4px; }
.cms-lp-text { margin: 0; font-size: 11px; color: #5b4c4f; line-height: 1.5; }
.cms-lp-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 2px;
}
.cms-lp-mini {
  display: grid;
  gap: 2px;
  padding: 6px;
  border-radius: 4px;
  background: #faf7f6;
  color: #271b1d;
  font-size: 10px;
}
.cms-lp-mini img { width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: 3px; }
.cms-lp-grid.is-portrait .cms-lp-mini img { aspect-ratio: 4 / 5; object-position: center top; }
.cms-lp-mini strong { font-size: 10.5px; line-height: 1.25; }
.cms-lp-mini span { font-size: 9.5px; color: #7e7073; }
@media (max-width: 1020px) {
  .cms-layout { grid-template-columns: 1fr; }
  .cms-live-aside { position: static; }
}

.cms-card {
  background: white;
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}
.cms-card:hover { border-color: #dfd1cf; }
.cms-card.is-open {
  border-color: #ebc2c9;
  box-shadow: 0 8px 20px rgba(35, 15, 21, 0.05);
}
.cms-card.is-disabled { opacity: 0.62; }

.cms-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  padding: 13px 16px;
  background: #ffffff;
  cursor: pointer;
}
.cms-card.is-open .cms-card-head {
  background: #fbf8f7;
  border-bottom: 1px solid #f0e8e6;
}
.cms-card-title { display: flex; align-items: center; gap: 12px; min-width: 0; }
.cms-step-num {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: #fbecef;
  color: var(--wine);
  font-size: 12px;
  font-weight: 850;
  flex: none;
}
.cms-title-stack { display: grid; gap: 1px; min-width: 0; }
.cms-title-stack h2 { font-size: 15px; font-weight: 800; line-height: 1.25; }
.cms-section-meta { font-size: 11.5px; color: #7e7073; }
.cms-head-actions { display: flex; align-items: center; gap: 12px; }
.cms-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: #5b4c4f;
  cursor: pointer;
  white-space: nowrap;
}
.cms-toggle input { width: auto; min-height: 0; accent-color: var(--wine); }

.cms-edit-btn {
  min-height: 32px;
  padding: 4px 14px;
  border: 1px solid #dfd5d3;
  border-radius: 4px;
  background: white;
  color: var(--wine);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.cms-edit-btn:hover { background: #fbecef; border-color: #ebc2c9; }
.cms-edit-btn.is-active { background: var(--wine); border-color: var(--wine); color: white; }

.cms-preview { padding: 14px 16px; }
.cms-banner-preview {
  padding: 24px 22px;
  border-radius: 4px;
  background-size: cover;
  background-position: center;
  color: white;
  display: grid;
  gap: 4px;
}
.cms-pv-eyebrow { font-size: 10px; font-weight: 800; letter-spacing: 0.1em; color: #f2ccd4; text-transform: uppercase; }
.cms-pv-eyebrow.is-dark { color: var(--wine); }
.cms-banner-preview h3 { font-size: 24px; font-weight: 850; }
.cms-pv-sub { font-size: 14px; font-weight: 700; color: #fff1f4; }
.cms-pv-desc { font-size: 12px; color: #e2cfd3; }
.cms-pv-count {
  justify-self: start;
  margin-top: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  font-size: 11px;
  font-weight: 700;
}

.cms-generic-preview { display: grid; gap: 6px; }
.cms-generic-preview h3 { font-size: 18px; font-weight: 800; }
.cms-pv-text { font-size: 13px; color: #5b4c4f; line-height: 1.6; }
.cms-pv-items { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.cms-pv-chip {
  padding: 3px 10px;
  border-radius: 4px;
  background: #f5efee;
  color: #3d2e31;
  font-size: 12px;
  font-weight: 600;
}

.cms-editor-body { display: grid; gap: 12px; padding: 16px; }
.cms-item-box {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid #ece2e0;
  border-radius: 4px;
  background: #fdfbfb;
}
.cms-item-box-head { display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
.cms-paragraphs { display: grid; gap: 10px; }
.cms-para-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 10px; }
.cms-auto-note {
  padding: 10px 12px;
  border-radius: 6px;
  background: #f8f4f3;
  border: 1px solid #ece2e0;
  color: #6f5f62;
  font-size: 12.5px;
}
.cms-upload-field {
  display: grid;
  gap: 6px;
}
.cms-field-label {
  font-size: 13px;
  font-weight: 700;
  color: #3d2e31;
}
.cms-upload-control {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.cms-upload-thumb {
  width: 96px;
  height: 54px;
  border-radius: 5px;
  border: 1px solid #e4dad8;
  object-fit: cover;
  background: #f5efee;
}
.cms-logo-thumb {
  width: 44px;
  height: 44px;
  border-radius: 6px;
  border: 1px solid #e4dad8;
  object-fit: contain;
  background: #ffffff;
}
.cms-lp-navbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 14px;
  background: #230f15;
  color: #ffffff;
  border-bottom: 1px solid #3a1d26;
}
.cms-lp-logo-mark {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  background: var(--wine);
  color: #ffffff;
  font-size: 14px;
  font-weight: 800;
  flex: none;
}
.cms-lp-logo-img {
  width: 24px;
  height: 24px;
  border-radius: 3px;
  object-fit: cover;
  flex: none;
}
.cms-lp-brand-copy { display: grid; line-height: 1.15; }
.cms-lp-brand-copy strong { font-size: 11px; font-weight: 800; }
.cms-lp-brand-copy small { font-size: 7px; letter-spacing: 0.1em; color: #e2cfd3; }
.cms-upload-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 6px 14px;
  font-size: 12.5px;
  cursor: pointer;
}
.cms-upload-btn.is-busy {
  opacity: 0.6;
  cursor: wait;
}
textarea {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid #e4dad8;
  border-radius: 4px;
  font: inherit;
  font-size: 13px;
  resize: vertical;
}
.cms-login-thumb {
  width: 48px;
  height: 60px;
  border-radius: 6px;
  border: 1px solid #e4dad8;
  object-fit: cover;
  background: #230f15;
}
.cms-live-subhead {
  margin-top: 14px;
}
.cms-lp-login {
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  border: 1px solid #e4dad8;
  border-radius: 6px;
  overflow: hidden;
  background: #ffffff;
  min-height: 150px;
}
.cms-lp-login-left {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 2px;
  padding: 12px;
  background-size: cover;
  background-position: center;
  color: #ffffff;
}
.cms-lp-login-left small {
  font-size: 7px;
  letter-spacing: 0.08em;
  opacity: 0.85;
}
.cms-lp-login-left strong {
  font-size: 13px;
  line-height: 1.1;
}
.cms-lp-login-left span {
  font-size: 9px;
  opacity: 0.9;
}
.cms-lp-login-right {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  padding: 12px;
}
.cms-lp-login-right strong {
  font-size: 11.5px;
  color: #230f15;
}
.cms-lp-login-right p {
  font-size: 8px;
  color: #715e62;
  line-height: 1.3;
  margin: 0 0 2px;
}
.cms-lp-field {
  height: 14px;
  border: 1px solid #e4dad8;
  border-radius: 3px;
  background: #faf7f6;
}
.cms-lp-google {
  height: 16px;
  display: grid;
  place-items: center;
  border: 1px solid #d7ccc9;
  border-radius: 3px;
  font-size: 7.5px;
  font-weight: 600;
  color: #3d2b2f;
}
.cms-lp-submit {
  height: 18px;
  display: grid;
  place-items: center;
  border-radius: 3px;
  background: #c22133;
  color: #ffffff;
  font-size: 8px;
  font-weight: 700;
}
</style>
