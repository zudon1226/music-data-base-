# Phase 10C — Production database security gap remediation preparation (read-only)

**Prepared (UTC):** 2026-12-16T17:20:00Z  
**Application code reference:** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`) — Production deploy  
**Production app URL:** https://www.digitalmusicdatabase.com  
**Production Supabase (locked in repo):** `aehuszoadgqtbkxsliyy` — `lib/supabase-config-constants.ts`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`  
**Evidence chain:** [phase-10b-deep-database-parity.md](./phase-10b-deep-database-parity.md), [phase-9h-production-password-reset-activation-readiness.md](./phase-9h-production-password-reset-activation-readiness.md), [phase-10a-production-code-staging-preview-alignment.md](./phase-10a-production-code-staging-preview-alignment.md)

**Safety boundaries observed:** Read-only SQL (`supabase db query --read-only`); public `GET /api/launch/status` only. **No** migrations, DDL, DML, bucket changes, dashboard edits, deploy, push, commit, or credentials in this report.

**Legend:** **Security-critical** | **Launch-blocking** | **Operational** | **Intentional** | **Historical/low risk** | **Unresolved** | **NOT_VERIFIED**

---

## Verdict

| Question | Answer |
|----------|--------|
| Is Production database parity with staging / repo @ `f2244cd` **ready** for public-beta sign-off? | **NO** |
| Primary security gaps | Video RLS + `storage.objects` policies (**`202612141200` not applied**); Production `videos`/`songs` bucket **public** flags + wider `app_public_bucket_read_v2` |
| Primary launch integrity gap | **`platform_errors`** absent in SQL catalog; **`/api/launch/status` false positive** on Production |
| Safe to blanket `db push` or schema sync? | **NO** — history skew (staging **113** vs Production **14** `schema_migrations` rows) |

**Next safe phase:** **10D** — owner-authorized deploy of launch probe fix, reconcile launch JSON vs SQL catalog, read-only Storage/video probes, then **explicitly authorized** single-migration Production apply (no blanket sync).

---

## Workstream A — Migration `202612141200` (video catalog RLS + storage guard)

### A.1 Source file (complete)

`supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` — transaction `begin`/`commit` with `DO $$` preflight block, then policy DDL only. **Does not** `INSERT`/`UPDATE` data, **does not** alter `storage.buckets` rows, **does not** create or drop tables.

### A.2 Every object changed (exhaustive)

| Layer | Object | Operation |
|-------|--------|-----------|
| **Preflight only** | `public.videos`, `storage.objects`, column `videos.moderation_state`, `public.is_platform_admin(uuid)`, `public.storage_policy_is_platform_admin()` | Existence checks; abort transaction if missing |
| **Preflight only** | `pg_policies` on `public.videos` | Requires `public_catalog_read` **or** `videos_anon_read_clear_catalog` |
| **`public.videos`** | Policy `public_catalog_read` | **DROP** |
| **`public.videos`** | Policy `videos_anon_read_clear_catalog` | **DROP** (if exists) → **CREATE** `FOR SELECT TO anon USING (moderation_state = 'clear')` |
| **`public.videos`** | Policy `videos_authenticated_read_catalog_and_own` | **DROP** (if exists) → **CREATE** `FOR SELECT TO authenticated` — clear catalog **or** `user_id = auth.uid()` **or** `is_platform_admin()` |
| **`public.videos`** | `owners_insert`, `owners_update`, `owners_delete`, `platform_admin_full_access` | **Unchanged** (comment only) |
| **`storage.objects`** | Policy `videos_bucket_select_guard` | **DROP** → **CREATE** **RESTRICTIVE** `FOR SELECT TO anon, authenticated` — allow `videos` only for authenticated owner folder or `storage_policy_is_platform_admin()` |
| **`storage.objects`** | Policy `app_authenticated_videos_bucket_read_v2` | **DROP** → **CREATE** `FOR SELECT TO authenticated` on `bucket_id = 'videos'` with owner-folder or admin |
| **`storage.objects`** | Policy `app_public_bucket_read_v2` | **DROP** → **CREATE** — anon+authenticated read only buckets: `songs`, `covers`, `albums`, `producer-beats`, `ringtone-previews` (**`videos` removed**) |
| **`storage.objects`** | Policy `app_bucket_select_boundary_v2` | **DROP** → **CREATE** **RESTRICTIVE** — full rewrite; `videos` allowed only for authenticated owner/admin branch |

**Buckets (configuration):** Migration text references bucket id **`videos`** in policies only. Live `storage.buckets.public` on Production remains **true** per [10B](./phase-10b-deep-database-parity.md) — **not modified** by this SQL.

**Storage API operations affected:** Postgres RLS evaluation for `storage.objects` **SELECT** (includes list/sign paths used by Storage API). Upload/delete policies are **not** touched in this file.

### A.3 Verified staging vs Production difference ([10B](./phase-10b-deep-database-parity.md) read-only)

| Artifact | Staging `jzlegcbotqfzevtczwhx` | Production `aehuszoadgqtbkxsliyy` |
|----------|--------------------------------|----------------------------------|
| History row `202612141200` | Present | **Absent** |
| `videos_anon_read_clear_catalog` | Present | **Absent** |
| `videos_authenticated_read_catalog_and_own` | Present | **Absent** |
| `public_catalog_read` on `videos` | Absent | **Present** (open catalog SELECT per 10B) |
| `videos_bucket_select_guard` | Present | **Absent** |
| `app_authenticated_videos_bucket_read_v2` | Present | **Absent** |
| `app_public_bucket_read_v2` includes `videos` | No (post-migration intent) | **Yes** |
| `videos` bucket `public` flag | **false** | **true** |
| `videos.moderation_state` column | Present | Present |
| Video compatibility columns | Present | Present (extra legacy columns on Production) |

### A.4 Application and client paths depending on these policies

| Path | Role | Policy dependency |
|------|------|-------------------|
| `POST /api/videos/[id]/playback` | Server signs object URL | Reads `public.videos` row (server **service role** bypasses RLS); `createSignedUrl` on `videos` bucket |
| `GET /api/videos/[id]/download`, `GET/PATCH/DELETE /api/videos/[id]` | Entitlement + metadata | Server client; `evaluateVideoSignedPlaybackAccess` / moderation (`lib/video-playback-access.ts`) |
| `GET/POST /api/videos` (list/create) | Catalog + mutations | Authenticated writes use owner policies (unchanged by migration) |
| `app/api/video-upload/route.ts`, `app/api/upload-video/route.ts` | Upload / signed upload | `storage.from('videos').upload` / `createSignedUploadUrl` — authenticated storage policies (not dropped) |
| `lib/video-signed-playback-client.ts`, `app/page.tsx` | Browser playback | Calls playback API; no direct anon Storage SELECT for private-bucket refs |
| `lib/video-private-bucket-policy.ts` | Ref lock | Production ref expects **private** bucket semantics + signed playback |
| `app/api/videos/repair-urls/route.ts` | Owner repair | Skips public URL repair when private bucket mode |
| `app/api/platform/storage-cleanup/route.ts` | Admin cleanup | Service role lists `videos` bucket objects |
| Client direct Storage URL | Legacy / leak surface | **Production risk:** public bucket + `app_public_bucket_read_v2` including `videos` may allow anon **HTTP object** access without app gates |

Object path convention: `{auth.uid()}/{filename}` (`lib/desktop-video-upload-runner.ts`), matching policy `(storage.foldername(name))[1] = auth.uid()::text`.

### A.5 Legitimate access — break vs preserve analysis

| Scenario | Production today | After `202612141200` (expected) | Break risk |
|----------|------------------|----------------------------------|------------|
| Public **clear** catalog playback via app signed URL | Works via server signing | **Should preserve** — signing uses service role | **Low** if smoke `POST …/playback` passes |
| Anon read of **non-clear** / pending video **metadata** | May succeed via `public_catalog_read` | **Denied** to anon | **Intentional** security tightening; verify no UI assumes anon sees pending rows |
| Anon **direct** `/object/public/videos/...` URL | **Elevated risk** today | Policy + boundary should **deny** anon object read even if bucket flag stays public | **Low** for app; **NOT_VERIFIED** until HTTP probe |
| Owner upload / manage own videos | Authenticated policies | **Unchanged** insert/update paths | **Low** |
| Platform admin moderation | `is_platform_admin()` / `storage_policy_is_platform_admin()` | Explicit in new SELECT policies | **Low** if admin helpers exist (preflight requires them) |
| Cross-user video metadata scrape | Easier on Production today | Harder | **Not a regression** — security improvement |

**Do not infer safety from filename alone:** staging proof required **restrictive guard +** `app_public_bucket_read_v2` hotfix together (comments in migration lines 98–100).

### A.6 Preflight checks (Production, read-only before authorized apply)

Run as SELECT/`DO` read-only simulation where possible:

1. `to_regclass('public.videos')`, `to_regclass('storage.objects')` non-null.  
2. `information_schema.columns` — `videos.moderation_state` exists.  
3. `to_regprocedure('public.is_platform_admin(uuid)')` and `storage_policy_is_platform_admin()` exist.  
4. `pg_policies` — `public_catalog_read` on `videos` **present** (first apply path).  
5. Export **backup** of current `pg_policies` rows for `public.videos` and `storage.objects` (owner tooling).  
6. Confirm no active dependency on anon listing **all** videos regardless of `moderation_state` (product review).

### A.7 Rollback / recovery

| Step | Action |
|------|--------|
| Before apply | Store policy definition dump for: `public_catalog_read`, `app_public_bucket_read_v2`, `app_bucket_select_boundary_v2`, and any dropped guards |
| Rollback SQL | Re-create pre-apply policies from dump; drop `videos_anon_read_clear_catalog`, `videos_authenticated_read_catalog_and_own`, `videos_bucket_select_guard`, `app_authenticated_videos_bucket_read_v2` if reverting fully |
| App | No SHA requirement for policy-only rollback; re-run playback smoke |
| Incident | Rollback **weakens** security — use only for availability incidents |

### A.8 Post-migration verification criteria

| # | Check | Method |
|---|--------|--------|
| 1 | Policy names match staging bundle | Read-only `pg_policies` spot query |
| 2 | `app_public_bucket_read_v2` **excludes** `videos` | Policy text |
| 3 | Clear catalog video plays in UI | Owner browser `POST /api/videos/{id}/playback` |
| 4 | Anon Storage fetch foreign `videos` object | **NOT_VERIFIED** until 10D HTTP deny probe |
| 5 | Owner upload completes | Single owner test on authorized window |
| 6 | Non-admin cannot read other user pending video row | API/RLS spot test |

---

## Workstream B — `platform_errors` discrepancy

### B.1 Why staging has the table

| Fact | Evidence |
|------|----------|
| DDL source in repo | `supabase/migrations/202606070003_create_platform_errors.sql` |
| Staging catalog | `to_regclass('public.platform_errors')` **exists** ([10B](./phase-10b-deep-database-parity.md) §5.4) |
| Staging migration history | Staging received platform/monitoring DDL along the **113-row** history path |
| Runtime consumers | `lib/platform-error-reporting.ts`, `app/api/platform/errors/route.ts`, `lib/platform-control-center-service.ts`, `scripts/verify-public-beta-monitoring.mjs` |

### B.2 Why Production returns `42P01`

| Fact | Evidence |
|------|----------|
| No relation | `to_regclass('public.platform_errors')` → **null**; `information_schema` → false ([10B](./phase-10b-deep-database-parity.md), 10C reconfirm read-only) |
| History | Production **14** legacy `schema_migrations` rows — many repo migrations never recorded; DDL not applied for this table |
| Launch list | `platform_errors` still listed in `REQUIRED_LAUNCH_TABLES` (`lib/launch-readiness.ts` line 38) |

### B.3 Why `/api/launch/status` reported Ready anyway

**Implementation trace (deployed behavior @ `f2244cd` prior to local fix):**

```
GET app/api/launch/status/route.ts
  → getSupabaseServerClient()  // service role — lib/server-supabase.ts
  → checkTable(name) for each REQUIRED_LAUNCH_TABLES
  → supabase.from(name).select("*", { head: true, count: "exact" })
  → ok: !error  // any null error ⇒ Ready
```

| Observation | Result |
|-------------|--------|
| Production SQL | Table **missing** |
| Production `GET /api/launch/status` (Dec 2026) | `platform_errors`: **`ok: true`, `message: "Ready"`** |
| Staging SQL | Table **present** |
| Staging launch (10B) | Also **Ready** (expected when table exists) |

**Root cause (evidence-backed):**

1. **Definite:** Launch gate treated **absence of `error`** as proof of schema readiness — no classification of PostgREST missing-relation codes, no HTTP status guard, no SQL catalog cross-check.  
2. **Definite:** Production catalog contradicts a **Ready** label for `platform_errors`.  
3. **Unresolved:** Why live PostgREST probe on Production returned **no** `error` while SQL reports missing relation — hypotheses: env ref mismatch (owner must confirm Vercel URL matches `aehuszoadgqtbkxsliyy`), or client/HEAD edge case. **Authoritative check:** read-only `to_regclass` / `information_schema`, not launch JSON alone.

### B.4 Prepared correction (local WIP, not deployed)

| File | Behavior |
|------|----------|
| `lib/launch-table-readiness.ts` | `classifyLaunchTableProbe` — fail on `PGRST205`, `42P01`, missing-table messages, HTTP ≥ 400 |
| `app/api/launch/status/route.ts` | Uses `probeLaunchTable` |
| `lib/launch-table-readiness.test.mjs` | Missing-table + existing-table (`probeLaunchTable` mock) cases |

**Follow-up:** `lib/platform-control-center-service.ts` still uses `ok: !result.error` for first 12 tables — align in a future commit.

**Do not** create `platform_errors` on Production in this phase.

### B.5 Regression tests (run locally)

| Test | Covers |
|------|--------|
| `node lib/launch-table-readiness.test.mjs` | Missing (`PGRST205`, `42P01`), permission error, HTTP 503, **existing table Ready** |
| Post-deploy | Production launch JSON vs SQL catalog parity |

---

## Workstream C — Phase 10B parity classification

| Difference | Classification | Notes |
|------------|----------------|-------|
| `202612141200` video RLS + storage policies | **Security-critical** | Production behind staging/repo |
| Production `videos`/`songs` bucket `public: true` | **Security-critical** | Compounds storage policy gap |
| `platform_errors` missing on Production | **Launch-blocking** + **Operational** | Error reporting / monitoring |
| Launch `platform_errors` **Ready** vs SQL | **Launch-blocking** + **Unresolved** | False positive |
| Migration history 113 vs 14 rows | **Operational** | Blocks naive `db push` |
| `202612152030` history only | **Historical/low risk** | Live support-ticket RLS **MATCH** |
| `20261210022218` Production-only history | **Historical/low risk** | Columns appear on both |
| `202610272000` history absent, trigger present | **Historical/low risk** | [8W.70](./phase-8w70-production-privilege-parity-scoring.md) |
| Legacy Production tables (`artists`, `streams`, …) | **Historical/low risk** | Not app primary schema |
| Legacy buckets `music`, `audio`, `artists` | **Historical/low risk** | No app `storage.from` references |
| Staging-only catalog tables (`apple_*`, …) | **Intentional** | Staging experiments |
| Staging-only buckets (`podcast-*`, `mixtapes`, …) | **Intentional** | Feature surface |
| Full RLS/policy fingerprint mismatch | **Unresolved** | Byte parity **NOT_VERIFIED** |
| Commerce column-count drift | **Unresolved** | Row-level impact **NOT_VERIFIED** |
| Code SHA Production vs 10A Preview | **MATCH** @ `f2244cd` | **Intentional** separate DBs |
| Stripe `paymentMode` staging vs Production | **Intentional** | 10A / parity audit |
| Marketplace beta locks HTTP | **MATCH** | `publicBetaPaidPurchaseLocked` |
| GitHub Preview `6f1d437` vs `f2244cd` | **Operational** | Use 10A URL for staging code parity |
| `202612152030` file on WIP clone only | **Operational** | Not in `f2244cd` tree |

**Explicitly out of scope:** Blanket schema synchronization or `db push` without per-migration authorization.

---

## Workstream D — Password recovery (Phase 9H follow-up)

Incorporates [phase-9h-production-password-reset-activation-readiness.md](./phase-9h-production-password-reset-activation-readiness.md).

### D.1 Readiness matrix (unchanged NOT_VERIFIED for Production E2E)

| Item | Verdict |
|------|---------|
| Client reset flow (`resetPasswordForEmail`, hash `type=recovery`, `updateUser`) | **PASS** (static) |
| Activation / resume-activation gates | **PASS** (static + harness) |
| Production reset/confirm **E2E** | **NOT_VERIFIED** |
| Supabase dashboard auth settings | **NOT_VERIFIED** |
| `GET /api/auth/repair-metadata` | **PASS** (410) |
| Production `siteUrl` via launch status | **PASS** |

### D.2 Supabase dashboard settings for owner **read-only** review

| Setting | Why it matters |
|---------|----------------|
| **Site URL** | Must match production domain used in redirects |
| **Redirect URLs** allowlist | Must include `https://www.digitalmusicdatabase.com`, `https://digitalmusicdatabase.com`, and path variants used after recovery (`/*`) — client uses `resolvePasswordRecoveryRedirectUrl()` → `NEXT_PUBLIC_SITE_URL` (**PASS** HTTP: `https://digitalmusicdatabase.com`) |
| **Email templates** — reset password | Branding, link placeholder, expiry copy |
| **Email templates** — confirm signup | Signup omits explicit `emailRedirectTo` in client — defaults depend on Site URL |
| **SMTP / Auth provider** | Deliverability **NOT_VERIFIED** |
| **Rate limits** (Auth) | Forgot-password abuse surface **NOT_VERIFIED** in app layer |

### D.3 Disposable **staging** email test (proposed, not executed)

1. Create or use a **throwaway email** on staging project `jzlegcbotqfzevtczwhx` only.  
2. Trigger forgot-password from staging Preview URL @ `f2244cd`.  
3. Confirm mail received, link host matches allowlist, complete reset on staging.  
4. **Do not** run against Production owner mailbox without consent.

### D.4 Local test repairs / additions (this phase)

| Test | Action | Result |
|------|--------|--------|
| `lib/signup-account-activation.test.mjs` | 9H reported stale `isCreatorSelfSignupEnabled` assert | **No change required** — current tree asserts `isSelfServeCreatorSignupType`; **PASS** |
| `lib/auth-password-recovery-flow.test.mjs` | **Added** — redirect URL trim, recovery hash detection, fragment cleanup | **PASS** (no credentials) |

---

## Proposed remediation sequence

| Order | Action | Class | Authorization |
|-------|--------|-------|----------------|
| 1 | Deploy `launch-table-readiness` + route wire-up | Launch-blocking fix | Owner deploy |
| 2 | Reconcile launch JSON vs SQL catalog on Production | Verification | Read-only |
| 3 | Apply `202606070003_create_platform_errors.sql` **or** product decision to drop from launch list | Launch-blocking | **Production DB** |
| 4 | Apply `202612141200_video_catalog_rls_and_storage_guard.sql` with policy backup | Security-critical | **Production DB** |
| 5 | Post-apply §A.8 verification + optional anon Storage probe (10D) | Security-critical | Owner |
| 6 | Plan bucket `public` flag alignment for `songs`/`videos` | Security-critical | **Separate** storage auth |
| 7 | Migration history repair | Operational | **Production DB** |
| 8 | Staging disposable reset-mail test (9H) | NOT_VERIFIED clearance | Staging only |

---

## Tests and verification criteria (Phase 10C executed)

| Command | Exit | Scope |
|---------|------|-------|
| `node lib/launch-table-readiness.test.mjs` | **0** | Missing + existing table probes |
| `node lib/auth-password-recovery-flow.test.mjs` | **0** | Recovery helpers (no Auth API) |
| `node lib/signup-account-activation.test.mjs` | **0** | Activation static wiring |

**NOT_VERIFIED this phase:** Production Storage HTTP matrix, `db push`, E2E password mail, full RLS byte diff.

---

## Files changed (documentation + local harness only)

| Path |
|------|
| `docs/audits/phase-10c-production-database-remediation-plan.md` |
| `docs/audits/staging-production-parity-audit.md` |
| `docs/audits/public-beta-readiness-master-audit.md` |
| `lib/launch-table-readiness.ts`, `lib/launch-table-readiness.test.mjs` |
| `lib/auth-password-recovery-flow.test.mjs` |
| `app/api/launch/status/route.ts` |

---

## Explicit NOT_VERIFIED items

- Production PostgREST behavior explaining launch **Ready** without SQL table  
- Anon HTTP access to Production `videos` objects post-policy (pre- or post-migration)  
- Commerce column drift runtime impact  
- Full `pg_policies` parity beyond `202612141200` spot checks  
- Password reset / confirm-email Production E2E  
- Supabase dashboard redirect/template/SMTP read  
- Per-variable Vercel env audit on staging  

---

## Related documents

- [phase-10b-deep-database-parity.md](./phase-10b-deep-database-parity.md)  
- [staging-production-parity-audit.md](./staging-production-parity-audit.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)  
- [phase-9h-production-password-reset-activation-readiness.md](./phase-9h-production-password-reset-activation-readiness.md)