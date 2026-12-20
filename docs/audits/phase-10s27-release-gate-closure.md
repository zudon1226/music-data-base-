# Phase 10S.27 — Release gate closure

**As of:** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Boundaries:** Read-only checks; no Production writes, deploy, credentials, or staging. **WIP preserved.**

**Android public release:** **ON HOLD** — mandatory P0 gates below are **not** all **PASS**.

---

## 1. Mandatory P0 gate matrix

| ID | Gate | Verdict | Closure requirement |
|----|------|---------|---------------------|
| P0-1 | Server ringtone bytes (9C) | **PASS** | Closed |
| P0-2 | Android 9D hardware | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| P0-3 | iPhone 9D hardware | **NOT_VERIFIED** | Owner device evidence §3 |
| P0-4 | Live deploy SHA + ancestry | **NOT_VERIFIED** | Owner Vercel SHA + verifier exit **0** §2 |
| P0-5 | Play signing + listing | **BLOCKED** | Owner Console actions §4 |

**P0-4 rule (10S.27):** **`e541e7e` git rehearsal is not Production evidence.** Do not cite `origin/main` tip or timing correlation as live parity.

---

## 2. P0-4 — deploy SHA (unchanged: NOT_VERIFIED)

| Check | Result (10S.27) |
|-------|----------------|
| `VERIFY_PRODUCTION_DEPLOY_SHA` supplied | **No** |
| `node scripts/verify-production-deploy-sha-ancestry.mjs` | Exit **2** — SHA missing |
| `node --test lib/verify-production-deploy-sha-ancestry.test.mjs` | **3/3 PASS** (harness only) |

**Owner closure (read-only):**

1. Vercel → deployment `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` (or current Production) → copy **Git commit SHA**.
2. `VERIFY_PRODUCTION_DEPLOY_SHA=<sha> node scripts/verify-production-deploy-sha-ancestry.mjs`
3. Update master audit P0-4 to **PASS** only if exit **0**.

Markers verified by tool when SHA supplied: `af5309e`, `0f788aa`, `e541e7e` ancestry + required paths ([10S.26](./phase-10s26-deployment-sha-reconciliation.md)).

---

## 3. P0-3 — iPhone Safari 9D (validated checklist, NOT_VERIFIED)

Android evidence **cannot** close P0-3. Use [9D §4.2](./phase-9d-physical-device-ringtone-acceptance.md).

### 3.1 Execution steps

| # | Step | Pass criterion | Evidence type |
|---|------|----------------|---------------|
| 1 | Settings → General → About | Record **model** + **iOS version** | Device record |
| 2 | **Safari** → `https://www.digitalmusicdatabase.com` | Production HTTPS | Screenshot optional |
| 3 | Sign in | Same **9C/9D entitled** account | UI screenshot |
| 4 | Open **Roll Call** (Purchased / marketplace) | Download affordance; no paid checkout | Screenshot |
| 5 | **Download for iPhone** | Save completes (M4A) | Screenshot |
| 6 | **Files** app | `Roll Call.m4a` present (~**787 KB** per 9C server stream) | Screenshot |
| 7 | Play in **non-MDB** app | Audio plays | Screenshot |
| 8 | Leave Safari / reopen | File persists; download still works | Screenshot and/or owner attestation |
| 9 | File [9D §4.2](./phase-9d-physical-device-ringtone-acceptance.md) template | No JWTs/URLs in git | Audit record |

### 3.2 Evidence template (owner channel — copy when done)

```text
=== MDB Phase 9D — iPhone only ===
Test run timestamp (local TZ):
Device model:
iOS version:
Safari version:

Ringtone title: Roll Call
Download step: PASS | FAIL | NOT_PERFORMED
Save location (Files path):
External playback: PASS | FAIL | NOT_PERFORMED
Post-app persistence: PASS | FAIL | NOT_PERFORMED

Overall iPhone 9D: PASS | FAIL | INCOMPLETE
```

**10S.27 status:** All steps **NOT_VERIFIED** (no handset bundle received).

---

## 4. P0-5 — Play Console and signing (read-only)

### 4.1 Repo-verified

| Item | Evidence |
|------|----------|
| `applicationId` | `com.digitalmusicdatabase.app` |
| Version | **1.0.0** / code **1** |
| `signingConfigs` / release keystore in Gradle | **Absent** |
| Capacitor remote URL | `https://www.digitalmusicdatabase.com` |
| Privacy policy (web) | `/legal/privacy` |
| `verify:capacitor-android` | **26/26 PASS** (10S.27) |

### 4.2 Owner actions — missing evidence (no secrets)

| Action | Status |
|--------|--------|
| Create/configure app in Play Console matching `com.digitalmusicdatabase.app` | **NOT_VERIFIED** |
| Enroll **Play App Signing** + upload keystore or Google-managed key | **NOT_VERIFIED** — keystore paths/passwords **never** in repo |
| Build signed **AAB** (Android Studio / `bundlerelease` after signing wired) | **BLOCKED** until signing |
| Store listing (title, descriptions, category) | **Owner** |
| Feature graphic **1024×500**, phone/tablet screenshots | **Missing** from repo |
| **Data Safety** form | **Owner** |
| **Content rating** (IARC) | **Owner** |
| App access / demo account for reviewers (if login-gated) | **Owner** |
| Choose testing track (internal/closed/open) vs production | **Owner** |

**Verdict:** P0-5 **BLOCKED** — external ship prerequisites.

---

## 5. Non-P0 technical blockers (classification)

| Item | Verdict | Genuine FAIL? | Notes |
|------|---------|---------------|-------|
| ESLint full repo | **FAIL** | Yes (lint policy) | **71** errors, **188** warnings; exit **1** (10S.27) — hygiene, not P0 |
| Video B5 + bytes | **BLOCKED** | No | No Production fixture; needs authorization — not app regression |
| `videos.public=false` | **BLOCKED** | No | After B5 |
| Owner M1 download | **NOT_VERIFIED** | No | Missing `VERIFY_OWNER_ACCESS_TOKEN` |
| Owner M2 denial | **NOT_VERIFIED** | No | Harness/infra gaps ≠ entitlement fail |
| Refund/license R1 | **NOT_VERIFIED** | No | No inventory run |
| Producer-beat Production | **NOT_VERIFIED** | No | Zero catalog fixture |
| Staging vs Production migration tail | **FAIL**/DIFFERENT | Parity debt | Not Android P0 ringtone ship |
| Capacitor shell on device | **NOT_VERIFIED** | No | PWA 9D Android passed; native shell separate |

---

## 6. Safe verification (10S.27)

| Command | Result |
|---------|--------|
| `node scripts/verify-production-deploy-sha-ancestry.mjs` | Exit **2** (no SHA) |
| `node --test lib/verify-production-deploy-sha-ancestry.test.mjs` | **3/3 PASS** |
| `npm run verify:capacitor-android` | **26/26 PASS** |
| `npm run verify:private-media-delivery` | **PASS** |
| `npm run lint` | Exit **1** — 259 problems (71 errors, 188 warnings) |

---

## 7. Phase 10S.27 verdict

| Workstream | Verdict |
|------------|---------|
| P0 closure review | **PASS** (documented) |
| Any mandatory P0 fully closed this session | **No** (P0-3, P0-4, P0-5 open) |
| **Phase 10S.27** | **PASS** (audit) |

---

## 8. Ordered closure path for owners

1. **P0-4** — Vercel SHA → ancestry verifier exit **0**  
2. **P0-3** — iPhone §3 handset run + template  
3. **P0-5** — Play signing + listing assets  
4. Optional parallel: ESLint scoped fixes; video B5 only with Production authorization  

---

## Next phase: **10S.28** — Cursor prompt

```text
Phase 10S.28 — Record owner-supplied closure evidence (P0-4 and/or P0-3)

Path A — P0-4:
  Owner pastes VERIFY_PRODUCTION_DEPLOY_SHA from Vercel for live Production.
  Run verifier; if exit 0, set master audit P0-4 PASS. Do not use e541e7e without matching Vercel SHA.

Path B — P0-3:
  Owner completes phase-10s27 §3 iPhone checklist; create phase-10s28-iphone-9d-record.md (mirror 10S.24).

Path C — P0-5 prep:
  Owner checklist walkthrough for Play Console assets only; still no AAB upload in agent session.

Boundaries: read-only Production; preserve WIP; public release ON HOLD until all P0 PASS.
```

---

*End of Phase 10S.27.*