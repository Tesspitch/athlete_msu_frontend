import { apiCredentials, apiUrl } from '../config/api.js'

async function request(path, options) {
  const response = await fetch(apiUrl('/api/admin/' + path), { credentials: apiCredentials, ...options })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const base = result?.message || 'ติดต่อ Admin API ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อ'
    const error = new Error(result?.detail ? `${base} (${result.detail})` : base)
    error.status = response.status
    throw error
  }
  return result
}

export async function loadDatabaseAdmin() {
  const [{ events }, catalog] = await Promise.all([request('events'), request('catalog')])
  return { events, catalog }
}

export function saveDatabaseEvent(event, isNew) {
  return request(isNew ? 'events' : 'events/' + encodeURIComponent(event.id), {
    method: isNew ? 'POST' : 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
  })
}

export function loadDatabaseEvent(eventId) {
  return request('events/' + encodeURIComponent(eventId))
}

function slipPath(eventId, row) {
  return `events/${encodeURIComponent(eventId)}/registrations/${encodeURIComponent(row.id)}/slips/${encodeURIComponent(row.slipId)}`
}

export function slipImageUrl(eventId, row) {
  return apiUrl('/api/admin/' + slipPath(eventId, row) + '/image')
}

export function reviewSlip(eventId, row, action) {
  return request(slipPath(eventId, row) + '/' + action, { method: 'POST' })
}

export function cancelAdminRegistration(eventId, registrationId) {
  return request(
    `events/${encodeURIComponent(eventId)}/registrations/${encodeURIComponent(registrationId)}/cancel`,
    { method: 'POST' },
  )
}
