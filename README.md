# One Place

E-commerce monorepo: Node/Express API, Flutter mobile app, and Vite admin UI.

## Structure

| Path | Role |
|------|------|
| `backend/` | Express + TypeScript API, MongoDB |
| `mobile/` | Flutter client (Android / iOS) |
| `admin/` | React admin dashboard (Vite) |
| `docs/DEPLOYMENT.md` | Production / Railway / release contract |

## Prerequisites

- Node.js **20+** (see `.nvmrc`)
- MongoDB (local or Atlas)
- Flutter SDK (mobile)
- Android Studio / Xcode as needed for device builds

## Backend

```bash
cd backend
cp .env.example .env
# Fill .env locally — never commit .env
npm install
npm run dev
```

Production-oriented build (includes OCR language pack bake):

```bash
npm run tessdata:prepare
npm run build
npm start
```

- Liveness: `GET /api/v1/health`
- Readiness (Railway): `GET /api/v1/ready`
- Full deploy contract: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)

Copy Firebase Admin credentials to `backend/secrets/firebase-adminsdk.json` only on machines that need FCM. That file must never be committed. See `backend/secrets/README.md`.

OCR packs live under `backend/tessdata/*.traineddata.gz` (gitignored). Prepare them during CI/Railway build — production does **not** download at runtime.

## Mobile

```bash
cd mobile
flutter pub get
flutter run
```

Debug builds resolve the local backend automatically (emulator `10.0.2.2`, desktop `127.0.0.1`, or LAN host via `ONE_PLACE_DEV_LAN_HOST`).

**Release / profile builds require an explicit HTTPS API base URL** (do not hardcode Railway in source):

```bash
flutter build apk --dart-define=ONE_PLACE_API_BASE_URL=https://YOUR-RAILWAY-HOST/api/v1
flutter run --release --dart-define=ONE_PLACE_API_BASE_URL=https://YOUR-RAILWAY-HOST/api/v1
```

**Android release signing:** copy `android/key.properties.example` → `android/key.properties` (gitignored) and point at a local/CI keystore. Release builds fail if signing config is missing (debug signing is not used for release).

**Firebase:** inject `android/app/google-services.json` and iOS `Runner/GoogleService-Info.plist` via CI secrets (gitignored). See `*.example` placeholders.

Optional debug LAN host override when DHCP changes:

```bash
flutter run --dart-define=ONE_PLACE_DEV_LAN_HOST=192.168.x.x
```

## Admin

```bash
cd admin
npm install
npm run dev
```

Development (optional):

```bash
# admin/.env
VITE_API_BASE_URL=http://127.0.0.1:5000/api/v1
```

Production build **requires** HTTPS API base (fails closed otherwise):

```bash
VITE_API_BASE_URL=https://YOUR-API-HOST/api/v1 npm run build
```

Set backend `CORS_ORIGIN` to the exact Admin HTTPS origin for cookie auth (Option B).

## Environment and secrets

- Use `backend/.env.example` as the template.
- **Never commit** `.env`, Firebase Admin JSON, `google-services.json`, `GoogleService-Info.plist`, `key.properties`, or keystores.
- Pre-push checklist: [`docs/PRE_PUSH_SECRETS.md`](docs/PRE_PUSH_SECRETS.md)
- Full deploy runbook: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- Keep lockfiles committed: `backend/package-lock.json`, `admin/package-lock.json`, `mobile/pubspec.lock`.

## CI

GitHub Actions (`.github/workflows/ci.yml`) runs backend tests/build, admin production build, and Flutter analyze/test. It does not deploy automatically.

## License

UNLICENSED / private project.
