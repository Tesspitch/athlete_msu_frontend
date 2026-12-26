<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { mediaUrl } from '../media'
import AppIcon from './AppIcon.vue'

const props = defineProps({ section: { type: Object, required: true } })
const slideInterval = 5000
const activeIndex = ref(0)
const paused = ref(false)
const pageVisible = ref(false)
const copyHasFocus = ref(false)
const slide = computed(() => props.section.items[activeIndex.value])
const canRotate = computed(() =>
  props.section.items.length > 1 && pageVisible.value && !paused.value && !copyHasFocus.value,
)

function moveSlide(offset) {
  const count = props.section.items.length
  activeIndex.value = (activeIndex.value + offset + count) % count
}

function updatePageVisibility() {
  pageVisible.value = !document.hidden
}

onMounted(() => {
  paused.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  updatePageVisibility()
  document.addEventListener('visibilitychange', updatePageVisibility)
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', updatePageVisibility)
})

watch([canRotate, activeIndex], ([rotating], _previous, onCleanup) => {
  if (!rotating) return
  const timer = window.setTimeout(() => moveSlide(1), slideInterval)
  onCleanup(() => window.clearTimeout(timer))
})
</script>

<template>
  <section :id="section.id" class="hero" aria-label="แนะนำชมรม">
    <div class="hero-media" aria-hidden="true">
      <template v-for="(item, index) in section.items" :key="item.id">
        <img
          v-if="item.image?.url"
          class="hero-image"
          :class="{ 'is-active': item.id === slide.id }"
          :src="mediaUrl(item.image.url)"
          alt=""
          :fetchpriority="index === 0 ? 'high' : 'low'"
          :loading="index === 0 ? 'eager' : 'lazy'"
          decoding="async"
        />
      </template>
    </div>
    <div class="wrap hero-inner">
      <div
        class="hero-copy"
        :aria-live="canRotate ? 'off' : 'polite'"
        @focusin="copyHasFocus = true"
        @focusout="copyHasFocus = $event.currentTarget.contains($event.relatedTarget)"
      >
        <div :key="slide.id" class="hero-slide">
          <p v-if="slide.eyebrow" class="eyebrow">{{ slide.eyebrow }}</p>
          <h1>{{ slide.title }}</h1>
          <p v-if="slide.subtitle" class="hero-subtitle">{{ slide.subtitle }}</p>
          <p v-if="slide.description" class="hero-description">{{ slide.description }}</p>
          <div class="hero-actions">
            <a v-if="slide.cta?.href" class="button button-primary" :href="slide.cta.href">{{ slide.cta.label }} <AppIcon name="arrow-up-right" :size="16" /></a>
            <a v-if="slide.secondaryCta?.href" class="button button-outline" :href="slide.secondaryCta.href">{{ slide.secondaryCta.label }} <AppIcon name="arrow-down" :size="16" /></a>
          </div>
        </div>
      </div>
      <div v-if="section.items.length > 1" class="hero-controls">
        <div class="slide-position">
          <span>{{ String(activeIndex + 1).padStart(2, '0') }} / {{ String(section.items.length).padStart(2, '0') }}</span>
          <i v-for="item in section.items" :key="item.id" :class="{ current: slide.id === item.id }" aria-hidden="true"></i>
        </div>
        <div class="slide-buttons">
          <button
            type="button"
            class="slide-playback"
            :aria-label="paused ? 'เริ่มสลับแบนเนอร์อัตโนมัติ' : 'หยุดสลับแบนเนอร์อัตโนมัติ'"
            @click="paused = !paused"
          >
            <svg v-if="paused" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M5 2.5 13.5 8 5 13.5z" /></svg>
            <svg v-else width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M4 3h2.5v10H4zm5.5 0H12v10H9.5z" /></svg>
          </button>
          <button type="button" aria-label="แบนเนอร์ก่อนหน้า" @click="moveSlide(-1)"><AppIcon name="chevron-left" :size="18" /></button>
          <button type="button" aria-label="แบนเนอร์ถัดไป" @click="moveSlide(1)"><AppIcon name="chevron-right" :size="18" /></button>
        </div>
      </div>
    </div>
  </section>
</template>
