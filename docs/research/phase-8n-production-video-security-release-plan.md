# Phase 8N — Production video security release plan (preparation only)

**Date:** 2026-12-14  
**Status:** Preparation · **no Production access or changes performed**  
**Prior evidence:** Phases 8G–8M on staging `jzlegcbotqfzevtczwhx`

---

## 1. Overall readiness: **BLOCKED**

| Track | Readiness |
|-------|-----------|
| Staging security (RLS, origin deny, CDN purge, gate) | **Verified** (8G–8L, 8M) |
| Application code for Production parity | **Not ready** (signed playback + URL policy gated to staging ref only) |
| Production DB migration | **Not ready** (migration file exists; **Production policy snapshot unknown**; not applied) |
| CDN / Support | **Blocked** (8I draft not submitted; Production purge plan TBD) |
| Acceptance fixtures / creds | **Incomplete** (hold-video, admin, owner browser) |
| Production deploy authorization | **Not granted** |

---

## 2. Staging evidence summary (tested baseline)

### Migration (applied on staging only)

| Item | Value |
|------|--------|
| File | `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` |
| `schema_migrations` id (staging) | `202612141200` (per Phase 8G reports) |
| Staging post-apply notes | Phase 8G reports reference additional staging-only SQL hotfixes after first apply; **treat repo file as canonical intent**; reconcile with `tmp/phase8g-staging-apply/` snapshots before Production |

### Application (repo working tree — not committed in this workstream)

Key implementations (staging-active):

- `lib/video-private-bucket-policy.ts` — staging ref `jzlegcbotqfzevtczwhx` only
- `lib/supabase-storage-upload.ts` — `buildPersistedVideoUrlForUpload`
- `lib/canonical-video.ts` — no public synthesis from `storage_path` on staging
- `app/api/videos/[id]/playback/route.ts` — signed URLs when `isPreviewStagingVideoSignedPlaybackServerEnabled()`
- `app/page.tsx` — `fetchStagingCatalogVideoSignedPlaybackUrl` when `isPreviewStagingBrowserAuth()`
- `lib/staging-video-storage-security-gate.mjs` + `scripts/verify-staging-video-storage-security-gate.mjs`

### Staging verification (automated)

| Script | Purpose |
|--------|---------|
| `npm run verify:staging-video-security-gate` | Inventory + per-object `purgeCache` + anon deny + subprocess suite |
| `scripts/verify-staging-video-rls-storage.mjs` | Metadata + storage RLS + optional owner creds |
| `scripts/verify-staging-video-playback-http.mjs` | Public URL fail + signed playback API |
| `scripts/verify-staging-storage-cdn-cache-probe.mjs` | Catalog probe CDN vs origin |
| `lib/video-private-bucket-policy.test.mjs` | Upload/playback policy unit tests |

### Staging CDN

- 6 objects inventoried; per-object `purgeCache`; anon bare + bust denied (8K/8L).
- Origin deny confirmed; stale HIT documented pre-purge (8H).

### Production Supabase project (locked in code only)

- Ref: `aehuszoadgqtbkxsliyy` (`lib/supabase-config-constants.ts`)
- URL: `https://www.digitalmusicdatabase.com` (production-first workflow)

**No Production inspection was performed in Phase 8N.**

---

## 3. Production application rollout plan (do not deploy yet)

### Current Production behavior (from code inspection)

| Concern | Production today | Required for release |
|---------|------------------|----------------------|
| `video_url` on new uploads | `buildPersistedVideoUrlForUpload` → **public** URL when project ref ≠ staging | Empty or non-public persistence once signing is live |
| Canonical playback | `maySynthesizePublicPlaybackUrlFromStoragePath()` **true** on Production | Prefer signed route; legacy `video_url` only as transitional fallback |
| `POST /api/videos/:id/playback` | **404** (`isPreviewStagingVideoSignedPlaybackServerEnabled`) | Enable for Production deployment selection |
| Client player | Signed fetch only if `isPreviewStagingBrowserAuth()` | Enable for Production browser identity (`production`) |
| `repair-urls` | May rewrite to public URLs | Disable or no-op when private bucket (same as staging) |

### Code changes still required (precise)

1. **`lib/video-playback-staging-server.ts`** (or rename) — add Production-safe `isVideoSignedPlaybackServerEnabled()` keyed off `resolveServerSupabaseProjectSelection()` for **Production ref**, not only preview-staging.
2. **`app/api/videos/[id]/playback/route.ts`** — gate on Production enablement flag; keep `evaluateVideoSignedPlaybackAccess` + service-role signing unchanged.
3. **`lib/video-private-bucket-policy.ts`** — extend private-bucket / empty-`video_url` rules to **Production ref** in the same release window as DB migration (feature-flag or coordinated deploy).
4. **`app/page.tsx`** — call signed playback API for Production catalog videos (mirror staging `useEffect`; respect responsive-ui lock).
5. **Optional:** Production equivalent of security gate script with **hard Production ref guard** and owner-only credentials — **never** commit Production secrets; run from CI/owner machine only.
6. **No change** to songs, covers, albums, producer-beats, ringtone buckets (migration explicitly preserves `app_public_bucket_read_v2` list minus `videos`).

### Legacy `video_url` compatibility strategy

- **Do not** mass-update existing Production rows in the same release.
- **Phase 1 (app only, before migration):** Deploy signed playback + client path; legacy public `video_url` still works if bucket/policy still allow (transitional).
- **Phase 2 (migration):** After RLS + private bucket, playback **must** use signed route; legacy URLs stop working at origin (CDN may still HIT until purge).
- **Phase 3 (optional later):** Stop writing public URLs for new uploads; optional background repair **not** in initial release.

### Upload paths (audit — all must honor Production policy after change)

| Path | Creates storage object | Persists metadata |
|------|------------------------|-------------------|
| `app/api/video-upload/route.ts` | Yes | `video_url` via `buildPersistedVideoUrlForUpload` |
| `app/api/upload-video/route.ts` | Yes | Same |
| `lib/desktop-video-upload-runner.ts` / `completion` | Via API | Same |

No additional administrative upload path to `videos` bucket found beyond these and owner repair flows.

---

## 4. Production database migration readiness

### Migration file: `202612141200_video_catalog_rls_and_storage_guard.sql`

#### `public.videos` RLS

| Change | Detail |
|--------|--------|
| Drop | `public_catalog_read` (if present) |
| Add | `videos_anon_read_clear_catalog` — `anon` SELECT where `moderation_state = 'clear'` |
| Add | `videos_authenticated_read_catalog_and_own` — clear **or** own row **or** `is_platform_admin()` |
| Unchanged | `owners_insert`, `owners_update`, `owners_delete`, `platform_admin_full_access` |

#### `storage.objects` policies

| Change | Detail |
|--------|--------|
| Add **restrictive** | `videos_bucket_select_guard` — deny `videos` for anon; authenticated only owner prefix or admin |
| Add | `app_authenticated_videos_bucket_read_v2` — authenticated owner/admin on `videos` |
| Replace | `app_public_bucket_read_v2` — removes `videos` from anon/authenticated public read list |
| Replace | `app_bucket_select_boundary_v2` — `videos` only via authenticated owner/admin branch |

#### Preflight dependencies (must exist on Production before apply)

- `public.videos` + `moderation_state` (migration `202610172000` per comment)
- `public.is_platform_admin(uuid)` and `storage_policy_is_platform_admin()`
- Baseline videos SELECT policy: `public_catalog_read` **or** already `videos_anon_read_clear_catalog`
- `storage.objects` + existing app bucket policies (`app_public_bucket_read_v2`, `app_bucket_select_boundary_v2`)

### Production unknowns (must inspect before apply)

1. **Live `pg_policies` snapshot** on `public.videos` and `storage.objects` — may differ from staging (extra policies, different names).
2. **`storage.buckets.public`** for `videos` on Production — privatization may be separate ops step.
3. **Row counts** — hold vs clear videos; catalog size; impact of dropping `public_catalog_read`.
4. **Whether 8G staging hotfix SQL** was required beyond repo migration — do **not** assume Production needs identical hotfix without diffing snapshots.
5. **Replication / locks** — apply window for Production traffic.

### Pre-migration checks (owner/DBA)

- Export policy snapshot JSON (same shape as `tmp/phase8g-staging-apply/policy-snapshot-before.json`).
- Confirm `is_platform_admin` behavior for owner accounts.
- Run `lib/storage-policy-migration-preflight.test.mjs` / SQL preflight block dry-run on Production clone or read-only query.
- Confirm beta payment locks unchanged.

### Post-migration verification (Production — separate scripts with prod guards)

| Actor | Checks |
|-------|--------|
| Anonymous | Clear catalog metadata only; hold denied; storage list empty; object GET denied (bare + bust); no anon signed URL |
| Owner | Prefix read; upload + metadata; signed playback for own clear video |
| Non-owner auth | No storage download; playback denied for private/hold |
| Admin | `storage_policy_is_platform_admin` read; signed playback per policy |
| CDN | Per-object or Support-directed purge; anon no video bytes |

### Rollback considerations

| Risk | Mitigation |
|------|------------|
| Catalog disappears for anon | Rollback policy restore from snapshot; redeploy prior app SHA |
| Playback break | App rollback to public `video_url` era **only if** policies reverted |
| Irreversible data | Migration is policy-only; no row deletes in file |
| CDN stale public bytes | Rollback policies **does not** remove CDN; purge still required |

**Rollback trigger:** spike in 5xx on `/api/videos/*/playback`, widespread playback failures on Production acceptance matrix, accidental hold metadata leak.

---

## 5. Support submission package (prepared, not submitted)

**Draft body:** [phase-8i-supabase-storage-cdn-support-escalation.md](./phase-8i-supabase-storage-cdn-support-escalation.md)  
**Phase 8N addendum below** — owner attaches when filing.

### Addendum for ticket (copy to Support)

**Staging project:** `jzlegcbotqfzevtczwhx`  
**Bucket:** `videos` (private)  
**Evidence:**

- After RLS tighten, origin anon GET with cache-bust → **400**; bare URL often **200 HIT** (~1.17 MB) until `purgeCache` per object.
- **6** storage objects inventoried; **6/6** `purgeCache` success; post-purge anon denied on bare URLs (8K/8L).
- App mitigation: signed playback + stop persisting public URLs on staging.

**Questions for Production cutover:**

1. Recommended **bucket-wide** CDN invalidation procedure when `videos` bucket goes private on project `aehuszoadgqtbkxsliyy`.
2. Default **TTL** for `/storage/v1/object/videos/{path}` when objects were previously public-cached.
3. Does privatization or RLS change trigger **automatic** edge invalidation?
4. Safe operational sequence: **policies first vs purge first vs app deploy first**.

**Authorized action:** Organization member with access to both projects opens [Supabase Dashboard → Support](https://supabase.com/dashboard/support/new). **Not submitted in automation.**

---

## 6. Production acceptance matrix

| Scenario | Expected result | Prerequisites | Fixture / cred status |
|----------|-----------------|---------------|------------------------|
| Anonymous published catalog video | Metadata visible for `clear` only; playback via **signed** URL only | Deployed app + migration | Known clear catalog video id on Production |
| Anonymous direct private Storage URL | **Denied** (no video bytes) | Private bucket + RLS + post-purge | Construct URL from known `storage_path` — **do not log path** |
| Anonymous hold video | Metadata **denied**; playback **denied** | Hold rows exist | **MISSING** on staging; Production unknown |
| Owner playback | Signed playback authorized for own clear video | Owner session | Owner test account; mixtape cred file pattern |
| Non-owner private video | Storage + playback **denied** | Second authenticated user | Second test account |
| Admin playback | Authorized per admin policy | Platform admin session | **MISSING** admin creds in repo |
| New video upload | `video_url` empty / non-public; `storage_path` set | Creator upload gate + legal | Founding/upload test account |
| Signed URL expiration | Replay fails; new `POST /playback` succeeds | TTL 3600s staging constant | Clock/wait or short TTL test config |
| CDN after purge | Anon bare URL no HIT video body | `purgeCache` inventory | Production inventory script TBD |
| Subscription/purchase endpoints | Remain **locked** | Beta payment freeze env | Existing verify scripts |

**Do not** create accounts, reset passwords, or change moderation state to manufacture hold fixtures.

---

## 7. Ordered release sequence (separate steps)

### Step A — Application code readiness (no Production deploy)

- [ ] Implement Production signed playback enablement (§3).
- [ ] Unit + staging gate still green.
- [ ] Owner review PR; identify deploy SHA.

### Step B — Support + CDN planning

- [ ] Owner submits Support ticket (§5).
- [ ] Document official TTL / purge guidance response.
- [ ] Plan Production object inventory count (unknown until read access).

### Step C — Database migration approval

- [ ] Production policy snapshot + preflight.
- [ ] Owner approves maintenance window.
- [ ] Apply `202612141200` on Production **only** after B guidance and A merged.

### Step D — CDN purge

- [ ] Per-object `purgeCache` (service role) per Support guidance **or** bucket-wide if provided.
- [ ] Anon bare/bust verification on **sample** of objects (not only one probe).

### Step E — Production deploy

- [ ] Deploy app SHA to Production (Vercel/production workflow).
- [ ] `verify-staging-*` equivalents **not** run against Production without dedicated guarded scripts.

### Step F — Production acceptance

- [ ] Execute acceptance matrix (§6) on `https://www.digitalmusicdatabase.com`.
- [ ] Desktop + mobile browser (production-first rule).
- [ ] Record deploy SHA + probe results.

### Step G — Release decision

- [ ] Go / no-go: owner sign-off.
- [ ] If no-go: rollback app SHA; restore policies from snapshot if needed; document CDN state.

### Rollback triggers (stop rollout)

- Anon can download video bytes post-purge/migration.
- Hold metadata visible to anon.
- Catalog playback broken for clear videos with valid signing.
- Unplanned checkout/subscription enablement.

### Monitoring (post-deploy)

- Rate of 4xx/5xx on `/api/videos/*/playback`.
- Storage anon probe (scheduled gate from trusted runner).
- User-reported playback regressions.

---

## 8. Authorization boundaries (explicit)

| Action | Who must authorize |
|--------|-------------------|
| Production Supabase SQL apply | Platform owner / DBA |
| Production Vercel deploy | Platform owner |
| Production CDN purge | Platform owner (service role) |
| Support ticket | Org member on Supabase account |
| Enabling paid checkout | **Out of scope** — remains locked |
| This document | Engineering preparation only — **not** release approval |

---

## 9. Files reference

| Category | Paths |
|----------|--------|
| Migration | `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` |
| Playback API | `app/api/videos/[id]/playback/route.ts`, `lib/video-playback-access.ts` |
| Policy | `lib/video-private-bucket-policy.ts`, `lib/canonical-video.ts` |
| Upload | `app/api/video-upload/route.ts`, `app/api/upload-video/route.ts`, desktop upload libs |
| Staging gate | `scripts/verify-staging-video-storage-security-gate.mjs`, `lib/staging-video-storage-security-gate.mjs` |
| Research | `phase-8m` … `phase-8i`, `phase-8h`, `phase-8g` evidence under `docs/research/` |
| Staging evidence | `tmp/phase8l-*`, `tmp/phase8k-*`, `tmp/phase8g-staging-apply/` (local) |

---

## 10. Decisions required before any Production action

1. **Approve application changes** for Production signed playback + empty `video_url` persistence.
2. **Approve migration apply** after Production policy snapshot review.
3. **Submit Support ticket** and wait for CDN guidance (or accept risk of stale edge cache).
4. **Provision fixtures:** hold-video row(s), admin creds, second-user creds, Production catalog probe video id.
5. **Choose rollout order** between app deploy and migration (recommended: **app with signing first**, then migration + immediate purge — finalize in Step B Support answer).
6. **Explicit go** for deploy SHA on `digitalmusicdatabase.com`.

**Phase 8O or Production execution must not start without the above.**

---

*Phase 8N: documentation only. No Production access, migration, deploy, purge, Support submit, commit, or push.*