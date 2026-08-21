import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const DEV_CSP =
  "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' http://127.0.0.1:* http://localhost:* https:;"

/** Production CSP: no localhost/loopback connect-src. Hosts should also send this via _headers. */
const PROD_CSP =
  "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https:;"

function isLoopbackApiHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase()
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost')
  )
}

function assertProductionApiBaseUrl(): Plugin {
  return {
    name: 'assert-production-api-base-url',
    configResolved(config) {
      if (config.command !== 'build' || config.mode !== 'production') {
        return
      }
      const raw = process.env.VITE_API_BASE_URL
      if (!raw || !raw.trim()) {
        throw new Error(
          '[admin build] VITE_API_BASE_URL is required for production builds.',
        )
      }
      let parsed: URL
      try {
        parsed = new URL(raw.trim())
      } catch {
        throw new Error('[admin build] VITE_API_BASE_URL must be a valid absolute URL.')
      }
      if (parsed.protocol !== 'https:') {
        throw new Error(
          '[admin build] VITE_API_BASE_URL must use https:// for production builds.',
        )
      }
      if (isLoopbackApiHost(parsed.hostname)) {
        throw new Error(
          '[admin build] VITE_API_BASE_URL must not target localhost / loopback in production builds.',
        )
      }
    },
  }
}

/** Replace meta CSP at build time so production artifacts never ship localhost connect-src. */
function productionCspMeta(): Plugin {
  return {
    name: 'production-csp-meta',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const csp = ctx.server ? DEV_CSP : PROD_CSP
        return html.replace(
          /content="default-src 'self';[^"]*"/,
          `content="${csp}"`,
        )
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), assertProductionApiBaseUrl(), productionCspMeta()],
})
