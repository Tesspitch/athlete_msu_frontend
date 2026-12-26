<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { mediaUrl } from '../media'
import HomeEvents from './HomeEvents.vue'

defineProps({ section: { type: Object, required: true } })

const sectionElement = ref(null)
const revealPending = ref(false)
let observer

onMounted(() => {
  if (!sectionElement.value || !('IntersectionObserver' in window)) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return
    revealPending.value = false
    observer.disconnect()
  }, { rootMargin: '0px 0px -24px 0px' })
  revealPending.value = true
  observer.observe(sectionElement.value)
})

onBeforeUnmount(() => observer?.disconnect())

const dateOptions = { timeZone: 'Asia/Bangkok' }
const publication = new Intl.DateTimeFormat('th-TH', { ...dateOptions, dateStyle: 'medium' })
</script>

<template>
  <section
    v-if="['richText', 'achievements', 'events', 'members', 'blog'].includes(section.type)"
    :id="section.id"
    ref="sectionElement"
    class="content-band"
    :class="['band-' + section.type, { 'reveal-pending': revealPending }]"
    :aria-labelledby="section.id + '-title'"
  >
    <div class="wrap" :class="{ 'history-grid': section.type === 'richText' }">
      <div class="section-intro">
        <p v-if="section.eyebrow" class="eyebrow">{{ section.eyebrow }}</p>
        <h2 :id="section.id + '-title'">{{ section.title }}</h2>
        <template v-if="section.type === 'richText'">
          <div class="rich-text">
            <template v-for="(block, index) in section.blocks" :key="index">
              <p v-if="block.type === 'paragraph'">{{ block.text }}</p>
              <img v-else-if="block.type === 'image' && block.url" :src="mediaUrl(block.url)" :alt="block.alt ?? ''" loading="lazy" />
            </template>
          </div>
          <ul v-if="section.tags?.length" class="tags" aria-label="หัวข้อ">
            <li v-for="tag in section.tags" :key="tag">{{ tag }}</li>
          </ul>
        </template>
      </div>

      <figure v-if="section.type === 'richText' && section.image?.url" class="history-photo">
        <img :src="mediaUrl(section.image.url)" :alt="section.image.alt ?? ''" loading="lazy" />
        <figcaption v-if="section.image.alt">{{ section.image.alt }}</figcaption>
      </figure>

      <HomeEvents v-if="section.type === 'events'" :section="section" />

      <div v-if="['achievements', 'members', 'blog'].includes(section.type)" class="card-grid">
        <article v-for="item in section.items" :key="item.id" class="content-card">
          <div v-if="item.image?.url" class="card-media">
            <img class="card-photo" :src="mediaUrl(item.image.url)" :alt="item.image.alt ?? ''" loading="lazy" />
          </div>
          <div class="card-body">
            <div class="card-meta">
              <span v-if="item.category || item.role">{{ item.category || item.role }}</span>
              <time v-if="item.publishedAt" :datetime="item.publishedAt">{{ publication.format(new Date(item.publishedAt)) }}</time>
            </div>
            <h3>{{ item.title || item.name }}</h3>
            <p v-if="item.description || item.excerpt">{{ item.description || item.excerpt }}</p>
          </div>
        </article>
      </div>
    </div>
  </section>
</template>
