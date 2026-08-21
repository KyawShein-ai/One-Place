# Pre-push secret verification (GitHub)

**Do not commit secrets.** This checklist is for humans/CI operators before the first `git push`.

This project may not have a `.git` directory yet. When you initialize git yourself:

1. Confirm ignore rules cover credential paths (root `.gitignore` + nested ignores).
2. Run the verification commands below **before** the first push.
3. Never use `git add -f` on ignored credential files.

## Paths that must remain untracked

| Path / pattern | Why |
|----------------|-----|
| `**/.env` (except `*.example`) | Live secrets |
| `backend/secrets/*` except `README.md` | Firebase Admin SDK JSON |
| `**/firebase-adminsdk*.json`, `**/*-firebase-adminsdk-*.json` | Service accounts |
| `**/serviceAccount*.json`, `**/credentials.json` | Generic cloud credentials |
| `**/google-services.json` | Android Firebase client |
| `**/GoogleService-Info.plist` | iOS Firebase client |
| `**/key.properties`, `**/*.jks`, `**/*.keystore` | Android signing |
| `**/*.pem`, `**/*.p12` | Private keys / PKCS12 |

Templates that **are** allowed: `*.example`, `backend/secrets/README.md`, `admin/.env.example`.

## Verification commands (after `git init`)

From the repository root:

```bash
# Must print nothing (or only paths you intentionally track)
git status --short

# Explicitly confirm ignored (exit 0 = ignored)
git check-ignore -v backend/.env
git check-ignore -v backend/secrets/firebase-adminsdk.json
git check-ignore -v mobile/android/app/google-services.json
git check-ignore -v mobile/android/key.properties
git check-ignore -v mobile/ios/Runner/GoogleService-Info.plist

# Must NOT list secret payloads as tracked
git ls-files | grep -E '(\.env$|firebase-adminsdk|google-services\.json|GoogleService-Info\.plist|key\.properties|\.jks$|\.keystore$)' || true
```

If any secret path appears in `git ls-files`, **stop**. Remove it from the index (`git rm --cached <path>`) and confirm `.gitignore` covers it. Rotate any credential that was ever staged or pushed.

## Local files that commonly exist on developer machines

These may exist on disk and **must stay ignored**:

- `backend/.env`
- `backend/secrets/firebase-adminsdk.json`
- `mobile/android/app/google-services.json`

Do not paste their contents into chat, issues, or commits.

## Related docs

Authoritative deploy runbook: [`DEPLOYMENT.md`](./DEPLOYMENT.md).
