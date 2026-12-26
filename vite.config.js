import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL('.', import.meta.url))
  const { API_PROXY_TARGET } = loadEnv(mode, envDir, 'API_PROXY_TARGET')
  const proxy = {
    '/api': { target: API_PROXY_TARGET?.trim() || 'http://127.0.0.1:8791', changeOrigin: false },
  }

  const trailingSlashRedirect = {
    name: 'trailing-slash-redirect',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '/'
        const [pathname, search = ''] = rawUrl.split('?')
        if (['/admin', '/account', '/register', '/events'].includes(pathname)) {
          res.statusCode = 302
          res.setHeader('Location', `${pathname}/${search ? '?' + search : ''}`)
          res.end()
          return
        }
        next()
      })
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = req.url ?? '/'
        const [pathname, search = ''] = rawUrl.split('?')
        if (['/admin', '/account', '/register', '/events'].includes(pathname)) {
          res.statusCode = 302
          res.setHeader('Location', `${pathname}/${search ? '?' + search : ''}`)
          res.end()
          return
        }
        next()
      })
    },
  }

  return {
    envDir,
    plugins: [vue(), trailingSlashRedirect],
    build: {
      rollupOptions: {
        input: {
          home: fileURLToPath(new URL('./index.html', import.meta.url)),
          admin: fileURLToPath(new URL('./admin/index.html', import.meta.url)),
          account: fileURLToPath(new URL('./account/index.html', import.meta.url)),
          register: fileURLToPath(new URL('./register/index.html', import.meta.url)),
          events: fileURLToPath(new URL('./events/index.html', import.meta.url)),
        },
      },
    },
    server: {
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'same-origin',
      },
      proxy,
    },
    preview: { proxy },
  }
})
