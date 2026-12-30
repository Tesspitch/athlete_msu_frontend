const RELOAD_STORAGE_KEY = 'ath_msu_chunk_reload_at'
const RELOAD_COOLDOWN_MS = 15_000

function tryChunkReload() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_STORAGE_KEY) || 0)
    const now = Date.now()
    if (now - last < RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now))
  } catch {
    return false
  }
  location.reload()
  return true
}

function renderFallbackCard(container, detail = '') {
  if (!container || container.children.length > 0) return
  const wrap = document.createElement('div')
  wrap.setAttribute('role', 'alert')
  wrap.style.cssText =
    'min-height:100dvh;display:grid;place-items:center;padding:24px;background:#faf7f6;color:#271b1d;font-family:"Noto Sans Thai Variable","Leelawadee UI",Tahoma,sans-serif;'
  const card = document.createElement('div')
  card.style.cssText =
    'max-width:420px;width:100%;padding:28px 24px;border-radius:12px;background:#fff;border:1px solid #ece2e0;text-align:center;box-shadow:0 16px 40px rgba(35,15,21,0.08);'
  const h2 = document.createElement('h2')
  h2.style.cssText = 'margin:0 0 8px;font-size:19px;font-weight:800;'
  h2.textContent = 'มีการอัปเดตหน้าเว็บไซต์ใหม่'
  const p = document.createElement('p')
  p.style.cssText = 'margin:0 0 18px;font-size:13.5px;line-height:1.55;color:#5d4c4f;'
  p.textContent = detail || 'กรุณากดโหลดหน้าใหม่เพื่อดึงข้อมูลล่าสุด'
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.style.cssText =
    'min-height:40px;padding:8px 20px;border:0;border-radius:8px;background:#c22133;color:#fff;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;'
  btn.textContent = 'โหลดหน้าใหม่'
  btn.addEventListener('click', () => location.reload())
  card.append(h2, p, btn)
  wrap.appendChild(card)
  container.appendChild(wrap)
}

export function mountWithRecovery(createApp, RootComponent, selector = '#app') {
  if (typeof window !== 'undefined') {
    window.addEventListener('vite:preloadError', (event) => {
      event.preventDefault?.()
      tryChunkReload()
    })
  }

  const container = typeof document !== 'undefined' ? document.querySelector(selector) : null
  try {
    const app = createApp(RootComponent)
    app.config.errorHandler = (err, _instance, info) => {
      console.error('[app-error]', info, err)
      const msg = String(err?.message || '')
      if (/Failed to fetch dynamically imported module|Importing a module script failed/i.test(msg)) {
        if (tryChunkReload()) return
      }
      if (container && container.children.length === 0) {
        renderFallbackCard(container)
      }
    }
    app.mount(selector)
    return app
  } catch (err) {
    console.error('[mount-error]', err)
    if (!tryChunkReload() && container) {
      renderFallbackCard(container)
    }
    return null
  }
}
