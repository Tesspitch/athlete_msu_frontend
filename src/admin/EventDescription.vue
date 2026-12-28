<script setup>
import { ref } from 'vue'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import { NodeSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { apiCredentials, apiUrl } from '../config/api.js'
import { optimizeImageFile } from '../utils/imageOptimize.js'

const description = defineModel({ type: Object, required: true })
const props = defineProps({ readOnly: Boolean })
const uploadError = ref('')
const uploading = ref(false)
const uploadProgress = ref('')
const mediaPath = '/api/admin/preview-media'

function clampWidth(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 100
  return Math.min(100, Math.max(25, Math.round(n)))
}

const EventImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      mediaKey: { default: null, rendered: false },
      width: {
        default: 100,
        parseHTML: (el) => {
          const raw = el.getAttribute('data-width') || el.style?.width || ''
          const match = /^(\d{2,3})%?$/.exec(String(raw).trim())
          return match ? clampWidth(match[1]) : 100
        },
        renderHTML: (attrs) => {
          const w = clampWidth(attrs.width)
          return {
            'data-width': String(w),
            style: `width: ${w}%; height: auto;`,
          }
        },
      },
    }
  },
})

function normalizeMediaUrls(node) {
  if (!node || typeof node !== 'object') return node
  if (node.type === 'image' && node.attrs?.src) {
    return {
      ...node,
      attrs: {
        ...node.attrs,
        src: apiUrl(node.attrs.src),
        width: clampWidth(node.attrs.width ?? 100),
      },
    }
  }
  if (Array.isArray(node.content)) {
    return { ...node, content: node.content.map(normalizeMediaUrls) }
  }
  return node
}

const isImageSelected = ref(false)
const selectedImageWidth = ref(100)
const selectedImagePos = ref(null)

function syncImageSelection(ed) {
  if (!ed) {
    isImageSelected.value = false
    selectedImagePos.value = null
    return
  }
  const { selection } = ed.state
  if (selection instanceof NodeSelection && selection.node?.type?.name === 'image') {
    isImageSelected.value = true
    selectedImagePos.value = selection.from
    selectedImageWidth.value = clampWidth(selection.node.attrs?.width ?? 100)
    return
  }
  if (ed.isActive('image')) {
    isImageSelected.value = true
    selectedImagePos.value = selection.from
    selectedImageWidth.value = clampWidth(ed.getAttributes('image')?.width ?? 100)
    return
  }
  isImageSelected.value = false
  selectedImagePos.value = null
}

const editor = useEditor({
  extensions: [StarterKit.configure({ link: false }), EventImage.configure({ allowBase64: false })],
  content: normalizeMediaUrls(description.value),
  editable: !props.readOnly,
  editorProps: {
    attributes: { 'aria-label': 'เนื้อหารายละเอียดกิจกรรม' },
    handleClickOn(view, pos, node, nodePos) {
      if (node.type?.name === 'image') {
        const tr = view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos))
        view.dispatch(tr)
        return true
      }
      return false
    },
  },
  onCreate: ({ editor: ed }) => syncImageSelection(ed),
  onSelectionUpdate: ({ editor: ed }) => syncImageSelection(ed),
  onTransaction: ({ editor: ed }) => syncImageSelection(ed),
  onUpdate: ({ editor: ed }) => {
    description.value = ed.getJSON()
    syncImageSelection(ed)
  },
})

function setImageWidth(width) {
  const ed = editor.value
  if (!ed || selectedImagePos.value == null) return
  const clamped = clampWidth(width)
  selectedImageWidth.value = clamped
  const { doc } = ed.state
  const pos = selectedImagePos.value
  const node = doc.nodeAt(pos)
  if (!node || node.type.name !== 'image') return
  const tr = ed.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, width: clamped })
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  ed.view.dispatch(tr)
  description.value = ed.getJSON()
}

function removeSelectedImage() {
  const ed = editor.value
  if (!ed || selectedImagePos.value == null) return
  const pos = selectedImagePos.value
  const node = ed.state.doc.nodeAt(pos)
  if (!node || node.type.name !== 'image') return
  const tr = ed.state.tr.delete(pos, pos + node.nodeSize)
  ed.view.dispatch(tr)
  isImageSelected.value = false
  selectedImagePos.value = null
  description.value = ed.getJSON()
}

async function uploadImage(event) {
  const input = event.target
  const files = Array.from(input.files || [])
  input.value = ''
  if (!files.length || uploading.value) return

  uploadError.value = ''
  const invalid = files.find(
    (f) => !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 4 * 1024 * 1024,
  )
  if (invalid) {
    uploadError.value = 'เลือกรูป JPEG, PNG หรือ WebP ขนาดไม่เกิน 4 MB ต่อไฟล์'
    return
  }

  uploading.value = true
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      uploadProgress.value = files.length > 1 ? `กำลังอัปโหลดรูป ${i + 1}/${files.length}…` : 'กำลังอัปโหลดรูป…'
      const optimized = await optimizeImageFile(file, { maxWidth: 1400, maxHeight: 1400, quality: 0.82 })
      const response = await fetch(apiUrl(mediaPath), { method: 'POST', credentials: apiCredentials, body: optimized })
      if (!response.ok) throw new Error('Upload failed')
      const media = await response.json()
      if (!media.key || !media.url?.startsWith(mediaPath + '/')) throw new Error('Invalid media response')

      // Use insertContent (appending a paragraph after) so inserting another image never overwrites the selected one
      const ed = editor.value
      if (!ed) break
      const insertPos = ed.state.selection.to
      ed.chain()
        .focus()
        .insertContentAt(insertPos, [
          {
            type: 'image',
            attrs: { src: apiUrl(media.url), mediaKey: media.key, alt: file.name, width: 100 },
          },
          { type: 'paragraph' },
        ])
        .run()
    }
  } catch {
    uploadError.value = 'อัปโหลดรูปไม่สำเร็จ ตรวจว่าเซิร์ฟเวอร์ทดสอบ R2 เปิดอยู่และไฟล์เป็นรูปที่รองรับ'
  } finally {
    uploading.value = false
    uploadProgress.value = ''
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
          <label class="upload-label" :title="uploading ? uploadProgress || 'กำลังอัปโหลดรูป' : 'เพิ่มรูปภาพ (เลือกได้หลายรูป)'">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="9" r="1.5" /><path d="m3 17 5-4 4 3 4-5 5 5" /></svg>
            <span class="upload-label-text">เพิ่มรูปภาพ</span>
            <input class="admin-visually-hidden" type="file" aria-label="เพิ่มรูปภาพ" accept="image/jpeg,image/png,image/webp" multiple :disabled="uploading" @change="uploadImage">
          </label>
        </div>
      </div>

      <div v-if="!readOnly && isImageSelected" class="img-size-bar" role="toolbar" aria-label="ปรับขนาดรูปภาพที่เลือก">
        <span class="img-size-label">ขนาดรูป</span>
        <div class="img-size-presets">
          <button
            v-for="preset in [25, 50, 75, 100]"
            :key="preset"
            type="button"
            class="img-size-btn"
            :class="{ 'is-active': selectedImageWidth === preset }"
            @click="setImageWidth(preset)"
          >
            {{ preset }}%
          </button>
        </div>
        <input
          type="range"
          min="25"
          max="100"
          step="5"
          :value="selectedImageWidth"
          aria-label="ปรับความกว้างรูปภาพเป็นเปอร์เซ็นต์"
          class="img-size-slider"
          @input="setImageWidth($event.target.value)"
        >
        <span class="img-size-value">{{ selectedImageWidth }}%</span>
        <button type="button" class="img-remove-btn" @click="removeSelectedImage">ลบรูป</button>
      </div>

      <EditorContent :editor="editor" />
    </div>
    <p v-if="!readOnly" class="muted field-note">เลือกได้หลายรูปพร้อมกัน · คลิกที่รูปในช่องรายละเอียดเพื่อปรับขนาด (25%–100%) หรือลบออก</p>
    <p v-if="uploading" class="muted field-note" role="status">{{ uploadProgress || 'กำลังอัปโหลดรูป…' }}</p>
    <p v-if="uploadError" class="message message-error" role="alert">{{ uploadError }}</p>
  </section>
</template>

<style scoped>
.img-size-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 8px 12px;
  background: #fdf6f7;
  border-bottom: 1px solid #ecd9dd;
}

.img-size-label {
  font-size: 12px;
  font-weight: 700;
  color: #5d4c4f;
}

.img-size-presets {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.img-size-btn {
  min-height: 26px;
  padding: 2px 9px;
  border: 1px solid #e4d4d7;
  border-radius: 999px;
  background: #ffffff;
  color: #4f4144;
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.img-size-btn:hover {
  border-color: #c22133;
  color: #c22133;
}

.img-size-btn.is-active {
  background: #c22133;
  border-color: #c22133;
  color: #ffffff;
}

.img-size-slider {
  flex: 1 1 110px;
  max-width: 180px;
  accent-color: #c22133;
  cursor: pointer;
}

.img-size-value {
  min-width: 36px;
  font-size: 12px;
  font-weight: 700;
  color: #c22133;
  font-variant-numeric: tabular-nums;
}

.img-remove-btn {
  margin-left: auto;
  min-height: 26px;
  padding: 2px 10px;
  border: 1px solid #f3c4c0;
  border-radius: 6px;
  background: #ffffff;
  color: #b42318;
  font: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}

.img-remove-btn:hover {
  background: #fef3f2;
  border-color: #e6958e;
}

:deep(.ProseMirror img) {
  display: block;
  max-width: 100%;
  height: auto;
  object-fit: contain;
  background: #faf7f6;
  border-radius: 6px;
  margin: 10px 0;
  border: 1px solid #ece2e0;
  cursor: pointer;
  transition: outline-color 0.12s ease, box-shadow 0.12s ease;
}

:deep(.ProseMirror img.ProseMirror-selectednode) {
  outline: 2px solid #c22133;
  outline-offset: 2px;
  box-shadow: 0 6px 18px rgba(194, 33, 51, 0.16);
}
</style>
