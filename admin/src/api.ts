/**
 * Admin API client — cross-origin cookie session (Option B).
 *
 * - Access JWT lives in an httpOnly Secure SameSite=None cookie set by the API.
 * - CSRF synchronizer token is kept in memory only and sent as X-CSRF-Token
 *   on state-changing requests (required because SameSite=None).
 * - Server-side authorize(['admin']) remains the real authorization boundary.
 */
import { validateProductionApiBaseUrl } from './validateApiBaseUrl';

function resolveApiBase(): string {
  const fromEnv = import.meta.env.VITE_API_BASE_URL as string | undefined;

  if (import.meta.env.PROD) {
    const result = validateProductionApiBaseUrl(fromEnv);
    if (!result.ok) {
      throw new Error(result.reason);
    }
    return result.normalized;
  }

  return fromEnv?.trim() || 'http://127.0.0.1:5000/api/v1';
}

const API_BASE = resolveApiBase();

export type ApiResult<T> = { success: true; data: T };

let csrfTokenMemory: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAdminCsrfToken(token: string | null): void {
  csrfTokenMemory = token;
}

export function getAdminCsrfToken(): string | null {
  return csrfTokenMemory;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  onUnauthorized = handler;
}

function authHeaders(method: string): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const upper = method.toUpperCase();
  if (upper !== 'GET' && upper !== 'HEAD' && upper !== 'OPTIONS' && csrfTokenMemory) {
    headers['X-CSRF-Token'] = csrfTokenMemory;
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const json = await res.json();
  if (res.status === 401) {
    csrfTokenMemory = null;
    onUnauthorized?.();
  }
  if (!res.ok || !json.success) {
    throw new Error(json?.error?.message ?? 'Request failed');
  }
  return json.data as T;
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'GET',
    headers: authHeaders('GET'),
    credentials: 'include',
  });
  return parseJson<T>(res);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: authHeaders('POST'),
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  return parseJson<T>(res);
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'PATCH',
    headers: authHeaders('PATCH'),
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  return parseJson<T>(res);
}

export async function adminLogin(body: {
  email: string;
  password: string;
  deviceId: string;
  deviceName?: string;
  platform?: string;
}): Promise<{ user: { role: string; email?: string; fullName?: string }; csrfToken: string }> {
  const res = await fetch(`${API_BASE}/auth/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  });
  const data = await parseJson<{
    user: { role: string; email?: string; fullName?: string };
    csrfToken: string;
  }>(res);
  setAdminCsrfToken(data.csrfToken);
  return data;
}

export async function adminLogout(): Promise<void> {
  try {
    await apiPost('/auth/admin/logout');
  } finally {
    setAdminCsrfToken(null);
  }
}

export { API_BASE };
