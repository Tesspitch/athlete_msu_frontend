<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  open: Boolean,
  file: { type: [File, Blob, Object], default: null },
  aspect: { type: Number, default: 16 / 9 },
  title: { type: String, default: 'ครอบตัดรูปภาพ' },
  aspectLabel: { type: String, default: '16:9' },
  outputWidth: { type: Number, default: 1600 },
  quality: { type: Number, default: 0.84 },
  preserveAlpha: Boolean,
})

const emit = defineEmits(['confirm', 'cancel'])

const stageRef = ref(null)
const imgUrl = ref('')
const natW = ref(0)
const natH = ref(0)
const zoom = ref(1)
const offsetX = ref(0)
const offsetY = ref(0)
const dragging = ref(false)
const processing = ref(false)

let dragStartX = 0
let dragStartY = 0
let startOffX = 0
let startOffY = 0

function revokeUrl() {
  if (imgUrl.value) {
    URL.revokeObjectURL(imgUrl.value)
    imgUrl.value = ''
  }
}

watch(
  () => [props.open, props.file],
  ([open, file]) => {
    revokeUrl()
    if (!open || !file) return
    zoom.value = 1
    offsetX.value = 0
    offsetY.value = 0
    natW.value = 0
    natH.value = 0
    imgUrl.value = URL.createObjectURL(file)
  },
  { immediate: true },
)

onBeforeUnmount(revokeUrl)

function onImageLoad(event) {
  const img = event.target
  natW.value = img.naturalWidth
  natH.value = img.naturalHeight
  clampOffsets()
}

function getStageMetrics() {
  const el = stageRef.value
  if (!el || !natW.value || !natH.value) return null
  const stageW = el.clientWidth
  const stageH = el.clientHeight
  // Base scale so image always covers the entire crop frame
  const baseScale = Math.max(stageW / natW.value, stageH / natH.value)
  const scale = baseScale * zoom.value
  const drawW = natW.value * scale
  const drawH = natH.value * scale
  const maxX = Math.max(0, (drawW - stageW) / 2)
  const maxY = Math.max(0, (drawH - stageH) / 2)
  return { stageW, stageH, drawW, drawH, maxX, maxY, scale }
}

function clampOffsets() {
  const m = getStageMetrics()
  if (!m) return
  offsetX.value = Math.max(-m.maxX, Math.min(m.maxX, offsetX.value))
  offsetY.value = Math.max(-m.maxY, Math.min(m.maxY, offsetY.value))
}

watch(zoom, () => clampOffsets())

const minZoom = computed(() => {
  if (!natW.value || !natH.value) return 1
  const imgRatio = natW.value / natH.value
  return Number(Math.min(1, imgRatio / props.aspect, props.aspect / imgRatio).toFixed(3))
})

const imageStyle = computed(() => {
  if (!natW.value || !natH.value) return { opacity: 0 }
  const imgRatio = natW.value / natH.value
  const isWider = imgRatio > props.aspect
  const baseW = isWider ? `${(imgRatio / props.aspect) * 100}%` : '100%'
  const baseH = isWider ? '100%' : `${(props.aspect / imgRatio) * 100}%`
  return {
    width: baseW,
    height: baseH,
    transform: `translate(-50%, -50%) translate(${offsetX.value}px, ${offsetY.value}px) scale(${zoom.value})`,
  }
})

function onPointerDown(event) {
  if (!imgUrl.value) return
  dragging.value = true
  dragStartX = event.clientX
  dragStartY = event.clientY
  startOffX = offsetX.value
  startOffY = offsetY.value
  event.currentTarget.setPointerCapture?.(event.pointerId)
}

function onPointerMove(event) {
  if (!dragging.value) return
  offsetX.value = startOffX + (event.clientX - dragStartX)
  offsetY.value = startOffY + (event.clientY - dragStartY)
  clampOffsets()
}

function onPointerUp() {
  dragging.value = false
}

function onWheel(event) {
  event.preventDefault()
  const delta = event.deltaY > 0 ? -0.08 : 0.08
  zoom.value = Math.max(minZoom.value, Math.min(3, Number((zoom.value + delta).toFixed(3))))
}

function fitWholeImage() {
  zoom.value = minZoom.value
  offsetX.value = 0
  offsetY.value = 0
}

function resetPosition() {
  zoom.value = 1
  offsetX.value = 0
  offsetY.value = 0
}

async function applyCrop() {
  if (processing.value || !props.file || !natW.value || !natH.value) return
  const m = getStageMetrics()
  if (!m) return
  processing.value = true
  try {
    const stageRatio = m.stageW / m.stageH
    const outW = Math.min(props.outputWidth, Math.max(640, Math.round(m.stageW / m.scale)))
    const outH = Math.max(1, Math.round(outW / stageRatio))
    const k = outW / m.stageW

    const bitmap = await createImageBitmap(props.file)
    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close?.()
      emit('confirm', props.file)
      return
    }
    if (!props.preserveAlpha) {
      if (zoom.value < 0.999) {
        ctx.fillStyle = '#1b0d11'
        ctx.fillRect(0, 0, outW, outH)
        const coverScale = Math.max(outW / natW.value, outH / natH.value) * 1.12
        const bgW = natW.value * coverScale
        const bgH = natH.value * coverScale
        ctx.save()
        ctx.filter = 'blur(22px) brightness(0.78)'
        ctx.drawImage(bitmap, (outW - bgW) / 2, (outH - bgH) / 2, bgW, bgH)
        ctx.restore()
      } else {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, outW, outH)
      }
    }
    const dstW = m.drawW * k
    const dstH = m.drawH * k
    const dstX = (m.stageW / 2 - m.drawW / 2 + offsetX.value) * k
    const dstY = (m.stageH / 2 - m.drawH / 2 + offsetY.value) * k
    ctx.drawImage(bitmap, 0, 0, natW.value, natH.value, dstX, dstY, dstW, dstH)
    bitmap.close?.()

    const outType = 'image/webp'
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, outType, props.quality))
    if (!blob) {
      emit('confirm', props.file)
      return
    }
    const baseName = (props.file.name || 'image').replace(/\.[^.]+$/, '')
    const croppedFile = new File([blob], `${baseName}.webp`, {
      type: blob.type || outType,
      lastModified: Date.now(),
    })
    emit('confirm', croppedFile)
  } finally {
    processing.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="ic-fade">
      <div v-if="open" class="ic-backdrop" role="dialog" aria-modal="true" :aria-label="title" @click.self="emit('cancel')">
        <div class="ic-card">
          <div class="ic-head">
            <div>
              <h3>{{ title }}</h3>
              <p>ลากรูปเพื่อเลือกตำแหน่งที่ต้องการ · สัดส่วนถูกล็อกที่ <strong>{{ aspectLabel }}</strong></p>
            </div>
            <button type="button" class="ic-close" aria-label="ปิด" :disabled="processing" @click="emit('cancel')"><AppIcon name="x" :size="18" /></button>
          </div>

          <div
            ref="stageRef"
            class="ic-stage"
            :class="{ 'is-dragging': dragging, 'is-alpha': preserveAlpha }"
            :style="{ aspectRatio: String(aspect), width: `min(100%, calc(55dvh * ${aspect}))` }"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
            @wheel="onWheel"
          >
            <img
              v-if="imgUrl && !preserveAlpha && zoom < 0.999"
              :src="imgUrl"
              alt=""
              class="ic-bg-blur"
              aria-hidden="true"
              draggable="false"
            />
            <img
              v-if="imgUrl"
              :src="imgUrl"
              alt=""
              class="ic-img"
              :style="imageStyle"
              draggable="false"
              @load="onImageLoad"
            />
            <div class="ic-grid" aria-hidden="true"></div>
          </div>

          <div class="ic-controls">
            <label class="ic-zoom">
              <span>ซูม {{ Math.round(zoom * 100) }}%</span>
              <input v-model.number="zoom" type="range" :min="minZoom" max="3" step="0.02" />
            </label>
            <div class="ic-fit-btns">
              <button v-if="minZoom < 0.99" type="button" class="ic-reset" :class="{ 'is-active': Math.abs(zoom - minZoom) < 0.02 }" @click="fitWholeImage">พอดีทั้งภาพ</button>
              <button type="button" class="ic-reset" :class="{ 'is-active': Math.abs(zoom - 1) < 0.02 && !offsetX && !offsetY }" @click="resetPosition">เต็มกรอบ</button>
            </div>
          </div>

          <div class="ic-actions">
            <button type="button" class="ic-btn ic-btn-outline" :disabled="processing" @click="emit('cancel')">ยกเลิก</button>
            <button type="button" class="ic-btn ic-btn-primary" :disabled="processing || !natW" @click="applyCrop">
              {{ processing ? 'กำลังตัดและอัปโหลด…' : 'ใช้รูปนี้และอัปโหลด' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.ic-backdrop {
  position: fixed;
  inset: 0;
  z-index: 110;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(25, 11, 16, 0.72);
  backdrop-filter: blur(2px);
}

.ic-card {
  width: min(100%, 560px);
  max-height: 92dvh;
  overflow-y: auto;
  display: grid;
  gap: 14px;
  padding: 20px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #ece2e0;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
}

.ic-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.ic-head h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 850;
  color: #271b1d;
}

.ic-head p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: #6f5f62;
}

.ic-close {
  border: 0;
  background: transparent;
  color: #6f5f62;
  font-size: 18px;
  padding: 2px 6px;
  cursor: pointer;
}

.ic-stage {
  position: relative;
  width: 100%;
  margin-inline: auto;
  overflow: hidden;
  border-radius: 6px;
  background: #1b0d11;
  border: 2px solid #c22133;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.ic-stage.is-alpha {
  background-image:
    linear-gradient(45deg, #e5e7eb 25%, transparent 25%),
    linear-gradient(-45deg, #e5e7eb 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, #e5e7eb 75%),
    linear-gradient(-45deg, transparent 75%, #e5e7eb 75%);
  background-size: 16px 16px;
  background-position: 0 0, 0 8px, 8px -8px, -8px 0;
  background-color: #ffffff;
}

.ic-stage.is-dragging { cursor: grabbing; }

.ic-img {
  position: absolute;
  top: 50%;
  left: 50%;
  max-width: none;
  max-height: none;
  pointer-events: none;
  transform-origin: center;
}

.ic-grid {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background-image:
    linear-gradient(to right, rgba(255, 255, 255, 0.25) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(255, 255, 255, 0.25) 1px, transparent 1px);
  background-size: 33.333% 33.333%;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
}

.ic-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.ic-zoom {
  flex: 1;
  min-width: 180px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 700;
  color: #3d2e31;
}

.ic-zoom input[type='range'] {
  flex: 1;
  accent-color: #c22133;
}

.ic-fit-btns {
  display: flex;
  gap: 6px;
}

.ic-reset {
  border: 1px solid #e4dad8;
  border-radius: 5px;
  background: #ffffff;
  color: #5b4c4f;
  padding: 5px 10px;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.ic-reset.is-active {
  border-color: #c22133;
  background: #fbecef;
  color: #c22133;
}

.ic-bg-blur {
  position: absolute;
  inset: -8%;
  width: 116%;
  height: 116%;
  object-fit: cover;
  filter: blur(16px) brightness(0.78);
  pointer-events: none;
}

.ic-reset:hover { background: #faf5f4; color: #271b1d; }

.ic-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.ic-btn {
  min-height: 38px;
  padding: 7px 16px;
  border-radius: 6px;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.ic-btn-outline { border: 1px solid #dfd5d3; background: #ffffff; color: #271b1d; }
.ic-btn-primary { border: 1px solid #c22133; background: #c22133; color: #ffffff; }
.ic-btn-primary:hover:not(:disabled) { background: #a4192a; }
.ic-btn:disabled { opacity: 0.55; cursor: wait; }

.ic-fade-enter-active,
.ic-fade-leave-active { transition: opacity 0.16s ease; }
.ic-fade-enter-from,
.ic-fade-leave-to { opacity: 0; }
</style>
