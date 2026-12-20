# Staging vs Production parity audit (read-only)

**Audited (UTC):** 2026-12-17T02:30:00Z (Phase **10R.9** license PDF entitlement design)  
**Repository (reference):** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`) on Production; WIP clone `music-data-base-/` carries audit docs + local harness fixes (not deployed)  
**Production app:** https://www.digitalmusicdatabase.com  
**Production Supabase:** `aehuszoadgqtbkxsliyy` (`lib/supabase-config-constants.ts`)  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`  
**Staging Preview @ `f2244cd`:** [phase-10a](./phase-10a-production-code-staging-preview-alignment.md) CLI deploy

**Legend:** **MATCH** | **DIFFERENT** | **NOT_VERIFIED** | **NOT_APPLICABLE** | **UNRESOLVED**

**Safety:** No writes, migrations, deploys, pushes, or data export on either environment. No secret values printed.

---

## Executive conclusions

| Question | Answer |
|----------|--------|
| **Application code on Production vs staging Preview @ `f2244cd`?** | **MATCH** when using 10A Preview URL; legacy GitHub Preview **`6f1d437`** still **DIFFERENT** from `f2244cd`. |
| **Database schemas match?** | **NO** — fingerprints, bucket privacy, column counts still **DIFFERENT**; video RLS/storage bundle **MATCH** post-[10P](./phase-10p-production-video-policy-migration-result.md) ([10B](./phase-10b-deep-database-parity.md)). |
| **Launch HTTP gate trustworthy?** | **PASS** for table probes — **60/60** incl. `platform_errors` + `videos` ([10M](./phase-10m-platform-errors-production-execution-result.md), [10P](./phase-10p-production-video-policy-migration-result.md)). |
| **Security / beta-lock configuration?** | Marketplace locks **MATCH**; Stripe **`paymentMode`** **DIFFERENT** (intentional staging isolation). |
| **Staging as Production RC?** | **NO** — remediation plan [10C](./phase-10c-production-database-remediation-plan.md). |

---

## 1. Git branch, commit, changed files

| Item | Production | Staging / dev | Classification |
|------|------------|---------------|----------------|
| Production Vercel SHA | **`b1fcb06`** (`origin/main`; PR #25 / `0a4df8b` **not merged**) | — | **DIFFERENT** from `f2244cd` tag; launch probe shipped |
| Staging Preview @ code parity | — | **`f2244cd`** (10A) | **MATCH** |
| WIP clone `main` | Not deployed | `3b28842` + local WIP | **NOT_APPLICABLE** to Production |
| Repo migrations @ `f2244cd` | **99** SQL files | Same | **MATCH** |

---

## 2. Vercel deployment targets and Supabase identity

| Target | Supabase ref (HTTP probes) | SHA | Classification |
|--------|----------------------------|-----|----------------|
| **Production** | `aehuszoadgqtbkxsliyy` | **`b1fcb06`** | **PASS** (identity); code **ahead** of `f2244cd` |
| **10A staging Preview** | `jzlegcbotqfzevtczwhx` | `f2244cd` | **MATCH** (code + staging DB) |

---

## 3. Supabase migration history

**Method:** [phase-10b-deep-database-parity.md](./phase-10b-deep-database-parity.md) (read-only CLI + SQL).

| Metric | Staging | Production | Classification |
|--------|---------|------------|----------------|
| `schema_migrations` row count | **113** | **14** (legacy names) | **Operational** / **Historical** — do not equate to migration count |
| `202612141200` video RLS + storage | Applied (policy bundle) | **Applied** (policy bundle @ 10P); history row **false** on both sides pattern | **MATCH** (live policies); **DIFFERENT** (history row absent on Production) |
| `202612152030` support tickets | History + policies | Policies **MATCH**; no history | **Historical/low risk** (RLS match) |
| `202610272000` profile privilege | History + trigger | Trigger **MATCH**; no history | **Historical/low risk** |
| `platform_errors` DDL (`202606070003`) | Table present; history **true** | Table **present** (applied 2026-12-16); history row **false** | **Operational drift** on history only ([10M execution](./phase-10m-platform-errors-production-execution-result.md)) |

---

## 4. Schema, RLS, storage (verified deltas)

| Check | Staging | Production | 10C classification |
|-------|---------|------------|-------------------|
| Full schema fingerprint | Baseline | **DIFFERENT** | **Unresolved** (needs targeted probes) |
| `platform_errors` | Present | **Present** (2026-12-16) | **MATCH** (table); history row **DIFFERENT** |
| Launch table HTTP probe | All **Ready** | **60/60 Ready** @ 17:47Z ([10M execution](./phase-10m-platform-errors-production-execution-result.md)) | **PASS** |
| Video SELECT policies | `videos_anon_read_clear_catalog`, `videos_authenticated_read_catalog_and_own` | **Same policy names** + clearance quals ([10P](./phase-10p-production-video-policy-migration-result.md)) | **MATCH** |
| `storage.objects` video bundle | `videos_bucket_select_guard` + narrowed `app_public_bucket_read_v2` | **Same four-policy bundle**; `app_public_bucket_read_v2` **excludes** `videos` | **MATCH** (RLS); HTTP CDN **NOT_VERIFIED** |
| `songs` / `videos` bucket `public` | **false** | **true** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) confirmed) | **DIFFERENT** / **P0** — owner flag flip **READY** |
| `202612141200` history row | **true** | **false** (post-10P apply via `db query -f`) | **DIFFERENT** (operational drift only) |
| Legacy buckets `music`, `audio`, `artists` | Absent | Present, public | **Historical/low risk** |
| Commerce column counts (`songs`, cart, vault, …) | Higher on staging | Lower / legacy cols on Production | **Unresolved** |
| Support ticket RLS policy names | Match | Match | **MATCH** |

---

## 5. Environment and beta locks

| Signal | Staging Preview | Production | Classification |
|--------|-----------------|------------|----------------|
| `publicBetaPaidPurchaseLocked` | **true** | **true** | **MATCH** |
| `paymentMode` | `safely-disabled` | `live` | **Intentional** |
| Supabase project ref | `jzlegcbotqfzevtczwhx` | `aehuszoadgqtbkxsliyy` | **Intentional** |

---

## 6. Differences requiring attention (prioritized)

1. **Bucket privacy** — **10R** + **10R.3–10R.5** (uncommitted) — deploy before owner flag flip ([10R.5](./phase-10r5-consolidated-private-media-release-review.md)); buckets still **public**.  
2. **Migration history** — `202612141200` / `202606070003` rows absent on Production after CLI apply; optional owner `migration repair`.  
3. **`platform_errors`** — table **MATCH**; optional admin RLS parity vs staging.  
4. **Migration history linearity** — no blanket `db push` ([10C](./phase-10c-production-database-remediation-plan.md) §C).  
5. **Password reset / confirm E2E** — **NOT_VERIFIED** ([9H](./phase-9h-production-password-reset-activation-readiness.md); [10C](./phase-10c-production-database-remediation-plan.md) §D).

---

## 7. Staging as Production release candidate?

**Verdict: NO.** Code @ `f2244cd` can align via 10A Preview; **database and storage security posture do not match** Production.

---

## 8. Safety confirmation

Phases **10M** and **10P** executed authorized Production DDL only (scoped SQL files). **10P** did not change bucket flags, env, or deploy. This parity document was updated to reflect post-10P state.

---

## Next recommended phase

1. **10M execution** — `platform_errors` on Production **PASS** ([execution result](./phase-10m-platform-errors-production-execution-result.md)).
2. **Video `202612141200`** — **DONE** ([10P](./phase-10p-production-video-policy-migration-result.md)).  
3. **Bucket privacy** — Use **`npm run verify:production-owner-readonly`** (10R.28) before **10S**; videos/songs **not ready** until live owner pass ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §5).