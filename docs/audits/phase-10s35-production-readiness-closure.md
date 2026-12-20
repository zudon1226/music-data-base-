# Phase 10S.35 — Production readiness closure

**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Date:** 2026-12-17  
**Focus:** Release blockers (not ESLint). **No** Production/staging writes, deploy, or purchases in this phase.

**Android public release:** **ON HOLD**

---

## P0 gates (unchanged)

| ID | Status |
|----|--------|
| P0-1 | **PASS** |
| P0-2 | **PASS** |
| P0-3 | **NOT_VERIFIED** |
| P0-4 | **NOT_VERIFIED** |
| P0-5 | **BLOCKED** |

---

## Workstream 1 — Video B5 (why BLOCKED)

### Root cause (precise)

| Factor | State |
|--------|--------|
| Production `public.videos` rows | **0** |
| Production `storage.objects` in `videos` bucket | **0** |
| `videos.public` | **`true`** (bucket still public; flip is separate authorized step) |
| RLS / `videos_bucket_select_guard` | **Present** ([10P](./phase-10p-production-video-policy-migration-result.md)) |
| Playback API | `POST /api/videos/{id}/playback` + signed URL ([10S.18](./phase-10s18-production-video-private-storage-transition-preparation.md)) |
| **B6** (missing id) | **PASS** on Production (`NOT_FOUND`) |
| **B5** (clear id + bytes) | **No `clearId`** → cannot exercise `B5a`/`B5b` |

**Verdict:** B5 is **BLOCKED by authorization + missing Production fixture**, not by absent application code. Synthetic unit tests assess handlers only; they **do not** satisfy B5 acceptance.

### Repo improvements (10S.35)

- `assessB5BlockedWithoutFixture()` + runtime log `B5-acceptance-gate: BLOCKED` with enumerated reasons in [`lib/verify-production-video-readonly.mjs`](../../lib/verify-production-video-readonly.mjs).
- Tests updated in `lib/verify-production-video-readonly.test.mjs`.

### Authorized execution plan (stop before live — not run in 10S.35)

1. **Owner authorization** for Production writes (F1–F2 in [10S.18 §A3](./phase-10s18-production-video-private-storage-transition-preparation.md)).
2. Owner uploads minimal MP4 via normal video path → one `moderation_state='clear'` row; record **id prefix** only in audit.
3. `VERIFY_BASE_URL=https://www.digitalmusicdatabase.com PRODUCTION_CLEAR_VIDEO_ID=<uuid> node scripts/verify-production-video-readonly.mjs` (or package script if wired).
4. **PASS** only when B5-playback-api + B5-signed-video-bytes **PASS** (never log `signedUrl`).
5. Optional: `videos.public=false` **only after** B5 PASS; re-run B1 anon deny + B5.

---

## Workstream 2 — M1 / M2 / R1 / producer-beat

| Probe | Implementation | Evidence gap |
|-------|----------------|--------------|
| **M1** entitled `/api/sales/download` | **Complete** in code + [`verify-production-owner-readonly.mjs`](../../lib/verify-production-owner-readonly.mjs) | **6** — needs owner token + completed purchase row |
| **M2** non-entitled denial | **Complete** (`NON_ENTITLED_ITEM_ID`, denial codes) | **6** — needs harness run; infra errors ≠ entitlement FAIL |
| **R1** refund/license | Inventory scan in owner verifier | **6** — no refunded inventory run |
| **Producer-beat** | Private delivery tests in `verify:private-media-delivery` | **6** — Production `beats=0` on `/api/producers` |

**Static regression (10S.35):** `npm run verify:private-media-delivery` **PASS** (includes sales/refund/license/producer-beat **unit** tests).  
**No** functional gap identified for beta locks or entitlement **code**; gaps are **fixture/token/evidence**.

---

## Workstream 3 — P0-4 SHA verifier

- Owner instructions embedded: `P0_4_OWNER_SHA_INSTRUCTIONS` in [`lib/verify-production-deploy-sha-ancestry.mjs`](../../lib/verify-production-deploy-sha-ancestry.mjs); printed when SHA unset (exit **2**).
- Tests: `node --test lib/verify-production-deploy-sha-ancestry.test.mjs` — **3/3 PASS**.

**Owner steps (summary):** Vercel → Project → Deployments → **Production** → deployment for `www` → **Details** → **Commit SHA** (40 hex) → verifier script.  
**Do not** use `origin/main`, `dpl_*`, aliases, or deployment timestamps as SHA.

---

## P0-3 — iPhone Safari 9D

Use **Safari only** on a **physical iPhone**. Production: `https://www.digitalmusicdatabase.com`.

| Step | Action | Pass criterion |
|------|--------|----------------|
| 1 | Note device model + **iOS version** + Safari version | For audit only — **no** serial/IMEI/UDID in git |
| 2 | Open Production URL in Safari | Site loads |
| 3 | Sign in with ringtone-entitled account (same class as 9C/9D) | Session active |
| 4 | Open ringtone marketplace → **Roll Call** | Listing visible |
| 5 | Acquire if needed (free/beta path); tap **Download for iPhone** | Download starts |
| 6 | Open **Files** app → confirm `Roll Call.m4a` (size ~787 KB per 9C order of magnitude) | File present |
| 7 | Play file **outside** MDB (Files preview or Music) | Audio plays |
| 8 | Force-quit Safari; reopen Files | File **persists** |
| 9 | Complete template in [10S.29 §4](./phase-10s29-release-gate-progress.md); store photos **outside** repo | Owner sends to agent |

**P0-3 PASS** only when owner returns template with **Overall iPhone 9D: PASS**.

---

## Workstream 5 — Play (P0-5)

| Bucket | Status |
|--------|--------|
| Repo implementation (trust, deletion, legal slugs, Capacitor id/version) | **1** — `verify-google-play-trust-features.mjs` **0** fails; **new** `verify-play-console-repo-readiness.mjs` **0** fails |
| Console enrollment, upload key, tracks, Data Safety, listing assets | **4** / **3** — worksheet [10S.29](./phase-10s29-play-console-owner-worksheet.md) **B** still blank |

**Not done:** AAB upload, signing secrets, Console toggles.

---

## Workstream 6 — Validation run (10S.35)

| Command | Exit | Notes |
|---------|------|-------|
| `npm run verify:private-media-delivery` | **0** | Audio/sales/refund/license/video **policy** units |
| `npm run verify:capacitor-android` | **0** | 26/26 |
| `node scripts/verify-google-play-trust-features.mjs` | **0** | |
| `node scripts/verify-play-console-repo-readiness.mjs` | **0** | New |
| `node --test lib/verify-production-deploy-sha-ancestry.test.mjs` | **0** | 3 tests |
| `node --test lib/verify-production-video-readonly.test.mjs` | **0** | incl. B5 BLOCKED gate |
| `VERIFY_PRODUCTION_DEPLOY_SHA=` ancestry script | **2** | Expected; prints owner instructions |
| `npm run verify:production-owner-readonly` | **not run** | Requires owner token — would be **6** |
| Live B5 HTTP | **not run** | **5** — no fixture |

---

## Files changed (10S.35)

| File | Change |
|------|--------|
| `lib/verify-production-deploy-sha-ancestry.mjs` | P0-4 Vercel SHA owner instructions |
| `lib/verify-production-deploy-sha-ancestry.test.mjs` | Assert instructions export |
| `lib/verify-production-video-readonly.mjs` | B5 `BLOCKED` gate diagnostics |
| `lib/verify-production-video-readonly.test.mjs` | Fixture-block tests |
| `scripts/verify-play-console-repo-readiness.mjs` | **New** — worksheet column A static checks |

---

## Blockers resolved this phase

| Resolved | Detail |
|----------|--------|
| **None** of P0-3/4/5, B5, M1/M2/R1 | Evidence/authorization unchanged |
| **Tooling** | Clearer P0-4 + B5 BLOCKED reasons; Play repo readiness script |

See [blocker matrix](./phase-10s35-blocker-resolution-matrix.md).

---

## Mandatory release status

**At least one mandatory requirement remains open** (P0-3, P0-4, P0-5 + non-P0 Android media/security items). **Do not** declare public-release readiness.

---

*End of Phase 10S.35 production readiness closure.*