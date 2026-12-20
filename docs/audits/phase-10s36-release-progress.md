# Phase 10S.36 — Release progress

**Date:** 2026-12-17 · **Commit:** `0f788aa`  
**Android public release:** **ON HOLD**

---

## P0 gates

| ID | Status | Closed this phase? |
|----|--------|-------------------|
| P0-1 | PASS | — |
| P0-2 | PASS | — |
| P0-3 | NOT_VERIFIED | **No** |
| P0-4 | NOT_VERIFIED | **No** |
| P0-5 | BLOCKED | **No** (repo package extended; Console unchanged) |

**No mandatory gate newly PASS** in 10S.36.

---

## P0-3 & P0-4 owner cards

### P0-3 — iPhone Safari 9D

1. Physical iPhone → **Safari** → `https://www.digitalmusicdatabase.com`  
2. Sign in (ringtone-entitled account, same class as 9C).  
3. Marketplace → **Roll Call** → acquire if needed → **Download for iPhone**.  
4. **Files** → `Roll Call.m4a` present (~787 KB order of magnitude).  
5. Play **outside** MDB; quit Safari; confirm file **persists**.  
6. Return template (no serial/IMEI in git):

```text
Overall iPhone 9D: PASS | FAIL | INCOMPLETE
Device model / iOS / Safari version:
Roll Call download / Files / external play / persistence: PASS or FAIL each
```

### P0-4 — Production deploy SHA

1. [Vercel](https://vercel.com) → MDB project → **Deployments** → filter **Production**.  
2. Open deployment serving **www** → **Details** → **Source / Git** → copy **full Commit SHA** (40 hex).  
3. **Do not** use `origin/main`, `dpl_*`, aliases, or deploy time.  
4. `VERIFY_PRODUCTION_DEPLOY_SHA=<sha> node scripts/verify-production-deploy-sha-ancestry.mjs` → exit **0** = P0-4 PASS.

---

## Implementation (10S.36)

| File | Change |
|------|--------|
| `lib/verify-production-owner-readonly.mjs` | M1/R1 assessors; wired in verifier |
| `lib/verify-production-owner-readonly.test.mjs` | M1/R1 unit cases |
| `scripts/verify-release-acceptance-preflight.mjs` | **New** — missing acceptance env diagnostic |

**Docs:** Play package, B5 runbook, closure matrix (this folder).

---

## Integrated verification (exit codes)

| Command | Exit | Category |
|---------|------|----------|
| `npm run verify:private-media-delivery` | **0** | PASS |
| `npm run verify:capacitor-android` | **0** | PASS |
| `verify-play-console-repo-readiness.mjs` | **0** | PASS |
| `verify-google-play-trust-features.mjs` | **0** | PASS |
| `verify-production-owner-readonly.test.mjs` | **0** | PASS |
| `verify-production-deploy-sha-ancestry.test.mjs` | **0** | PASS |
| `verify-production-video-readonly.test.mjs` | **0** | PASS |
| `verify-release-acceptance-preflight.mjs` | **0** | Informational (4 MISSING lines — expected without owner env) |
| `verify:production-owner-readonly` | **not run** | Needs `VERIFY_OWNER_ACCESS_TOKEN` |
| Live B5 / M1 on Production | **not run** | Authz / fixture |

---

## Authorization boundaries (unchanged)

No Production/staging DB writes, Storage mutations, fixtures, purchases, refunds, deploys, pushes, Play submit, or secrets handling.

---

## Deliverables index

- [Google Play execution package](./phase-10s36-google-play-execution-package.md)  
- [Video B5 runbook](./phase-10s36-video-b5-execution-runbook.md)  
- [Acceptance closure matrix](./phase-10s36-acceptance-closure-matrix.md)

---

*End Phase 10S.36 release progress.*