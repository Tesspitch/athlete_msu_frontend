<script setup>
import EventMapCard from '../components/EventMapCard.vue'
import ShareEventButtons from '../components/ShareEventButtons.vue'
import { baseUrl } from '../account/authClient.js'

defineProps({
  event: { type: Object, required: true },
  statusLabel: { type: String, required: true },
})

const formatter = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})

function thaiDate(value) {
  if (!value) return 'ยังไม่ระบุ'
  const date = new Date(value + '+07:00')
  return Number.isFinite(date.getTime()) ? formatter.format(date) : value
}
</script>

<template>
  <section class="admin-panel">
    <div class="section-heading">
      <h2>ข้อมูลทั่วไป</h2>
      <span class="status" :class="{ positive: event.status === 'PUBLISHED' }">{{ statusLabel }}</span>
    </div>
    <dl class="read-grid">
      <div class="span-all"><dt>สถานที่</dt><dd>{{ event.location || 'ยังไม่ระบุสถานที่' }}</dd></div>
      <div><dt>ละติจูด (lat)</dt><dd>{{ event.lat || 'ยังไม่ระบุพิกัด' }}</dd></div>
      <div><dt>ลองจิจูด (long)</dt><dd>{{ event.long || 'ยังไม่ระบุพิกัด' }}</dd></div>
      <div><dt>วันเริ่มงาน</dt><dd>{{ thaiDate(event.startsAt) }}</dd></div>
      <div><dt>วันสิ้นสุดงาน</dt><dd>{{ thaiDate(event.endsAt) }}</dd></div>
      <div><dt>เปิดรับสมัคร</dt><dd>{{ thaiDate(event.registrationStartsAt) }}</dd></div>
      <div><dt>ปิดรับสมัคร</dt><dd>{{ thaiDate(event.registrationEndsAt) }}</dd></div>
    </dl>
    <div v-if="event.lat != null && event.long != null && event.lat !== '' && event.long !== ''" style="margin-top: 16px;">
      <EventMapCard :lat="event.lat" :long="event.long" :location-name="event.location" />
    </div>
    <div v-if="event.status === 'PUBLISHED' || event.status === 'COMPLETED'" style="margin-top: 12px;">
      <ShareEventButtons
        :url="`${baseUrl}register/?event=${encodeURIComponent(event.id)}`"
        :title="event.title"
        compact
      />
    </div>
  </section>
</template>
