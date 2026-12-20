# Phase 10S.28 — Android public release gate progress

**As of:** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Boundaries:** No Production/deploy/credentials; WIP **preserved**.

**Android public release:** **ON HOLD** — mandatory P0 **not** all **PASS** ([10S.27](./phase-10s27-release-gate-closure.md)).

---

## 1. P0 gate snapshot

| ID | Gate | Verdict | 10S.28 change |
|----|------|---------|----------------|
| P0-1 | Server ringtone (9C) | **PASS** | — |
| P0-2 | Android 9D | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| P0-3 | iPhone 9D | **NOT_VERIFIED** | Checklist unchanged [10S.27](./phase-10s27-release-gate-closure.md) §3 |
| P0-4 | Live deploy SHA parity | **NOT_VERIFIED** | No owner SHA; verifier exit **2** |
| P0-5 | Play + signing | **BLOCKED** | Inventory advanced §3 |

---

## 2. P0-4 (unchanged)

- **No** `VERIFY_PRODUCTION_DEPLOY_SHA` supplied.
- `node scripts/verify-production-deploy-sha-ancestry.mjs` → exit **2**.
- **`e541e7e` rehearsal is not Production evidence** ([10S.27](./phase-10s27-release-gate-closure.md)).

---

## 3. P0-5 — Play Console and signing readiness (read-only)

### 3.1 Repository evidence (verified 10S.28)

| Item | Value | Source |
|------|-------|--------|
| Package / application ID | `com.digitalmusicdatabase.app` | `capacitor.config.ts`, `android/app/build.gradle` |
| `versionName` / `versionCode` | **1.0.0** / **1** | `android/app/build.gradle` |
| `minSdk` / `targetSdk` | **24** / **36** | `android/variables.gradle` |
| Capacitor runtime | Remote WebView → `https://www.digitalmusicdatabase.com` | `capacitor.config.ts` |
| Release `buildTypes.release` | `minifyEnabled false` only | `android/app/build.gradle` |
| `signingConfigs` / `storeFile` | **None** in project Gradle | same — release APK/AAB **not** signed by repo config |
| Upload keystore in tree | **None** (expected) | `android/.gitignore` documents optional `*.keystore` ignore |
| `google-services.json` | **Absent** on disk in clone | `android/app/build.gradle` — FCM plugin skipped if missing; **not** required for ringtone PWA shell |
| Privacy policy (product) | `https://www.digitalmusicdatabase.com/legal/privacy` | `lib/legal-policies.ts` |
| Terms | `/legal/terms` | same |
| Account deletion | Profile + `DELETE /api/account/delete` | [android-capacitor-wrapper.md](../android-capacitor-wrapper.md), `verify-google-play-trust-features.mjs` |
| Blocked/hidden users (trust) | API + panels wired | `verify-google-play-trust-features.mjs` **PASS** (10S.28) |
| Capacitor static gate | **26/26** | `verify:capacitor-android` |
| Store graphics in repo | Feature graphic / screenshots | **Missing** (Play-required assets) |

### 3.2 Signing key configuration status (no secrets)

| Question | Verdict | Evidence |
|----------|---------|----------|
| Is release signing wired in Gradle? | **No** | No `signingConfigs` block |
| Is a keystore path committed? | **No** | None found |
| Can agent confirm valid upload key exists? | **NOT_VERIFIED** | Owner-held; **never** request passwords or keystore bytes |
| Play App Signing enrolled? | **NOT_VERIFIED** | No Console API access |
| Signed AAB produced in CI? | **No** | No release workflow for Android bundle in repo |

**Intended owner path:** generate/upload keystore → Play App Signing → configure Gradle signing vars **locally** (env names only: `KEYSTORE_PATH`, `KEY_ALIAS`, etc.) → Android Studio **Generate Signed Bundle**.

### 3.3 Play Console — owner-only evidence (not verified)

| Declaration / artifact | Repo support | Console status |
|------------------------|--------------|----------------|
| App id matches `com.digitalmusicdatabase.app` | **Yes** (Gradle) | **NOT_VERIFIED** |
| Default language / title / short+full description | N/A | **Owner** |
| App icon (512) | Launcher mipmaps | **Owner upload** |
| Feature graphic 1024×500 | **Not in repo** | **Owner** |
| Phone + tablet screenshots | **Not in repo** | **Owner** |
| Privacy policy URL | **Yes** (live URL) | **Owner** enter in Console |
| Data Safety questionnaire | Policy text in repo | **Owner** submit form |
| Content rating (IARC) | UGC/login/music | **Owner** questionnaire |
| Target audience / ads declaration | Product docs | **Owner** |
| App access (login credentials for reviewers) | Beta account policy | **Owner** if required |
| Testing track (internal/closed) vs production | N/A | **Owner** — **NOT_VERIFIED** |
| Country distribution | N/A | **Owner** |

**P0-5 verdict:** **BLOCKED** — repository prep partial; **Console + signing** remain owner-critical.

---

## 4. Scoped lint remediation

**Surface:** `components/account/blocked-users-panel.tsx` (1× `react-hooks/set-state-in-effect`).

**Change:** Mount fetch inlined in `useEffect` with `cancelled` cleanup (same pattern as [10S.22](./phase-10s22-android-9d-and-react-lint.md) `FollowButton`). No rule disables.

| Metric | Before 10S.28 | After 10S.28 |
|--------|---------------|--------------|
| ESLint errors | **71** | **70** |
| Warnings | **188** | **188** |
| Full `npm run lint` | exit **1** | exit **1** |

`npx eslint components/account/blocked-users-panel.tsx --max-warnings 0` → **0** (10S.28).

---

## 5. Other blockers (classification unchanged)

| Item | Verdict | Misclassification guard |
|------|---------|-------------------------|
| Video B5 + `videos.public=false` | **BLOCKED** | Authorization + fixture — **not** FAIL |
| Owner M1/M2/R1 | **NOT_VERIFIED** | Missing token — **not** FAIL |
| Producer-beat Production | **NOT_VERIFIED** | Zero fixture — **not** FAIL |
| Staging/Production migration tail | **FAIL**/DIFF | Ops parity — not Android P0 |

---

## 6. Safe checks (10S.28)

| Command | Result |
|---------|--------|
| `npm run lint` | **70** errors, **188** warnings, exit **1** |
| `npm run verify:capacitor-android` | **26/26 PASS** |
| `node scripts/verify-google-play-trust-features.mjs` | **PASS** (0 fails) |
| `node scripts/verify-production-deploy-sha-ancestry.mjs` | exit **2** (no SHA) |
| `git` branch / HEAD | `fix/phase-10r-private-media-delivery` @ `0f788aa` |

---

## 7. Phase 10S.28 verdict

| Workstream | Verdict |
|------------|---------|
| P0-5 inventory advance | **PASS** |
| P0-3 / P0-4 closure | **No progress** (by design) |
| Lint −1 error | **PASS** |
| **Phase 10S.28** | **PARTIAL PASS** |

---

## Next phase: **10S.29** — Cursor prompt

```text
Phase 10S.29 — Owner evidence intake (P0-4 and/or P0-3) OR Play signing prep doc

Path A: VERIFY_PRODUCTION_DEPLOY_SHA from Vercel → ancestry verifier exit 0 → update P0-4.

Path B: iPhone 9D handset → phase-10s29-iphone-9d-record.md (mirror 10S.24).

Path C: Owner-facing Play Console worksheet from 10S.28 §3.3 (checkbox only; no upload).

Path D: One-component lint (e.g. hidden-content-panel.tsx) per 10S.22 pattern.

Boundaries: no Production writes; public release ON HOLD until all P0 PASS.
```

---

*End of Phase 10S.28.*