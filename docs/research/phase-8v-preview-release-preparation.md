# Phase 8V — Preview release preparation and validation (no deploy)

**Date:** 2026-12-14  
**Pushed RC SHA:** `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Scope:** Inspect hosting, env requirements, Phase 8N rollout constraints, blockers, safest Preview path. **No** manual Production deploy, migration, CDN purge, or Supabase Production changes in this phase.

---

## 1. Hosting / Vercel (observed)

| Item | Finding |
|------|---------|
| **Repository** | `https://github.com/zudon1226/music-data-base-` |
| **Production branch** | `main` (push completed Phase 8U) |
| **`vercel.json`** | Ringtone function memory/duration + subscriptions cron only — no video-specific overrides |
| **Linked Vercel projects (GitHub statuses)** | At least **three**: `music-data-base`, `music-data-base-ludd`, `music-data-base-pwa-clean-git-baseline-recovered` |
| **Post-push automation** | Push to `main` triggered **pending** Vercel builds for `12f8ed4` (hosting hook — not an extra Git action) |

**Owner action:** Map each Vercel project to **Production** (`www.digitalmusicdatabase.com`) vs **Preview-only** in the Vercel dashboard. Until confirmed, treat **any** `main` production deployment as high risk (app code ahead of Production DB migration per Phase 8N).

**Phase 8V did not** trigger a new deployment, change env vars, or promote a deployment.

---

## 2. Runtime selection (committed `12f8ed4`)

| Surface | Selector | Staging preview behavior |
|---------|----------|---------------------------|
| Server / API | `resolveServerSupabaseProjectSelection()` | `VERCEL_ENV=preview` + both preview flags + staging URL/keys → `preview-staging` mode |
| Browser | `resolveBrowserSupabaseProjectSelection()` | `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging` + validated staging URL/anon JWT |
| Signed playback API | `isVideoSignedPlaybackServerEnabled()` | Enabled when project ref is in private-bucket list (staging **or** Production ref) |
| Client signed fetch | `isSignedCatalogVideoPlaybackClientEnabled()` | Browser selection ref must be private-bucket ref |
| Catalog player (`page.tsx`) | `fetchStagingCatalogVideoSignedPlaybackUrl` + `isPreviewStagingBrowserAuth()` | **Preview-staging browser mode only** for staging-specific signed fetch path |

**Production Vercel (`VERCEL_ENV=production`):** Server resolver **rejects** preview staging flags; uses Production Supabase only. Signed playback server path can be **on** for Production ref in policy code, but **Production DB/bucket policies are not migrated** in this release step — Phase 8N remains **BLOCKED** for Production cutover.

---

## 3. Environment variables (names only — set in Vercel Preview / local staging)

### Preview deployment targeting **staging** Supabase (`jzlegcbotqfzevtczwhx`)

| Variable | Required | Purpose |
|----------|----------|---------|
| `VERCEL_ENV` | `preview` (host-set) | Tier gate |
| `MDB_PREVIEW_SUPABASE_ENABLED` | `1` | Server preview-staging |
| `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED` | `1` | Client + server pairing |
| `NEXT_PUBLIC_SUPABASE_URL` | Staging host `*.supabase.co` | Must match staging ref |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Staging anon JWT | Ref claim must match URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Staging service JWT | Signing + server routes |
| `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY` | `preview-staging` | Browser staging identity for signed catalog playback UX |

**Optional / local:** `MDB_LOCAL_STAGING_SUPABASE=1` + same flags for `run-staging-dev.mjs` / `.env.staging.local` (never commit).

### Production deployment (reference only — **no changes authorized**)

Production requires Production URL + keys only; preview flags **must be unset**. Beta payment / checkout locks remain per workspace rules — RC does not enable monetization.

---

## 4. P0 blocker — incomplete RC tree at `12f8ed4` (build)

Committed files **import modules that are not in the commit**:

| Committed importer | Missing path (present only as local untracked WIP) |
|--------------------|--------------------------------------------------|
| `app/page.tsx` | `lib/auth-preview-staging-notice.ts` |
| `lib/video-private-bucket-policy.ts` | `lib/supabase-config-constants.ts` |
| `lib/video-playback-staging-server.ts` | `lib/supabase-config-constants.ts` |

Verification:

```text
git cat-file -e HEAD:lib/auth-preview-staging-notice.ts          → not in tree
git cat-file -e HEAD:lib/supabase-config-constants.ts            → not in tree
```

**Impact:** `next build` / Vercel deploy for `12f8ed4` is expected to **fail** module resolution until a **follow-up authorized commit** adds these files (or refactors imports to use only committed `lib/supabase-config.ts` exports).

**Safest Preview path (recommended order):**

1. **Do not** treat Production URL as validated for this SHA until build passes.
2. Owner authorizes a **minimal hotfix commit** on `main` adding only:
   - `lib/supabase-config-constants.ts`
   - `lib/auth-preview-staging-notice.ts`  
   (no unrelated WIP), **or** cherry-pick equivalent exports into committed modules.
3. Re-run local `npm run build` (or CI) on hotfix SHA.
4. Validate **Preview** deployment with §3 env vars against **staging** ref only.
5. Run `npm run verify:staging-video-security-gate` locally (already green pre-push); optional HTTP probes against **Preview URL** once build exists (adapt `BASE_URL` / playback-http port — separate script follow-up).
6. **Defer** Production promotion until Phase 8N Steps B–G (migration snapshot, Support CDN guidance, owner go).

---

## 5. Phase 8N alignment (Preview vs Production)

| Track | Status |
|-------|--------|
| Staging gate (`jzlegcbotqfzevtczwhx`) | **PASS** at RC validation (pre-push) |
| Git RC on `origin/main` | **`12f8ed4`** pushed |
| Vercel Preview validation | **BLOCKED** until build passes (§4) |
| Production migration `202612141200` | **Not applied** (no DB access in workflow) |
| Production CDN purge / Support ticket | **Not done** (8N) |
| Production acceptance matrix | **Not executable** on live Production for this SHA alone |

**Monetization:** No RC changes intended to unlock checkout, subscriptions, or payouts; preserve existing beta locks.

---

## 6. Safest Preview validation plan (after hotfix)

| Step | Action |
|------|--------|
| 1 | Confirm Vercel **Preview** deployment SHA (hotfix) uses staging env §3 |
| 2 | Smoke: home loads, catalog metadata for clear videos |
| 3 | Authenticated owner: play staging test video via signed playback |
| 4 | Negative: anon direct storage URL still denied (staging already gated) |
| 5 | Do **not** point Production domain at Preview env vars |
| 6 | Record Preview URL + SHA in next research note; no secrets in docs |

---

## 7. Blockers summary

| ID | Blocker | Severity |
|----|---------|----------|
| B1 | Missing `auth-preview-staging-notice` + `supabase-config-constants` in `12f8ed4` | **P0** — build |
| B2 | Ambiguous which Vercel project serves Production domain on `main` push | **P1** — operational |
| B3 | Production DB/policy state unknown vs migration file | **P1** — 8N |
| B4 | Playback HTTP gate hardcodes `localhost:3010` — not Preview URL | **P2** — post-Preview HTTP automation |
| B5 | `app/page.tsx` 4× `tsc` errors (known debt) | **P3** — parallel |

---

## 8. Exact next actions

1. **Owner:** Authorize **minimal hotfix commit** for §4 missing modules (separate from Phase 8S inventory) — *not executed in 8V*.
2. **Owner:** Confirm Vercel project ↔ domain mapping; cancel or rollback **Production** deploy of broken `12f8ed4` if production tier built.
3. **Engineering:** After hotfix, run build + Preview smoke + document SHA.
4. **Do not** apply Production migration, purge CDN, or run Production gate until 8N sequence approved.

---

## 9. Boundaries (8V)

No push (beyond completed 8U), no new commits, no Production deploy, no migration, no CDN purge, no credential exposure, unrelated WIP preserved.

---

## 10. Continuation (Phase 8W suggestion)

Prepare hotfix commit inventory (2 files only), local `npm run build` verification plan, and Vercel Preview env checklist template for owner dashboard — execute only when hotfix authorization is granted.