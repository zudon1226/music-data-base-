# Phase 10A — Production code on staging Preview alignment

**Executed (UTC):** 2026-12-16T04:45:00Z  
**Isolated worktree:** `music-data-base--phase8w79-fe26aa8-isolated` (preserved; parity audit retained)  
**Production app (unchanged):** https://www.digitalmusicdatabase.com  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`

**Legend:** **PASS** | **FAIL** | **NOT_VERIFIED** | **BLOCKER**

**Safety boundary:** No push to `main`, no Production deploy or config change, no migrations, no data sync, no secret values in this report. Main WIP clone and worktree local diffs preserved.

---

## Executive summary

| Goal | Result |
|------|--------|
| Deploy **exact Production code** `f2244cd` to **Vercel Preview** with **staging Supabase** | **PASS** — CLI Preview on project `music-data-base` |
| Staging backend identity (not Production) | **PASS** — `jzlegcbotqfzevtczwhx` / `preview-staging` |
| Payments safely disabled on Preview | **PASS** — `paymentMode: safely-disabled` |
| Public-beta purchase / checkout locks (anonymous marketplace) | **PASS** — matches Production lock flags |
| GitHub-linked Preview for `f2244cd` | **NOT_VERIFIED** — deploy is CLI upload, not a Git push |

---

## 1. Source commit (verified)

| Item | Value |
|------|--------|
| **Target commit** | `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`) |
| **Parent** | `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` (`fe26aa8`) |
| **Subject** | `fix(billing): block live Stripe customer checkout during beta` |
| **Worktree HEAD** | Detached @ `f2244cd` (same as Production deploy SHA) |
| **Upload artifact** | `git archive f2244cd` → `<scratch>` (no worktree WIP files in bundle) |

**Prior Preview lineage ([parity audit](./staging-production-parity-audit.md)):** GitHub **Preview** sample **`6f1d437`** (2026-12-05) is **not** an ancestor of `f2244cd`. No GitHub Deployment row for **`f2244cd`** on **Preview** before this phase (only **Production** rows for `music-data-base` / `music-data-base-ludd`).

---

## 2. Preview deployment identity

| Field | Value |
|-------|--------|
| **Vercel project** | `music-data-base` (`zudon1226-5137s-projects`) |
| **Deployment ID** | `dpl_Bkt2Z5KKRVytcaFShPgFEzGWKHQY` |
| **Target** | `preview` (not production) |
| **Status** | **Ready** |
| **Preview URL** | https://music-data-base-13tue01i1-zudon1226-5137s-projects.vercel.app |
| **Inspector** | https://vercel.com/zudon1226-5137s-projects/music-data-base/Bkt2Z5KKRVytcaFShPgFEzGWKHQY |
| **CLI metadata** | `githubCommitSha=f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (manual meta; not Git integration) |
| **Build duration** | ~75s (Node 24.x, Next.js 16.2.6) |

**Method:** `npx vercel link --project music-data-base` then `npx vercel deploy` (no `--prod`). Vercel OIDC pulled Preview-scoped env into the build (`.env.local` on build machine only; not recorded here).

### Incidental failed deploy (safe)

An initial mistaken deploy to a **new** Vercel project `mdb-phase10a-f2244cd-deploy` (no env vars) **failed** at build (`NEXT_PUBLIC_SUPABASE_ANON_KEY is missing`). That project is **not** `music-data-base`, **not** Production domain, and **not** promoted. Successful alignment deploy is the `music-data-base` Preview above.

---

## 3. Supabase staging identity verification

**Probe:** `GET /api/launch/supabase-server-identity`

| Environment | `serverProjectRef` | `mode` | `deploymentTier` |
|-------------|-------------------|--------|------------------|
| **Production** (reference) | `aehuszoadgqtbkxsliyy` | `production` | `production` |
| **Phase 10A Preview** | `jzlegcbotqfzevtczwhx` | `preview-staging` | `preview` |

**Classification:** **PASS** — Preview runtime resolves **staging** project, not Production.

**Launch readiness:** `GET /api/launch/status` on Preview returned **60/60** required tables OK and **11/11** expected storage bucket names OK against staging.

---

## 4. Stripe / payment disabled verification

**Probe:** `GET /api/ringtones/marketplace` (anonymous)

| Signal | Production | Phase 10A Preview |
|--------|------------|-------------------|
| `paymentMode` | `live` | `safely-disabled` |
| `publicBetaPaidPurchaseLocked` | `true` | `true` |
| `paidCheckoutAvailable` | `false` | `false` |
| `ownerTestCheckout` | (not repeated here) | `false` |

**Classification:** **PASS** for staging-isolation goal — Preview does **not** advertise live customer checkout; beta paid purchase remains locked on the public marketplace surface.

**NOT_VERIFIED:** Owner-authenticated `POST` paid ringtone checkout denial on this Preview URL (Production evidence: [phase 9E](./phase-9e-production-ringtone-purchase-denial.md)). No checkout POST probes were run on Preview (denial-only policy).

---

## 5. Public-beta lock verification

| Check | Result |
|-------|--------|
| Marketplace `publicBetaPaidPurchaseLocked` | **PASS** (`true`) |
| Marketplace `paidCheckoutAvailable` | **PASS** (`false`) |
| `lib/public-beta-ringtone-owner-lock.test.mjs` @ worktree `f2244cd` (with TS loader harness) | **PASS** |
| Sales / subscription / sponsor route POST denial on Preview | **NOT_VERIFIED** (no authenticated session; POST checkout avoided) |
| Per-env Vercel `NEXT_PUBLIC_PUBLIC_BETA_*` variable audit | **NOT_VERIFIED** (names documented in [parity audit](./staging-production-parity-audit.md); values not read) |

---

## 6. Tests run

| Test | Scope | Result |
|------|--------|--------|
| HTTP Supabase identity gate | Live Preview | **PASS** |
| HTTP marketplace lock + payment mode | Live Preview + Production contrast | **PASS** |
| `lib/public-beta-ringtone-owner-lock.test.mjs` | Local @ `f2244cd` tree | **PASS** |
| `verify:public-beta-support` / full `verify:*` matrix | Not executed this phase | **NOT_VERIFIED** |
| Physical handset / browser acceptance | Out of scope (9D) | **NOT_VERIFIED** |

---

## 7. Preserved artifacts

| Artifact | Location | Notes |
|----------|----------|--------|
| Staging vs Production parity audit | [staging-production-parity-audit.md](./staging-production-parity-audit.md) | Unchanged; referenced for lineage |
| This report | `docs/audits/phase-10a-production-code-staging-preview-alignment.md` | Uncommitted local evidence |
| Main WIP clone | `music-data-base-/` @ `3b28842` | Not modified for deploy |

---

## 8. Remaining blockers and follow-ups

| Item | Severity | Notes |
|------|----------|--------|
| **GitHub Preview SHA** | Low | CLI deploy does not update `origin/main` or create a Git-linked Preview deployment for `f2244cd`; GitHub still shows latest Preview **`6f1d437`**. Optional: push a no-op tag/branch or use Git-integrated deploy if dashboard history must show `f2244cd`. |
| **Migration history parity** | Medium | Staging vs Production migration history remains **DIFFERENT** ([parity audit](./staging-production-parity-audit.md)); **no migrations applied** this phase. |
| **Owner paid checkout denial on Preview** | Low | Mirror [9E](./phase-9e-production-ringtone-purchase-denial.md) with owner session when authorized. |
| **Stray Vercel project** | Low | `mdb-phase10a-f2244cd-deploy` failed first deploy; owner may delete in dashboard if unwanted. |
| **Production promotion** | N/A | **Explicitly not done** — do not `vercel deploy --prod` or alias this Preview to Production. |

---

## 9. Sign-off checklist (Phase 10A)

- [x] Exact source commit `f2244cd` identified (parent `fe26aa8`)
- [x] No existing GitHub Preview deployment for `f2244cd` before CLI deploy
- [x] New **Preview** on `music-data-base` — **Ready**
- [x] Staging Supabase ref verified via HTTP
- [x] Payments **safely-disabled** on Preview vs Production **live**
- [x] Public-beta marketplace locks verified (anonymous)
- [x] Production untouched
- [ ] Owner E2E checkout denial on Preview (**NOT_VERIFIED**)

**Recommended next acceptance:** Use the Preview URL above for staging-only feature QA; keep Production acceptance on `www.digitalmusicdatabase.com` @ `f2244cd` per production-first workflow.