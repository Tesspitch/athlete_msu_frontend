import { ref, watch } from 'vue'
import { apiUrl } from '../config/api.js'

const defaultBrand = {
  name: 'ชมรมกรีฑา มมส.',
  subtitle: 'MSU ATHLETICS CLUB',
  logoUrl: '',
}

export function applyFavicon(url) {
  if (typeof document === 'undefined' || !url) return
  let icon = document.querySelector('#site-favicon') || document.querySelector("link[rel='icon']")
  if (!icon) {
    icon = document.createElement('link')
    icon.id = 'site-favicon'
    icon.rel = 'icon'
    document.head.appendChild(icon)
  }
  icon.removeAttribute('type')
  icon.href = url
  const apple = document.querySelector('#site-apple-icon')
  if (apple) apple.href = url
}

const brand = ref({ ...defaultBrand })
watch(brand, (b) => {
  if (b?.logoUrl) applyFavicon(b.logoUrl)
}, { deep: true })

let loadPromise = null

export function useBrand() {
  if (!loadPromise) {
    loadPromise = (async () => {
      try {
        let res = await fetch(apiUrl('/api/v1/home'), { cache: 'no-store' })
        if (!res.ok) res = await fetch(import.meta.env.BASE_URL + 'mock/home.json')
        if (!res.ok) return
        const doc = await res.json()
        if (doc?.brand && typeof doc.brand === 'object') {
          const logo = doc.brand.logoUrl || ''
          brand.value = {
            name: doc.brand.name || defaultBrand.name,
            subtitle: doc.brand.subtitle || defaultBrand.subtitle,
            logoUrl: logo.startsWith('/api/') ? apiUrl(logo) : logo,
          }
        }
      } catch {}
    })()
  }
  return { brand }
}
