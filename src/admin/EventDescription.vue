<script setup>
import { ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { apiCredentials, apiUrl } from '../config/api.js'
import { optimizeImageFile } from '../utils/imageOptimize.js'

const description = defineModel({ type: Object, required: true })
const props = defineProps({ readOnly: Boolean })
const uploadError = ref('')
const uploading = ref(false)
const mediaPath = '/api/admin/preview-media'
const EventImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), mediaKey: { default: null, rendered: false } }
  },
})
function normalizeMediaUrls(node) {
  if (!node || typeof node !== 'object') return node
  if (node.type === 'image' && node.attrs?.src) {
    return {
      ...node,
      attrs: { ...node.attrs, src: apiUrl(node.attrs.src) },
    }
  }
  if (Array.isArray(node.content)) {
    return { ...node, content: node.content.map(normalizeMediaUrls) }
  }
  return node
}

const editor = useEditor({
  extensions: [StarterKit.configure({ link: false }), EventImage.configure({ allowBase64: false })],
  content: normalizeMediaUrls(description.value),
  editable: !props.readOnly,
  editorProps: { attributes: { 'aria-label': 'เนื้อหารายละเอียดกิจกรรม' } },
  onUpdate: ({ editor }) => { description.value = editor.getJSON() },
})

async function uploadImage(event) {
  const input = event.target
  const [file] = input.files
  input.value = ''
  if (!file || uploading.value) return

  uploadError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4 * 1024 * 1024) {
    uploadError.value = 'เลือกรูป JPEG, PNG หรือ WebP ขนาดไม่เกิน 4 MB'
    return
  }

  uploading.value = true
  try {
    const optimized = await optimizeImageFile(file, { maxWidth: 1400, maxHeight: 1400, quality: 0.82 })
    const response = await fetch(apiUrl(mediaPath), { method: 'POST', credentials: apiCredentials, body: optimized })
    if (!response.ok) throw new Error('Upload failed')
    const media = await response.json()
    if (!media.key || !media.url?.startsWith(mediaPath + '/')) throw new Error('Invalid media response')
    editor.value?.chain().focus().setImage({ src: apiUrl(media.url), mediaKey: media.key, alt: file.name }).run()
  } catch {
    uploadError.value = 'อัปโหลดรูปไม่สำเร็จ ตรวจว่าเซิร์ฟเวอร์ทดสอบ R2 เปิดอยู่และไฟล์เป็นรูปที่รองรับ'
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <section class="admin-panel">
    <div v-if="readOnly" class="section-heading">
      <h2>รายละเอียดกิจกรรม</h2>
    </div>
    <div v-if="editor" :class="readOnly ? 'description-preview' : 'rich-editor'" :aria-busy="uploading">
      <div v-if="!readOnly" class="editor-toolbar" role="group" aria-label="เครื่องมือจัดรูปแบบ">
        <div class="editor-tool-group">
          <button type="button" title="หัวข้อ" aria-label="หัวข้อ" :aria-pressed="editor.isActive('heading', { level: 2 })" @click="editor.chain().focus().toggleHeading({ level: 2 }).run()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14M19 5v14M5 12h14" /></svg>
          </button>
          <button type="button" title="ตัวหนา" aria-label="ตัวหนา" :aria-pressed="editor.isActive('bold')" @click="editor.chain().focus().toggleBold().run()">
            <svg viewBox="0 0 24 24" stroke-width="2.8" aria-hidden="true"><path d="M6 12h8a3.5 3.5 0 0 1 0 7H6V5h7a3.5 3.5 0 0 1 0 7" /></svg>
          </button>
          <button type="button" title="ตัวเอียง" aria-label="ตัวเอียง" :aria-pressed="editor.isActive('italic')" @click="editor.chain().focus().toggleItalic().run()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5h7M5 19h7M14 5l-4 14" /></svg>
          </button>
        </div>
        <div class="editor-tool-group">
          <button type="button" title="รายการหัวข้อย่อย" aria-label="รายการหัวข้อย่อย" :aria-pressed="editor.isActive('bulletList')" @click="editor.chain().focus().toggleBulletList().run()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5h11M9 12h11M9 19h11" /><circle cx="4" cy="5" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="19" r="1" /></svg>
          </button>
          <button type="button" title="รายการลำดับเลข" aria-label="รายการลำดับเลข" :aria-pressed="editor.isActive('orderedList')" @click="editor.chain().focus().toggleOrderedList().run()">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6h10M10 12h10M10 18h10M3 5l2-1v5M3.5 9h3M3 15a1.8 1.8 0 1 1 3 1.4L3 20h4" /></svg>
          </button>
        </div>
        <div class="editor-tool-group">
          <label class="upload-label" :title="uploading ? 'กำลังอัปโหลดรูป' : 'เพิ่มรูป'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m3 17 5-4 4 3 4-5 5 5" /></svg>
            <span class="upload-label-text">รูปภาพ</span>
            <input class="admin-visually-hidden" type="file" aria-label="เพิ่มรูป" accept="image/jpeg,image/png,image/webp" :disabled="uploading" @change="uploadImage">
          </label>
        </div>
      </div>
      <EditorContent :editor="editor" />
    </div>
    <p v-if="uploading" class="muted field-note" role="status">กำลังอัปโหลดรูป…</p>
    <p v-if="uploadError" class="message message-error" role="alert">{{ uploadError }}</p>
  </section>
</template>

<style scoped>
:deep(.ProseMirror img) {
  display: block;
  width: 100%;
  max-width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: contain;
  background: #faf7f6;
  border-radius: 6px;
  margin: 10px 0;
  border: 1px solid #ece2e0;
}
</style>
