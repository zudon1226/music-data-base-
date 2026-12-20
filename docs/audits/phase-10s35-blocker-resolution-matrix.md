# Phase 10S.35 — Blocker resolution matrix

**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Legend:**  
1 = Implemented and verified · 2 = Implementation incomplete · 3 = Owner action required · 4 = External Console/provider · 5 = Blocked by authorization · 6 = NOT_VERIFIED (missing evidence)

| ID | Item | Class | Next action | Actor |
|----|------|-------|-------------|--------|
| **P0-1** | Ringtone server bytes (9C) | **1** | None | — |
| **P0-2** | Android 9D hardware | **1** | None | — |
| **P0-3** | iPhone Safari 9D | **6** | Run [iPhone procedure](./phase-10s35-production-readiness-closure.md#p0-3-iphone-safari-9d); return template (no serial/IMEI in git) | **Owner** (physical iPhone) |
| **P0-4** | Production deploy SHA + ancestry | **6** | Copy **Commit SHA** from Vercel Production deployment **Details → Source/Git**; run `VERIFY_PRODUCTION_DEPLOY_SHA=<sha> node scripts/verify-production-deploy-sha-ancestry.mjs` (exit **0**) | **Owner** |
| **P0-5** | Play Console / signing / listing | **4** + **3** | Complete worksheet **B** + **C**; enroll signing; build/upload AAB | **Owner** (Console + local signing) |
| **P0-5 repo** | Worksheet column **A** | **1** | `node scripts/verify-play-console-repo-readiness.mjs` + `verify-google-play-trust-features.mjs` | Agent/repo (done 10S.35) |
| **B5** | Video signed playback + `ftyp` bytes | **5** | Authorize F1–F2 fixture on Production; set `PRODUCTION_CLEAR_VIDEO_ID`; run B5a/b per [10S.18](./phase-10s18-production-video-private-storage-transition-preparation.md) | **Owner** (explicit Production write auth) |
| **B5 why BLOCKED** | Zero videos + zero objects; `videos.public=true` | **5** | Same as B5; flip `videos.public=false` **after** B5 PASS only | **Owner** |
| **B6** | Missing-id playback deny | **1** | None (Production NOT_FOUND) | — |
| **B8** | (if in matrix) signed delivery code path | **1** (static) / **6** (live bytes) | Blocked on B5 fixture | — |
| **M1** | Owner entitled sales download | **6** | Set `VERIFY_OWNER_ACCESS_TOKEN` (+ inventory with completed purchase); run `npm run verify:production-owner-readonly` | **Owner** (session token, no secrets in git) |
| **M2** | Non-entitled sales denial | **6** | Same harness; distinguish `SALES_STORAGE_UNAVAILABLE` (infra) vs entitlement codes | **Owner** / env |
| **R1** | Refund → license removal | **6** | Refunded purchase in owner inventory + license correlation run | **Owner** |
| **Producer-beat** | Production `/api/producers` beat row | **6** | Publish Production beat fixture **or** accept NOT_VERIFIED (0 beats today) | **Owner** (content) |
| **Video code on live** | Signed playback on deployed SHA | **6** | Depends on **P0-4** SHA | **Owner** |
| **Platform errors E2E** | API runtime | **6** | [10N.1 runbook](./phase-10n1-platform-errors-production-verification-runbook.md) | **Owner**/ops |
| **ESLint** | 64 errors | **2** (hygiene) | Not Android P0; deferred | Agent (optional) |
| **Staging/Prod migration tail** | Parity | **6** / ops | Not Android P0 unless new dependency | **Owner**/ops |
| **Capacitor Android** | Foundation | **1** | `npm run verify:capacitor-android` 26/26 | — |
| **Private-media delivery** | Songs/sales static | **1** | `npm run verify:private-media-delivery` | — |
| **Beta payment locks** | Ringtone/sales/sub | **1** | 8W.86 + verify scripts | — |

---

*End of blocker matrix (10S.35).*