export function newEvent() {
  return {
    id: crypto.randomUUID(),
    title: '',
    status: 'DRAFT',
    ageCalcRule: 'YEAR_DIFF',
    location: '',
    lat: '',
    long: '',
    startsAt: '',
    endsAt: '',
    registrationStartsAt: '',
    registrationEndsAt: '',
    description: { type: 'doc', content: [{ type: 'paragraph' }] },
    distances: [],
    registrations: [],
  }
}

export function validateEvent(event) {
  if (!event.title.trim()) return 'กรอกชื่อกิจกรรมในแท็บข้อมูลทั่วไป'
  const lat = String(event.lat ?? '').trim()
  const long = String(event.long ?? '').trim()
  if (Boolean(lat) !== Boolean(long)) return 'ระบุละติจูดและลองจิจูดคู่กัน หรือเว้นว่างทั้งสองช่อง'
  const decimal = /^-?\d{1,3}(?:\.\d{1,7})?$/
  if (lat && (!decimal.test(lat) || Math.abs(Number(lat)) > 90)) {
    return 'ละติจูดต้องอยู่ระหว่าง -90 ถึง 90 และมีทศนิยมไม่เกิน 7 ตำแหน่ง'
  }
  if (long && (!decimal.test(long) || Math.abs(Number(long)) > 180)) {
    return 'ลองจิจูดต้องอยู่ระหว่าง -180 ถึง 180 และมีทศนิยมไม่เกิน 7 ตำแหน่ง'
  }
  if (event.startsAt && event.endsAt && event.endsAt < event.startsAt) return 'วันสิ้นสุดงานต้องอยู่หลังวันเริ่มงาน'
  if (event.registrationStartsAt && event.registrationEndsAt && event.registrationEndsAt < event.registrationStartsAt) {
    return 'วันปิดสมัครต้องอยู่หลังวันเปิดสมัคร'
  }
  if (event.endsAt && event.registrationEndsAt && event.registrationEndsAt > event.endsAt) {
    return 'วันปิดรับสมัครต้องไม่อยู่หลังวันสิ้นสุดงาน'
  }
  if (event.endsAt && event.registrationStartsAt && event.registrationStartsAt > event.endsAt) {
    return 'วันเปิดรับสมัครต้องไม่อยู่หลังวันสิ้นสุดงาน'
  }

  if (event.status === 'PUBLISHED' && (
    !event.location.trim() || !event.startsAt || !event.endsAt ||
    !event.registrationStartsAt || !event.distances.length
  )) return 'ระบุสถานที่ วันเริ่มและวันสิ้นสุดงาน วันเปิดสมัคร และอย่างน้อยหนึ่งระยะก่อนเปลี่ยนเป็นเผยแพร่'

  if (
    event.status === 'PUBLISHED' &&
    event.distances.some((d) => Number(d.price) > 0) &&
    (event.promptpayRecipientId == null || event.promptpayRecipientId === '')
  ) {
    return 'กิจกรรมที่มีค่าสมัครมากกว่า 0 บาท ต้องเลือกบัญชีพร้อมเพย์ที่เปิดใช้งานก่อนเผยแพร่'
  }

  for (const distance of event.distances) {
    if (!distance.name.trim()) return 'กรอกชื่อระยะหรือประเภทกิจกรรมให้ครบ'
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(distance.price)) return 'ระบุค่าสมัครเป็นบาท ทศนิยมไม่เกิน 2 ตำแหน่ง'
    if (distance.capacity && (!/^\d+$/.test(distance.capacity) || Number(distance.capacity) < 1 || Number(distance.capacity) > 2147483647)) {
      return 'โควตาต้องเป็นจำนวนเต็มตั้งแต่ 1 ถึง 2,147,483,647 (หรือเว้นว่างหากไม่จำกัด)'
    }
    for (const item of distance.accessories) {
      if (!item.name.trim() || !String(item.type ?? '').trim()) return 'ระบุชื่อและประเภทของที่ระลึกให้ครบ'
    }
    if (Array.isArray(distance.ageGroups) && distance.ageGroups.length) {
      const buckets = new Map()
      for (const group of distance.ageGroups) {
        if (!String(group.name ?? '').trim()) return 'กรอกชื่อรุ่นอายุให้ครบ'
        const min = group.minAge === '' || group.minAge == null ? 0 : Number(group.minAge)
        const max = group.maxAge === '' || group.maxAge == null ? Infinity : Number(group.maxAge)
        if (Number.isNaN(min) || Number.isNaN(max) || min < 0 || max < 0 || min > max) {
          return `ช่วงอายุของรุ่น “${group.name || 'ใหม่'}” ไม่ถูกต้อง`
        }
        const key = group.genderId == null || group.genderId === '' ? 'ALL' : String(group.genderId)
        if (!buckets.has(key)) buckets.set(key, [])
        buckets.get(key).push({ name: group.name, min, max })
      }
      for (const list of buckets.values()) {
        const sorted = [...list].sort((a, b) => a.min - b.min || a.max - b.max)
        for (let i = 1; i < sorted.length; i += 1) {
          if (sorted[i].min <= sorted[i - 1].max) {
            return `ช่วงอายุของรุ่น “${sorted[i - 1].name}” และ “${sorted[i].name}” ซ้อนทับกัน`
          }
        }
      }
    }
  }
  return ''
}
