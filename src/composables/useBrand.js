import { ref } from 'vue'
import { apiUrl } from '../config/api.js'

const defaultBrand = {
  name: 'ชมรมกรีฑา มมส.',
  subtitle: 'MSU ATHLETICS CLUB',
  logoUrl: '',
}

const brand = ref({ ...defaultBrand })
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
