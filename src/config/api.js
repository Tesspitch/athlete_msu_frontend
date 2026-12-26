export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '')

export function apiUrl(path) {
  if (!path || /^https?:\/\//i.test(path)) return path
  if (!apiBaseUrl) return path
  return `${apiBaseUrl}${path.startsWith('/') ? '' : '/'}${path}`
}

export const apiCredentials = apiBaseUrl ? 'include' : 'same-origin'
