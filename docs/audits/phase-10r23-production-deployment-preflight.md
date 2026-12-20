# Phase 10R.23 — Production deployment preflight

**Prepared (UTC):** 2026-12-17  
**Target commit (GitHub `main`):** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`  
**Merged PR:** [#26](https://github.com/zudon1226/music-data-base-/pull/26) · feature tip `10faf290` · integrated 10R `af5309e`  
**Production URL:** https://www.digitalmusicdatabase.com  
**Supabase Production ref:** `aehuszoadgqtbkxsliyy` (via live identity probe)

**Method:** Read-only GitHub, HTTP probes, static repo/config trace. **No** deploy, rollback, credentials, DB/Storage writes, or bucket changes.

---

## 1. GitHub state

| Check | Result |
|-------|--------|
| PR #26 | **MERGED** @ `2026-12-17T01:54:01Z` |
| `origin/main` tip | **`6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`** ✓ |
| Expected merge commit | **Matches** |
| `af5309e` ancestor of `main` | **Yes** |
| Newer commits after `6c4ce27` | **None** (tip is merge commit) |

**History on `main` (recent):**

```
6c4ce27 Merge pull request #26 …
10faf29 Merge origin/main into fix/phase-10r-private-media-delivery (10R.16)
af5309e fix(media): enforce private media and sales entitlements
bd95912 fix(media): prepare private bucket delivery
32c1a6e fix(launch): probe missing tables with limit(1) select (#25)
```

**SHA Production should receive after successful Vercel Production deploy:** **`6c4ce27`** (merge commit; includes full 10R tree via `10faf290` / `af5309e`).

---

## 2. Vercel (read-only)

### 2.1 Project identity (repository evidence)

| Item | Evidence |
|------|----------|
| Primary project name (GitHub status context) | **`Vercel – music-data-base`** |
| `vercel.json` | Present — function memory/duration for ringtone process; daily subscription cron |
| Repo ↔ Vercel | GitHub commit statuses on `6c4ce27` reference Vercel deployments (linked from PR #26 bot) |
| **Production vs Preview** | **Production** deploys typically tracked on context **`Vercel – music-data-base`** tied to **`main`**; separate contexts **`music-data-base-ludd`** and **`music-data-base-pwa-clean-git-baseline-recovered`** are **additional Vercel projects** (Preview/matrix) — **do not** treat their SUCCESS/FAILURE alone as Production acceptance |

### 2.2 Deploy state for merge commit `6c4ce27` (GitHub Status API, audit time)

| Context | State | Notes |
|---------|-------|--------|
| **Vercel – music-data-base** | **pending** | “Vercel is deploying your app” — started ~`2026-12-17T01:54:04Z` after merge |
| Vercel – music-data-base-ludd | **success** | Preview/auxiliary project |
| Vercel – music-data-base-pwa-clean-git-baseline-recovered | **failure** | Auxiliary project; inspect via Vercel dashboard/`vercel inspect` if blocking org policy |
| App \| Default | **failure** | Third-party/default check |

**Automatic Production deployment:** **Likely started** (primary context pending). **Not complete** at audit time — **re-poll** GitHub statuses or Vercel dashboard before owner sign-off.

### 2.3 Currently deployed Production SHA

| Source | SHA | Confidence |
|--------|-----|------------|
| [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §1.1 (2026-12-16) | **`32c1a6ea34ad80754d411454f86e30e5748933af`** | **Documented** last known Production deploy |
| Live `GET /api/launch/status` + identity | Launch **ok**, tables ready, `deploymentTier: production` | **Runtime healthy** on **prior** build; **does not expose** `VERCEL_GIT_COMMIT_SHA` publicly |
| GitHub `deployments?environment=Production` API | Stale unrelated SHAs (June) | **Not reliable** for current Vercel |

**Working assumption:** Production is still **`32c1a6e`** until Vercel Production shows **`6c4ce27`** live (owner dashboard or post-deploy probe comparing behavior).

### 2.4 Configuration readiness (names only — no values)

Production launch probe reports **presence** (not values): `hasSupabaseUrl`, `hasAnonKey`, `hasServiceRoleKey`, `siteUrl` configured.

**Core env names (code references — must exist on Vercel Production):**

| Category | Variables (names only) |
|----------|-------------------------|
| Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Site | `NEXT_PUBLIC_SITE_URL`, `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA` (injected by Vercel at build/runtime) |
| Identity / preview guards | `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY`, `MDB_PREVIEW_SUPABASE_ENABLED`, `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED` (must **not** steer Production to staging) |
| Stripe / beta | `STRIPE_SECRET_KEY`, `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE`, marketplace/webhook secrets (see `lib/billing/stripe-safety.ts`, webhook routes) |

**Readiness:** Live launch checks **PASS** on current Production host — env **present**. New SHA **`6c4ce27`** uses same surface; **no new migration** in 10R PR for deploy gate.

**Do not** copy Preview env into Production; confirm **`VERCEL_ENV=production`** on Production deployment in Vercel UI.

---

## 3. Rollback procedure (document only)

| Item | Value |
|------|--------|
| **Current Production SHA (assumed)** | `32c1a6e` |
| **Proposed SHA** | `6c4ce27` |
| **Previous known-good** | `32c1a6e` (launch 60/60, pre-10R media entitlement) |

**Vercel rollback (owner):**

1. Open Vercel → project **music-data-base** → **Deployments**.
2. Locate last **Production** deployment for git **`32c1a6e`** (or prior green Production).
3. **Promote to Production** / **Redeploy** that deployment (instant rollback of application code).
4. Confirm https://www.digitalmusicdatabase.com launch probe and owner smoke tests.

**Git rollback (alternative):** Revert merge commit on `main` and redeploy — slower; prefer Vercel promotion for app-only rollback.

**Database / Storage:**

- **10R deploy** does not require DDL for entitlement features (uses existing tables).
- **No automatic rollback** for `purchase_history` / `license_records` rows changed **after** new code is live (refunds, purchases) — operational/data concern, not reversed by redeploy alone.
- **Bucket `public` flags** — unchanged by this deploy; if **10S** executed later, rollback buckets with `UPDATE storage.buckets SET public = true` per [10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §5.

**Irreversible via deploy rollback:** User-downloaded PDFs, offline files, Stripe charges, refund webhooks already applied, deleted `license_records` after refund.

---

## 4. Production acceptance tests

Legend: **STATIC** = covered by repo verifiers at `10faf290` / `6c4ce27` tree; **RUNTIME** = required on https://www.digitalmusicdatabase.com after Production deploy **`6c4ce27`**.

### 4.1 Media delivery

| ID | Test | Type |
|----|------|------|
| A1 | Clear catalog song playback via `/api/audio` (no anonymous public `songs` URL) | **RUNTIME** |
| A2 | Restricted/pending song → `/api/audio` denied | **RUNTIME** |
| A3 | Service-role download path used server-side (no public fallback when bucket still public) | **STATIC** (`private-media-delivery`, `producer-beat-private-delivery`) + **RUNTIME** sample |
| A4 | Clear video `POST /api/videos/{id}/playback` → signed URL | **RUNTIME** (catalog sparse on Production) |
| A5 | Video pending/foreign → playback denied | **RUNTIME** |
| A6 | Producer beat catalog → trusted `/api/audio` / producers route | **STATIC** + **RUNTIME** |

### 4.2 Marketplace downloads

| ID | Test | Type |
|----|------|------|
| M1 | Completed purchase → `GET /api/sales/download` bytes | **RUNTIME** |
| M2 | Refunded / no purchase → download denied | **RUNTIME** + **STATIC** (`sales-download-entitlement`) |
| M3 | Vault client uses authenticated sales download URL | **STATIC** (`verify-sales-license-auth`) |
| M4 | Pending purchase → no bytes / no completed vault | **RUNTIME** |

### 4.3 Licenses / PDF

| ID | Test | Type |
|----|------|------|
| L1 | Free `free-*` license visible + PDF | **RUNTIME** |
| L2 | Paid license only with `completed` purchase on GET `/api/licenses` | **RUNTIME** |
| L3 | Refunded paid → absent from list; vault/catalog cannot mint paid PDF | **RUNTIME** |
| L4 | Ambiguous `transaction_id` withheld | **STATIC** + **RUNTIME** edge row if exists |
| L5 | Paid PDF download re-hits GET | **RUNTIME** |

### 4.4 Refunds

| ID | Test | Type |
|----|------|------|
| R1 | Full `charge.refunded` → purchase refunded, vault removed | **RUNTIME** (TEST Stripe) |
| R2 | `license_records` deleted for matching `transaction_id` | **RUNTIME** |
| R3 | Partial refund → no license revoke | **STATIC** (10R.6 skip) |
| R4 | Sponsor `charge.refunded` branch isolated | **STATIC** (marketplace webhook verifier) |

### 4.5 Payments / isolation

| ID | Test | Type |
|----|------|------|
| P1 | Beta paid sales checkout still blocked for general users | **RUNTIME** + env |
| P2 | `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` guard on sales/sponsor | **STATIC** (merged `main` + `stripe-safety`) |
| P3 | Ringtone flows unchanged / independent of sales refund sync | **STATIC** |

### 4.6 Launch / infra

| ID | Test | Type |
|----|------|------|
| I1 | `GET /api/launch/status` 60/60 | **RUNTIME** (currently **PASS** on live host) |
| I2 | Identity `aehuszoadgqtbkxsliyy` | **RUNTIME** |

**Documented limitations ([10R.10](./phase-10r10-license-pdf-entitlement-remediation.md), [10R.21](./phase-10r21-final-pr-review-readiness.md)):** offline PDFs; partial refunds; legacy ambiguous license IDs; `/api/audio` ≠ sales download entitlement.

---

## 5. Phase 10S readiness (bucket privacy)

Per [10Q](./phase-10q-production-bucket-privacy-final-preflight.md):

| Item | State |
|------|--------|
| **`videos.public` / `songs.public` on Production** | **`true`** (unchanged; public anonymous object URLs still possible at Storage layer) |
| **10R application on Production** | **Not yet** — code at **`6c4ce27`** pending/alternate SHA **`32c1a6e`** live |
| **10P video RLS policies** | Applied (prerequisite met) |
| **Order of execution** | (1) Deploy **10R** app to Production → acceptance §4 → (2) `videos.public = false` → verify → (3) `songs.public = false` → verify |
| **Rollback criteria for 10S** | Per-step `public = true` if matrix fails |
| **Blockers** | **Deploy 10R first**; song legacy `audio_url` public URLs (10Q §2.2); optional code hardening in PR already improves `/api/audio` / sales paths but **legacy rows** may still exist |

**Do not** flip buckets until Production deploy **`6c4ce27`** passes §4 acceptance.

---

## 6. Deployment authorization readiness

| Criterion | Status |
|-----------|--------|
| GitHub `main` at `6c4ce27` | **READY** |
| PR merged | **DONE** |
| Vercel Production deploy `6c4ce27` | **IN PROGRESS / NOT_VERIFIED** (primary context **pending**; auxiliary **pwa** project **failed**) |
| Env on current Production | **PASS** (probe) |
| Static verifiers on tree | **PASS** (pre-merge local at `10faf290`) |
| Production runtime acceptance | **NOT_RUN** |
| 10S bucket privacy | **BLOCKED** until app deploy + §4 |

### Verdict: **READY FOR SEPARATE DEPLOY AUTHORIZATION WITH CONDITIONS**

**Conditions:**

1. Wait for **`Vercel – music-data-base`** status **SUCCESS** on commit **`6c4ce27`** (or confirm Production deployment in Vercel UI).
2. Resolve or explicitly waive **pwa-clean** project failure if it gates org merges (not necessarily Production).
3. After Production serves **`6c4ce27`**, execute **§4 RUNTIME** matrix on Production URL.
4. Schedule **10S** only after §4 pass.

**Not authorized in 10R.23:** Promote deployment, Production manual deploy, bucket updates.

---

## 7. Local workspace

| Item | Status |
|------|--------|
| Recovery stash `stash@{0}` (10R.16) | **Preserved** |
| Unrelated WIP | **Unchanged** (not part of `main`) |

---

*End of 10R.23 preflight.*