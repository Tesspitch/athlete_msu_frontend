import { apiCredentials, apiUrl } from '../config/api.js'

export const baseUrl = import.meta.env.BASE_URL

export async function api(path, options) {
  const response = await fetch(apiUrl(path), { credentials: apiCredentials, ...options })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const error = new Error(result?.message || 'ติดต่อเซิร์ฟเวอร์ไม่สำเร็จ')
    error.status = response.status
    throw error
  }
  return result
}

export const currentMember = () => api('/api/auth/me')
export const logout = () => api('/api/auth/logout', { method: 'POST' })

export function loginLink(next) {
  return baseUrl + 'account/?next=' + encodeURIComponent(next)
}

export function safeReturn(next) {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return baseUrl
  const url = new URL(next, location.origin)
  const allowed = [
    baseUrl,
    baseUrl + 'admin/',
    baseUrl + 'register/',
    baseUrl + 'events/',
    baseUrl + 'account/',
  ]
  if (url.origin !== location.origin || !allowed.includes(url.pathname)) return baseUrl
  return url.pathname + url.search
}
