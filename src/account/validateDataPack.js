export function sanitizeDigits(value, maxLength) {
  return String(value ?? '').replace(/\D/g, '').slice(0, maxLength)
}

export function sanitizeNoDigits(value, maxLength) {
  return String(value ?? '').replace(/\d+/g, '').slice(0, maxLength)
}

export function validateDataPackForm(input) {
  if (!input || typeof input !== 'object') return 'ข้อมูลไม่ถูกต้อง'
  const firstname = String(input.firstname ?? '').trim()
  const lastname = String(input.lastname ?? '').trim()
  const nid = String(input.nid ?? '').replace(/\D/g, '')
  const tel = String(input.tel ?? '').trim()
  const birthday = String(input.birthday ?? '').trim()
  const email = String(input.email ?? '').trim()
  const addr1 = String(input.addr1 ?? '').trim()
  const addr2 = String(input.addr2 ?? '').trim()
  const emergencyName = String(input.emergencyName ?? '').trim()
  const emergencyTel = String(input.emergencyTel ?? '').trim()
  const emergencyRelation = String(input.emergencyRelation ?? '').trim()

  if (!firstname || firstname.length > 155) return 'กรุณากรอกชื่อจริง (ไม่เกิน 155 ตัวอักษร)'
  if (/\d/.test(firstname)) return 'ชื่อจริงต้องไม่มีตัวเลข'
  if (!lastname || lastname.length > 155) return 'กรุณากรอกนามสกุล (ไม่เกิน 155 ตัวอักษร)'
  if (/\d/.test(lastname)) return 'นามสกุลต้องไม่มีตัวเลข'
  if (!/^\d{13}$/.test(nid)) return 'เลขบัตรประชาชนต้องเป็นตัวเลข 13 หลักเท่านั้น'
  if (!/^0\d{8,9}$/.test(tel)) return 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthday)) return 'กรุณาเลือกวันเกิดให้ถูกต้อง'
  const bDate = new Date(`${birthday}T00:00:00Z`)
  if (Number.isNaN(bDate.getTime()) || bDate.toISOString().slice(0, 10) !== birthday) {
    return 'วันเกิดไม่ถูกต้อง'
  }
  const todayIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10)
  if (birthday > todayIso) return 'วันเกิดต้องไม่เกินวันที่ปัจจุบัน'
  if (email && (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return 'รูปแบบอีเมลไม่ถูกต้อง'
  }
  if (!input.genderId || !input.bloodId || !input.subdistId) {
    return 'กรุณาเลือกเพศ กรุ๊ปเลือด และตำบล/แขวง'
  }
  if (!addr1 || addr1.length > 255) return 'กรุณากรอกที่อยู่ (ไม่เกิน 255 ตัวอักษร)'
  if (addr2.length > 255) return 'รายละเอียดเพิ่มเติมยาวเกิน 255 ตัวอักษร'
  if (emergencyName || emergencyTel || emergencyRelation) {
    if (!emergencyName || !emergencyTel || !emergencyRelation) {
      return 'กรุณากรอกข้อมูลผู้ติดต่อฉุกเฉินให้ครบทั้งชื่อ เบอร์โทร และความสัมพันธ์'
    }
    if (/\d/.test(emergencyName)) return 'ชื่อผู้ติดต่อฉุกเฉินต้องไม่มีตัวเลข'
    if (emergencyName.length > 155) return 'ชื่อผู้ติดต่อฉุกเฉินยาวเกิน 155 ตัวอักษร'
    if (!/^0\d{8,9}$/.test(emergencyTel)) {
      return 'เบอร์โทรผู้ติดต่อฉุกเฉินต้องเป็นตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0'
    }
    if (emergencyRelation.length > 50) return 'ความสัมพันธ์ยาวเกิน 50 ตัวอักษร'
  }
  return ''
}
