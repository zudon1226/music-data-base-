# Phase 10S.29 — Play Console worksheet and release gate progress

**As of:** 2026-12-17  
**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**`origin/main`:** `e541e7e` — **not** assumed deployed  
**WIP:** Preserved (not broadly staged)

**Android public release:** **ON HOLD**

---

## 1. Baseline

| Item | Value |
|------|--------|
| Local `HEAD` | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` |
| Live deploy SHA | **NOT_VERIFIED** |
| Vercel deployment (last documented) | `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` [10S.25](./phase-10s25-production-parity-and-release-continuation.md) |

---

## 2. P0 matrix

| ID | Verdict | 10S.29 |
|----|---------|--------|
| P0-1 | **PASS** | — |
| P0-2 | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| P0-3 | **NOT_VERIFIED** | §4 |
| P0-4 | **NOT_VERIFIED** | §3 |
| P0-5 | **BLOCKED** | [Worksheet](./phase-10s29-play-console-owner-worksheet.md) |

---

## 3. P0-4 — Production deploy SHA

**Status:** **NOT_VERIFIED** — no owner SHA in 10S.29 session.

**Evidence required to close P0-4:**

1. Exact **Git commit** from Vercel Production deployment (dashboard for `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` or current `www` deployment).
2. Local run (read-only git):

```bash
VERIFY_PRODUCTION_DEPLOY_SHA=<full-or-short-sha> node scripts/verify-production-deploy-sha-ancestry.mjs
node --test lib/verify-production-deploy-sha-ancestry.test.mjs
```

3. **PASS** only if verifier exits **0** (`PRODUCTION_DEPLOY_PARITY=PASS`).

**Forbidden:** Using `e541e7e` rehearsal or `origin/main` tip as live proof without matching Vercel SHA.

**10S.29 run:** unset SHA → exit **2**, `PRODUCTION_DEPLOY_PARITY=NOT_VERIFIED_OR_FAIL`.

---

## 4. P0-3 — iPhone Safari 9D

**Status:** **NOT_VERIFIED**

| # | Step |
|---|------|
| 1 | Record iPhone model + **iOS** version |
| 2 | **Safari** → Production URL |
| 3 | Sign in — 9C/9D entitled account |
| 4 | **Roll Call** — download affordance |
| 5 | **Download for iPhone** (M4A) |
| 6 | **Files** — `Roll Call.m4a` (~787 KB per 9C) |
| 7 | Play outside MDB |
| 8 | Persistence after leaving Safari |
| 9 | Complete template below; photos **outside git** |

```text
=== MDB Phase 9D — iPhone only ===
Timestamp:
Device / iOS / Safari version:
Roll Call download: PASS | FAIL | NOT_PERFORMED
Files save: PASS | FAIL | NOT_PERFORMED
External playback: PASS | FAIL | NOT_PERFORMED
Persistence: PASS | FAIL | NOT_PERFORMED
Overall iPhone 9D: PASS | FAIL | INCOMPLETE
```

Android [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) **does not** close P0-3.

---

## 5. P0-5 — Play Console

Delivered: **[phase-10s29-play-console-owner-worksheet.md](./phase-10s29-play-console-owner-worksheet.md)** (A/B/C/D columns).

No AAB upload or Play submit in this phase.

---

## 6. Lint (scoped)

**File:** `components/account/hidden-content-panel.tsx`  
**Change:** Inline mount fetch + `cancelled` cleanup (10S.22 pattern).

| Metric | 10S.28 | 10S.29 |
|--------|--------|--------|
| ESLint errors | 70 | **69** |
| Warnings | 188 | **188** |
| `npm run lint` | exit 1 | exit **1** |

---

## 7. Other acceptance (classification)

| Item | Verdict | Not a FAIL because |
|------|---------|---------------------|
| Video B5 / `videos.public=false` | **BLOCKED** | Fixture + authorization |
| M1 / M2 / R1 | **NOT_VERIFIED** | Missing owner token / inventory |
| Producer-beat Production | **NOT_VERIFIED** | No catalog fixture |

---

## 8. Safe verification (10S.29)

| Command | Result |
|---------|--------|
| `npm run lint` | **69** errors, **188** warnings, exit **1** |
| `npm run verify:capacitor-android` | **26/26 PASS** |
| `node scripts/verify-google-play-trust-features.mjs` | **0** fails |
| `node scripts/verify-production-deploy-sha-ancestry.mjs` | exit **2** |
| `npx eslint components/account/hidden-content-panel.tsx` | exit **0** |

---

## 9. Remaining blockers (ordered)

1. **P0-4** — Owner Vercel SHA + ancestry verifier exit **0**  
2. **P0-3** — iPhone 9D handset evidence  
3. **P0-5** — Play worksheet **C** rows + signing (**B** verification)  
4. ESLint **69** errors (hygiene)  
5. Video B5 (**BLOCKED**, non-P0 Android ringtone)

---

## 10. Phase 10S.29 verdict

**PARTIAL PASS** — worksheet + lint −1; **no** mandatory P0 closed.

---

## Next phase: **10S.30** — Cursor prompt

```text
Phase 10S.30 — Owner returns Play worksheet B-column OR P0-4 SHA OR iPhone 9D

Path A: Owner fills Play Console columns in phase-10s29-play-console-owner-worksheet.md (no secrets);
  update P0-5 to PARTIAL or PASS only for verified B items.

Path B: VERIFY_PRODUCTION_DEPLOY_SHA=<vercel> → exit 0 → P0-4 PASS in master audit.

Path C: iPhone 9D evidence → phase-10s30-iphone-9d-record.md.

Path D: Lint one file (e.g. activity-feed-panel.tsx).

Boundaries: no Production writes; ON HOLD until all P0 PASS.
```

---

*End of Phase 10S.29.*