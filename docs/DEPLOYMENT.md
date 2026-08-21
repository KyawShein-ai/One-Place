# One Place — Production Deployment Guide

**Authoritative code-side deployment contract.**  
Security hardening (P0–P2-2) is complete. This document describes how to configure **external** systems and verify a production deployment.

Placeholders (replace yourself; never invent provider hostnames):

- `api.<YOUR_DOMAIN>` — API host (Railway custom domain)
- `admin.<YOUR_DOMAIN>` — Admin SPA host
- Values marked **(copy from dashboard)** come from Atlas / Railway / Firebase / storage / DNS UIs

Related: [`PRE_PUSH_SECRETS.md`](./PRE_PUSH_SECRETS.md)

**Payments:** production checkout remains fail-closed (`UnavailablePaymentProvider`). Do not enable mock payments in production.

---

## Production environment variable matrix

Source of truth: `backend/src/config/env.ts` + production asserts (`assertProductionSafety`, storage/socket/CORS helpers).

| Name | Required (prod) | Secret | Example format | Injected by | Notes |
|------|-----------------|--------|----------------|-------------|-------|
| `NODE_ENV` | Yes | No | `production` | You / Railway | Triggers all production safety checks |
| `PORT` | Yes | No | `5000` | **Railway injects** | App listens `0.0.0.0:$PORT` |
| `MONGO_URI` | Yes | Yes | `mongodb+srv://USER:PASS@CLUSTER/<db>?retryWrites=true&w=majority` | You | Must not be localhost default |
| `JWT_ACCESS_SECRET` | Yes | Yes | long random ≥32 chars | You | Must not be development default |
| `JWT_ACCESS_EXPIRES_IN` | No | No | `15m` | You | Access JWT / admin cookie Max-Age |
| `CORS_ORIGIN` | Yes | No | `https://admin.<YOUR_DOMAIN>` | You | Exact Admin origin(s), https only, no `*` |
| `PUBLIC_BASE_URL` | **Yes** | No | `https://api.<YOUR_DOMAIN>` | You | No trailing slash; https; used for absolute upload URLs |
| `EMAIL_USER` | Yes | Partial | Gmail address | You | Nodemailer `service: 'gmail'` |
| `EMAIL_APP_PASSWORD` | Yes | Yes | Google app password | You | Not account password |
| `OCR_PROVIDER` | Yes | No | `tesseract` | You | `mock` rejected in production |
| `GEMINI_API_KEY` / `DEEPSEEK_PRO_API_KEY` / `DEEPSEEK_FLASH_API_KEY` / `DOTS_API_KEY` / (`AI_KIMI_ENABLED`+`AI_API_KEY`) | ≥1 provider | Yes | provider key | You | At least one matching provider |
| `ALLOW_MOCK_PAYMENTS` | Must be `false` | No | `false` | You | `true` rejected at boot |
| `STORAGE_DRIVER` | Yes | No | `s3` | You | Prefer `s3` on Railway |
| `STORAGE_S3_BUCKET` | If `s3` | No | bucket name | You | |
| `STORAGE_S3_REGION` | If `s3` | No | `auto` or AWS region | You | R2 often `auto` |
| `STORAGE_S3_ACCESS_KEY_ID` | If `s3` | Yes | opaque | You | |
| `STORAGE_S3_SECRET_ACCESS_KEY` | If `s3` | Yes | opaque | You | |
| `STORAGE_S3_ENDPOINT` | Optional | No | `https://…` | You | R2/MinIO |
| `STORAGE_S3_FORCE_PATH_STYLE` | Optional | No | `true` | You | Often needed for R2/MinIO |
| `STORAGE_S3_KEY_PREFIX` | Optional | No | `one-place` | You | Key namespace |
| `STORAGE_ALLOW_EPHEMERAL_LOCAL` | Only if local+volume | No | `true` | You | Explicit opt-in; prefer S3 |
| `SOCKET_IO_DEPLOYMENT_MODE` | Must be `single` | No | `single` | You | `multi` fails boot |
| `SHUTDOWN_DEADLINE_MS` | No | No | `15000` | You | Graceful shutdown hard limit |
| `FIREBASE_CREDENTIALS_PATH` | If FCM on | **File mount** | `./secrets/firebase-adminsdk.json` | You mount file | Path on container FS |
| `FCM_ENABLED` | No (default true) | No | `true` / `false` | You | If true, credentials file must exist |
| `LOG_LEVEL` | No | No | `info` | You | |

Admin build (not Railway API env):

| Name | Required | Secret | Example |
|------|----------|--------|---------|
| `VITE_API_BASE_URL` | Yes for `admin` production build | No | `https://api.<YOUR_DOMAIN>/api/v1` |

Flutter release:

| Name | Required | Example |
|------|----------|---------|
| `--dart-define=ONE_PLACE_API_BASE_URL` | Yes | `https://api.<YOUR_DOMAIN>/api/v1` |

---

## Railway backend contract (Nixpacks)

| Setting | Value |
|---------|--------|
| Root directory | `backend` |
| Node | **20** (`.nvmrc`, `engines`) |
| Build command | `npm ci && npm run tessdata:prepare && npm run build` |
| Start command | `npm start` → `node dist/src/server.js` |
| Replicas | **1** (Socket.IO single-instance) |
| Readiness | `GET /api/v1/ready` |
| Liveness (optional) | `GET /api/v1/health` |

Code guarantees: bind `0.0.0.0`, `trust proxy` in production, no runtime tessdata download in production, storage fail-closed without S3/opt-in, graceful shutdown deadline.

No Dockerfile/`railway.toml` required for Nixpacks.

---

## PHASE A — GitHub repository preparation

**Prerequisites:** Local project cleaned of accidental credential staging.

**Actions:**

1. Follow [`PRE_PUSH_SECRETS.md`](./PRE_PUSH_SECRETS.md).
2. When you choose to: `git init`, add remote, push (operators only — not automated here).
3. Confirm GitHub Actions (`.github/workflows/ci.yml`) runs on push/PR.

**Expected:** CI jobs backend / admin / mobile green.  
**Failure symptoms:** Secret files appear in PR; CI red.  
**Verify:** Actions UI; `git ls-files` secret grep returns empty.  
**Rollback:** `git rm --cached` secrets; rotate credentials.

---

## PHASE B — MongoDB Atlas

**Prerequisites:** Atlas account.

**Actions:**

1. Create cluster (replica set — Atlas default; required for transactions).
2. Create DB user; Network Access for Railway (or temporary `0.0.0.0/0` with caution).
3. Copy connection string **(copy from dashboard)** → set `MONGO_URI` (include database name).
4. Enable backups in Atlas UI.

**Expected:** Railway boot connects; `/api/v1/ready` → 200.  
**Failure:** Boot exit / ready 503.  
**Verify:** `curl https://api.<YOUR_DOMAIN>/api/v1/ready`

---

## PHASE C — S3-compatible object storage

**Prerequisites:** AWS S3, Cloudflare R2, MinIO, or compatible bucket.

**Actions:**

1. Create private bucket (no public ACL required — API proxies public keys).
2. Create access key / secret **(copy from dashboard)**.
3. Set Railway:
   - `STORAGE_DRIVER=s3`
   - `STORAGE_S3_BUCKET`, `STORAGE_S3_REGION`
   - `STORAGE_S3_ACCESS_KEY_ID`, `STORAGE_S3_SECRET_ACCESS_KEY`
   - Optional: `STORAGE_S3_ENDPOINT`, `STORAGE_S3_FORCE_PATH_STYLE=true`, `STORAGE_S3_KEY_PREFIX`

**Expected:** `POST /api/v1/upload/image` returns `/uploads/…`; GET works; private docs not public.  
**Failure:** Boot if s3 creds missing; 5xx on upload.  
**Verify:** Authenticated public upload + `GET /uploads/...`; `GET /uploads/private/...` → 404.

---

## PHASE D — Email (Gmail app password)

**Prerequisites:** Google account with 2FA; App Password.

**Actions:** Set `EMAIL_USER`, `EMAIL_APP_PASSWORD` on Railway.  
Code uses `nodemailer` `service: 'gmail'` (`email.service.ts`).

**Expected:** Registration / forgot-password OTP emails arrive.  
**Failure:** `EMAIL_DELIVERY_FAILED` / boot if missing in prod.  
**Verify:** Register a test user; check inbox.

---

## PHASE E — Firebase

### Backend (FCM)

1. Create Firebase project; generate Admin SDK JSON **(download from console)**.
2. Mount file into Railway filesystem at path set by `FIREBASE_CREDENTIALS_PATH` (default `./secrets/firebase-adminsdk.json`).
3. Keep `FCM_ENABLED=true` only if file is present; else set `FCM_ENABLED=false` (push off).

### Android

1. Add Android app in Firebase; download `google-services.json`.
2. Place at `mobile/android/app/google-services.json` (gitignored) for local/CI release builds.

### iOS

1. When needed: download `GoogleService-Info.plist` → `mobile/ios/Runner/` (gitignored).

**Never commit** these files. See examples `*.example` only.

---

## PHASE F — Railway backend deployment

**Prerequisites:** Phases B–E values ready.

**Actions:**

1. New Railway service; **Root Directory = `backend`**.
2. Build / start commands as in contract above.
3. Set all production env vars from the matrix.
4. Set **replicas = 1**.
5. Attach custom domain `api.<YOUR_DOMAIN>` **(DNS target from Railway dashboard)**.

**Expected:** Deploy healthy; `/api/v1/health` 200; `/api/v1/ready` 200.  
**Failure:** Crash on safety assert; tessdata missing; Mongo down.  
**Verify:**

```bash
curl -sS https://api.<YOUR_DOMAIN>/api/v1/health
curl -sS https://api.<YOUR_DOMAIN>/api/v1/ready
```

**Rollback:** Redeploy previous Railway deployment; fix env.

---

## PHASE G — Admin static hosting

**Prerequisites:** API URL known (`https://api.<YOUR_DOMAIN>`).

**Build:**

```bash
cd admin
npm ci
export VITE_API_BASE_URL=https://api.<YOUR_DOMAIN>/api/v1
npm run test:api-base
npm run build
```

Deploy `admin/dist/` to any static HTTPS host.

**SPA fallback:**

- Netlify/Cloudflare-style: `public/_redirects` → `/* /index.html 200` (included in repo).
- If host ignores `_redirects`, configure equivalent rewrite: all routes → `index.html`.

**CSP:** Production build strips localhost from meta CSP; `public/_headers` reinforces `connect-src 'self' https:`. Prefer CDN response headers.

**Expected:** Admin loads on `https://admin.<YOUR_DOMAIN>`.  
**Failure:** Blank API calls to localhost; build fails without HTTPS `VITE_API_BASE_URL`.

---

## PHASE H — Namecheap DNS

**Do not invent targets.**

| Record | Host | Value |
|--------|------|--------|
| CNAME (or as Railway instructs) | `api` | **(copy from Railway custom domain UI)** |
| CNAME / A | `admin` | **(copy from Admin static host UI)** |

Wait for TLS certificates on both hosts.

---

## PHASE I — HTTPS / CORS / cookies

**Set on Railway:**

```text
CORS_ORIGIN=https://admin.<YOUR_DOMAIN>
PUBLIC_BASE_URL=https://api.<YOUR_DOMAIN>
```

**Verify Admin Option B:**

1. Open `https://admin.<YOUR_DOMAIN>`
2. Login as admin → browser stores `op_admin_at` on **API** host (HttpOnly; not readable to JS)
3. Mutating admin request includes `X-CSRF-Token`
4. Logout clears session

**Failure symptoms:** CORS errors; cookie not stored (HTTP / wrong SameSite); 403 CSRF; 401 after reload (need `/auth/admin/csrf`).

---

## PHASE J — Flutter Android release

**Prerequisites:** keystore + `android/key.properties` (gitignored); `google-services.json`; API HTTPS URL.

```bash
cd mobile
# Place android/key.properties (from key.properties.example) + keystore locally/CI
# Place android/app/google-services.json

flutter pub get
flutter analyze
flutter test

flutter build appbundle --release \
  --dart-define=ONE_PLACE_API_BASE_URL=https://api.<YOUR_DOMAIN>/api/v1

# or APK:
flutter build apk --release \
  --dart-define=ONE_PLACE_API_BASE_URL=https://api.<YOUR_DOMAIN>/api/v1
```

Release assemble **fails** without `key.properties` (no debug signing fallback).  
Release/profile **require** HTTPS dart-define.

Upload AAB to Play Console (operator).

---

## PHASE K — Production E2E verification

See checklist below. Confirm payments remain fail-closed.

---

## Final production E2E checklist

| # | Check | Pass criteria |
|---|--------|----------------|
| 1 | GitHub push safety | Secrets untracked (`PRE_PUSH_SECRETS.md`) |
| 2 | GitHub Actions | Backend/admin/mobile jobs green |
| 3 | Atlas | `/ready` 200 |
| 4 | Railway build | Includes tessdata prepare; deploy succeeds |
| 5 | Railway boot | No production safety throw |
| 6 | `/api/v1/health` | 200 |
| 7 | `/api/v1/ready` | 200, mongodb up |
| 8 | Tessdata | OCR path works / boot verified packs |
| 9 | S3 public upload | Upload + GET `/uploads/...` |
| 10 | Private document upload | Returns `/uploads/private/...` |
| 11 | Private document auth | Static 404; owner/admin `/documents` 200; other 404 |
| 12 | Email OTP | Registration/reset email received |
| 13 | Firebase FCM | Token register / push smoke (if enabled) |
| 14 | Admin login | Success for admin role |
| 15 | Admin cookie | HttpOnly cookie set on API host |
| 16 | CSRF | Mutation without token 403; with token OK |
| 17 | CORS | Browser allows credentialed admin→API |
| 18 | Socket.IO | Mobile chat connect (verified email) |
| 19 | Flutter HTTPS | Release refuses non-https define |
| 20 | Flutter release signing | AAB/APK signed; no debug fallback |
| 21 | Namecheap DNS | `api` / `admin` resolve |
| 22 | TLS | Valid certificates |
| 23 | Payment fail-closed | Checkout/charge unavailable in production |

---

## Intentionally deferred

- Real payment provider  
- Redis Socket.IO multi-instance  
- Generic SMTP (non-Gmail)  
- Request IDs / other P2–P3 polish  
