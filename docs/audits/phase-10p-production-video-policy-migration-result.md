# Phase 10P — Production video policy migration execution result

**Executed (UTC):** 2026-12-16 (pre-apply through post-verify **~18:07Z**)  
**Migration:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql`  
**SHA256:** `38bb2e79aed34e2ea31a942cc7ed7e20e6c63c9261009d76b372c06885a01f40` (reconfirmed post-apply on workspace file)  
**Target:** Production Supabase **`aehuszoadgqtbkxsliyy`** only  
**Plan / preflight:** [phase-10o-production-video-security-final-preflight.md](./phase-10o-production-video-security-final-preflight.md)

**Authorization:** Owner confirmed via in-chat prompt (**Yes — apply now on Production**) after Phase 10O **READY FOR OWNER AUTHORIZATION** and completed §4.1 backup.

**Not applied / not changed:** Other migrations, `storage.buckets.public` flags, env vars, app deploy, optional admin policies, manual `schema_migrations` INSERT/repair, Phase 10H bucket privacy.

**Android public release:** remains **on hold**.

---

## Verdict: **PASS** (scoped policy migration + §4.2 verification)

Policy posture on Production now matches the **intended** staging-style video catalog + storage guard bundle. **`storage.buckets`** for `videos`/`songs` remain **`public: true`** (10H §C still pending). Row-level PostgREST/playback matrix (**§4.3**) largely **NOT_VERIFIED** (empty `videos` catalog + no Production anon key in operator shell).

---

## 1. Pre-apply prerequisites (matches Phase 10O)

| Step | Result | Verdict |
|------|--------|---------|
| Migration SHA256 | `38bb2e79aed34e2ea31a942cc7ed7e20e6c63c9261009d76b372c06885a01f40` | **PASS** |
| Production identity (HTTP) | `serverProjectRef`: **`aehuszoadgqtbkxsliyy`**, tier **production** | **PASS** |
| Embedded preflight mirror (§2.2) | All checks **PASS** — same as [10O §2.2](./phase-10o-production-video-security-final-preflight.md) | **PASS** |
| §4.1 policy backup | Saved **[phase-10p-pre-apply-policy-backup-production.txt](./phase-10p-pre-apply-policy-backup-production.txt)** — inspectable in repo | **PASS** |

**Backup critical fields (pre-apply):**

| Artifact | Pre-apply value |
|----------|-----------------|
| `public_catalog_read.qual` | **`true`** |
| `app_public_bucket_read_v2` | Included **`videos`** in bucket array |
| `videos_bucket_select_guard` | **Absent** |
| `public.videos` rows | **0** |

---

## 2. Apply

| Field | Value |
|-------|--------|
| Method | `npx supabase db query --remote=aehuszoadgqtbkxsliyy --yes -f …/202612141200_video_catalog_rls_and_storage_guard.sql` |
| Working directory | `music-data-base--phase8w79-fe26aa8-isolated` (linked CLI) |
| Migration file path | `music-data-base-/supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` |
| Owner confirmation | `--yes` after explicit chat authorization |
| Exit code | **0** |
| CLI target line | `Target: project aehuszoadgqtbkxsliyy` |

---

## 3. Post-apply §4.2 (read-only SQL)

**Timestamp:** 2026-12-16T18:07:08Z (first post-apply query batch)

### 3.1 `public.videos` policies

| policyname | cmd | roles | Expected | Verdict |
|------------|-----|-------|----------|---------|
| `public_catalog_read` | — | — | **Absent** | **PASS** (0 rows) |
| `videos_anon_read_clear_catalog` | SELECT | `{anon}` | Present | **PASS** |
| `videos_authenticated_read_catalog_and_own` | SELECT | `{authenticated}` | Present | **PASS** |
| `owners_delete`, `owners_insert`, `owners_update` | — | `{authenticated}` | Unchanged | **PASS** |
| `platform_admin_full_access` | ALL | `{authenticated}` | Unchanged | **PASS** |

**Clearance quals (post-apply):**

| Policy | `qual` |
|--------|--------|
| `videos_anon_read_clear_catalog` | `(moderation_state = 'clear'::text)` |
| `videos_authenticated_read_catalog_and_own` | `((moderation_state = 'clear'::text) OR (user_id = auth.uid()) OR is_platform_admin())` |

### 3.2 `storage.objects` video bundle (four policies)

| policyname | permissive | `mentions_videos` (§4.2 probe) | Verdict |
|------------|------------|----------------------------------|---------|
| `videos_bucket_select_guard` | RESTRICTIVE | true | **PASS** (created) |
| `app_authenticated_videos_bucket_read_v2` | PERMISSIVE | true | **PASS** (created) |
| `app_public_bucket_read_v2` | PERMISSIVE | **false** | **PASS** (`videos` **removed** from list) |
| `app_bucket_select_boundary_v2` | RESTRICTIVE | true | **PASS** (rewritten) |

**`app_public_bucket_read_v2.qual` (post-apply):**  
`(bucket_id = ANY (ARRAY['songs'::text, 'covers'::text, 'albums'::text, 'producer-beats'::text, 'ringtone-previews'::text]))` — **`songs`** retained; **`videos`** absent.

**Audio / songs (unchanged catalog policies on `public.songs`):**

- `Music Data Base anon read streaming songs`
- `Music Data Base authenticated read catalog and own songs`

### 3.3 Buckets (must remain unchanged)

| Bucket | `public` (post-apply) | Verdict |
|--------|------------------------|---------|
| `videos` | **true** | **PASS** (not modified) |
| `songs` | **true** | **PASS** (not modified) |

---

## 4. §4.3 access test matrix (actual vs expected)

| ID | Case | Expected | Actual | Verdict |
|----|------|----------|--------|---------|
| V1 | anon PostgREST `videos` SELECT | Only **clear** rows | Policy enforces clear-only; **0 rows** in table — no row probe | **NOT_VERIFIED** (policy **PASS**) |
| V2 | anon pending row | **0 rows** | No pending rows exist | **NOT_VERIFIED** |
| V3–V4 | auth owner/other pending | owner yes / other no | Not exercised (no rows) | **NOT_VERIFIED** |
| V5 | anon Storage `videos/` foreign path | **Denied** (RLS) | Restrictive guard + narrowed public list — policy **PASS** | **PASS** (policy); HTTP **NOT_VERIFIED** |
| V6–V9 | playback / upload flows | Per 10O | No Production session smoke in 10P window | **NOT_VERIFIED** |
| V10 | anon HTTP public Storage URL | **NOT_VERIFIED** until probe; bucket still **public** | Not probed (no object paths published) | **NOT_VERIFIED** |

---

## 5. Launch and identity (Production HTTP)

**Identity** @ 2026-12-16T18:07:12Z — HTTP **200**

```json
{"ok":true,"serverProjectRef":"aehuszoadgqtbkxsliyy","mode":"production","deploymentTier":"production"}
```

**Launch status** @ 2026-12-16T18:07:12.334Z — HTTP **200**

| Field | Value | Verdict |
|-------|--------|---------|
| `ok` | **`true`** | **PASS** |
| Tables ready | **60 / 60** | **PASS** |
| `failing` | **[]** | **PASS** |
| `videos.ok` | **`true`** / **Ready** | **PASS** |

**App deploy SHA:** unchanged (**`32c1a6e`** per 10O/10M; no code deploy in 10P).

---

## 6. Migration history

| Check | Result | Verdict |
|-------|--------|---------|
| `schema_migrations.version = '202612141200'` | **`false`** | **EXPECTED** — same pattern as [10M](./phase-10m-platform-errors-production-execution-result.md): `db query -f` does not record history; **no manual repair** per instructions |

DDL success is evidenced by live policies + launch probe, not history row alone.

---

## 7. Discrepancies and follow-ups

| Item | Status |
|------|--------|
| Policy bundle vs staging | **MATCH** (video SELECT + storage guard names/quals align with migration intent) |
| `schema_migrations` row for `202612141200` | **Absent** — optional later `migration repair` (separate owner ops) |
| Bucket `public` flags Production vs staging | **Still DIFFERENT** (`true` vs `false`) — **10H §C not run** |
| §4.3 playback / PostgREST row tests | **NOT_VERIFIED** — recommend owner smoke when first clear catalog video ships |
| Public URL HTTP leakage (V10) | **NOT_VERIFIED** until bucket privacy + CDN probes |

---

## 8. Rollback pointer

Emergency rollback: re-`CREATE` policies from **[phase-10p-pre-apply-policy-backup-production.txt](./phase-10p-pre-apply-policy-backup-production.txt)** (weakens security — emergency only). Failed transaction would have auto-**ROLLBACK**; apply completed with exit **0**.

---

## Safety attestation

Single reviewed SQL file on authorized Production project only. No bucket flag changes, no other migrations, no env/deploy, no fabricated history. WIP clone not bundled into this operation.

**Next (out of 10P scope):** Authorized **10H §C** bucket privacy; optional migration history repair; owner §4.3 smoke when catalog has rows.