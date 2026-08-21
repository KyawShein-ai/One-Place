#!/usr/bin/env node
/**
 * Standalone check for CI / local verification of production API URL rules.
 * Usage:
 *   npm run test:api-base
 *   VITE_API_BASE_URL=https://api.example.com/api/v1 npm run test:api-base
 */
function isLoopbackApiHost(hostname) {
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

function validateProductionApiBaseUrl(raw) {
  if (!raw || !String(raw).trim()) {
    return { ok: false, reason: 'VITE_API_BASE_URL is required for production builds.' }
  }
  let parsed
  try {
    parsed = new URL(String(raw).trim())
  } catch {
    return { ok: false, reason: 'VITE_API_BASE_URL must be a valid absolute URL.' }
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'VITE_API_BASE_URL must use https:// for production builds.' }
  }
  if (isLoopbackApiHost(parsed.hostname)) {
    return {
      ok: false,
      reason: 'VITE_API_BASE_URL must not target localhost / loopback in production builds.',
    }
  }
  return { ok: true, normalized: String(raw).trim().replace(/\/+$/, '') }
}

const cases = [
  { raw: undefined, expectOk: false },
  { raw: 'http://127.0.0.1:5000/api/v1', expectOk: false },
  { raw: 'https://127.0.0.1/api/v1', expectOk: false },
  { raw: 'https://localhost/api/v1', expectOk: false },
  { raw: 'http://api.example.com/api/v1', expectOk: false },
  { raw: 'https://api.example.com/api/v1', expectOk: true },
]

let failed = 0
for (const c of cases) {
  const result = validateProductionApiBaseUrl(c.raw)
  if (result.ok !== c.expectOk) {
    console.error('FAIL', c.raw, result)
    failed += 1
  }
}

const envResult = validateProductionApiBaseUrl(process.env.VITE_API_BASE_URL)
if (process.env.REQUIRE_ENV_URL === '1' && !envResult.ok) {
  console.error(envResult.reason)
  process.exit(1)
}

if (failed > 0) {
  console.error(`${failed} validation case(s) failed`)
  process.exit(1)
}

console.log('admin production API URL validation cases passed')
if (process.env.VITE_API_BASE_URL) {
  if (!envResult.ok) {
    console.error(envResult.reason)
    process.exit(1)
  }
  console.log('VITE_API_BASE_URL ok:', envResult.normalized)
}
