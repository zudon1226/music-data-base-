# Phase 10S.26 — Deployment SHA reconciliation and release readiness

**As of:** 2026-12-17  
**Local branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa` · **`origin/main`** @ `e541e7e`  
**Boundaries:** Read-only git + local verifiers; no deploy, credentials, or Production writes. WIP **preserved** (not broadly staged).

---

## 1. Context from [10S.25](./phase-10s25-production-parity-and-release-continuation.md)

| Item | State |
|------|--------|
| Vercel Production deployment | `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` **READY**, `2026-12-17T06:43:23Z` |
| **Owner-supplied deploy SHA** (this session) | **Not provided** |
| **P0-4 live parity** | **NOT_VERIFIED** until `VERIFY_PRODUCTION_DEPLOY_SHA` matches Vercel UI |
| Android 9D (P0-2) | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| iPhone 9D (P0-3) | **NOT_VERIFIED** |

---

## 2. Deploy SHA ancestry verifier (new, read-only)

| Artifact | Role |
|----------|------|
| `lib/verify-production-deploy-sha-ancestry.mjs` | Git ancestry + required paths at deploy commit |
| `lib/verify-production-deploy-sha-ancestry.test.mjs` | Unit tests |
| `scripts/verify-production-deploy-sha-ancestry.mjs` | CLI entry |

**Environment (operator):**

- `VERIFY_PRODUCTION_DEPLOY_SHA` or `MDB_VERCEL_PRODUCTION_DEPLOY_SHA` — **exact** commit from Vercel deployment `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` (or current Production alias).

**Marker commits checked (must be ancestors of deploy SHA):**

| Marker | Commit | Meaning |
|--------|--------|---------|
| Private-media remediation | `af5309e` | `fix(media): enforce private media and sales entitlements` |
| Owner verifier | `0f788aa` | GET-only Production owner verifier |
| Main merge PR #27 | `e541e7e` | `fix/phase-10r-private-media-delivery` → `main` |

**Paths required at deploy SHA:**

- `lib/song-private-bucket-policy.ts`
- `lib/verify-production-owner-readonly.mjs`

**Usage:**

```bash
VERIFY_PRODUCTION_DEPLOY_SHA=<paste-from-vercel> node scripts/verify-production-deploy-sha-ancestry.mjs
```

### 2.1 Verifier runs (10S.26 — local git only)

| Input | `PRODUCTION_DEPLOY_PARITY` | Exit | Notes |
|-------|---------------------------|------|-------|
| *(unset)* | `NOT_VERIFIED_OR_FAIL` | **2** | Expected until owner SHA |
| `e541e7e` | **PASS** | **0** | **Demonstrates** intended tip — **not** proof of **live** deploy |
| `653563680d6f79911bd55e6174e109395c3d42e6` | **FAIL** | **1** | Stale GitHub Production record — paths missing at that commit |

```bash
node --test lib/verify-production-deploy-sha-ancestry.test.mjs  # 3/3 PASS (10S.26)
```

**Rule:** Do **not** set P0-4 **PASS** on live Production until verifier runs with **owner-supplied** Vercel SHA and exits **0**.

---

## 3. P0-4 verdict (live Production)

| Question | Verdict |
|----------|---------|
| Live deploy SHA known | **NOT_VERIFIED** (owner SHA not supplied in 10S.26) |
| If live SHA = `e541e7e` | **Would PASS** verifier (git-only rehearsal) |
| If live SHA = `6535636` | **FAIL** parity (obsolete) |
| Infer parity from timing/`git-main` alias | **Rejected** per [10S.25](./phase-10s25-production-parity-and-release-continuation.md) |

---

## 4. iPhone 9D — owner checklist (P0-3, **NOT_VERIFIED**)

Android [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) **does not** satisfy iPhone.

| # | Step | Result |
|---|------|--------|
| 1 | iPhone **Settings → General → About** — model + **iOS version** | NOT_VERIFIED |
| 2 | **Safari** → `https://www.digitalmusicdatabase.com` | NOT_VERIFIED |
| 3 | Sign in (same **9C/9D entitled** account) | NOT_VERIFIED |
| 4 | **Roll Call** — Purchased / marketplace, download affordance | NOT_VERIFIED |
| 5 | **Download for iPhone** (M4A) | NOT_VERIFIED |
| 6 | **Files** — `Roll Call.m4a` (~787 KB per 9C server stream) | NOT_VERIFIED |
| 7 | Play outside MDB (Music / Files) | NOT_VERIFIED |
| 8 | Leave Safari; confirm file + re-download | NOT_VERIFIED |
| 9 | Complete [9D §4.2](./phase-9d-physical-device-ringtone-acceptance.md); photos **outside git** | NOT_VERIFIED |

---

## 5. Play Console / signing + technical blockers (reconciled)

| ID | Blocker | Verdict | Classification |
|----|---------|---------|----------------|
| P0-2 | Android 9D | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| P0-3 | iPhone 9D | **NOT_VERIFIED** | §4 |
| P0-4 | Deploy SHA parity | **NOT_VERIFIED** | §3 — missing owner SHA |
| P0-5 | Play signing + listing | **BLOCKED** | No Gradle `signingConfigs`; Console not audited — [10S.25](./phase-10s25-production-parity-and-release-continuation.md) §3 |
| — | ESLint | **FAIL** | 71 errors, 188 warnings (`npm run lint` exit 1) |
| — | Video B5 + `videos.public=false` | **BLOCKED** | Fixture + authorization — not app FAIL |
| — | Owner M1/M2/R1 | **NOT_VERIFIED** | Missing token — not entitlement FAIL |
| — | Producer-beat Production | **NOT_VERIFIED** | No catalog fixture |
| — | Refund/license R1 | **NOT_VERIFIED** | No inventory run |

**Android public release:** **ON HOLD** — **not** workspace/store ready.

---

## 6. Safe verification (10S.26)

| Command | Result |
|---------|--------|
| `node --test lib/verify-production-deploy-sha-ancestry.test.mjs` | **3/3 PASS** |
| `node scripts/verify-production-deploy-sha-ancestry.mjs` (no env) | Exit **2** |
| `npm run verify:capacitor-android` | **26/26 PASS** |
| `npm run verify:private-media-delivery` | **PASS** |

---

## 7. Phase 10S.26 verdict

| Workstream | Verdict |
|------------|---------|
| SHA ancestry verifier | **PASS** (delivered + tested) |
| Live P0-4 closure | **NOT_VERIFIED** (no owner SHA) |
| Release register refresh | **PASS** |
| **Phase 10S.26** | **PARTIAL PASS** |

---

## Next phase: **10S.27** — Cursor prompt

```text
Phase 10S.27 — Close P0-4 with owner Vercel SHA OR record iPhone 9D

Path A (P0-4):
  Owner provides VERIFY_PRODUCTION_DEPLOY_SHA from Vercel deployment dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t.
  Run: node --test lib/verify-production-deploy-sha-ancestry.test.mjs
        VERIFY_PRODUCTION_DEPLOY_SHA=<sha> node scripts/verify-production-deploy-sha-ancestry.mjs
  Update android-public-release-readiness-master-audit P0-4 to PASS only if exit 0.

Path B (P0-3):
  Owner executes iPhone checklist phase-10s26 §4; create phase-10s27-iphone-9d-record.md like 10S.24.

Boundaries: no Production writes; preserve WIP; do not claim public release ready while P0-3/5 open.
```

---

*End of Phase 10S.26.*