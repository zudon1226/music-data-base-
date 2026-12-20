# Phase 10S.18 — Production video private-storage transition preparation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Continues:** [10S.17](./phase-10s17-production-private-media-acceptance-consolidation.md)  
**Songs reference sequence:** [10S.15](./phase-10s15-production-songs-private-bucket-transition.md) · [10S.16](./phase-10s16-production-private-songs-acceptance.md)  
**Executed:** 2026-12-17 · **Preparation only** — **no Production writes**, bucket flip, fixtures, CDN purge, deploy, or commit.

**Mandatory stop:** All items in §6 are **proposed** pending **explicit owner authorization**.

---

## Workstream A — Video transition preparation

### A1. Production identity & bucket (reconfirmed)

| Check | Result |
|-------|--------|
| HTTP `serverProjectRef` | **`aehuszoadgqtbkxsliyy`**, `mode=production` |
| `storage.buckets.videos.public` | **`true`** |
| `storage.buckets.songs.public` | **`false`** (unchanged; out of scope) |

### A2. RLS, Storage guards, migration history, code

#### `public.videos` RLS (Production)

| policyname |
|------------|
| `videos_anon_read_clear_catalog` |
| `videos_authenticated_read_catalog_and_own` |
| `owners_insert` / `owners_update` / `owners_delete` |
| `platform_admin_full_access` |

#### `storage.objects` (video-related)

| policyname | permissive |
|------------|------------|
| **`videos_bucket_select_guard`** | RESTRICTIVE |
| **`app_authenticated_videos_bucket_read_v2`** | PERMISSIVE |
| Legacy permissive (`Allow public video reads`, owner folder reads, upload policies) | Present (coexist with guard; same pattern as songs — [10S.11](./phase-10s11-production-songs-private-storage-readiness.md)) |

#### `app_public_bucket_read_v2`

Excludes **`videos`** and **`songs`** — only `covers`, `albums`, `producer-beats`, `ringtone-previews`.

#### Migration history

| version | Listed on Production? | Notes |
|---------|----------------------|--------|
| **`202612141200`** (`video_catalog_rls_and_storage_guard`) | **No** | Policies **live** per [10P](./phase-10p-production-video-policy-migration-result.md) (`db query -f`) |
| **`202612171030`** (songs guard) | **Yes** | [10S.13](./phase-10s13-production-migration-history-reconciliation.md) |

Optional after video work: `npx supabase migration repair 202612141200 --status applied --remote=aehuszoadgqtbkxsliyy --yes` (history only; **not** proposed in 10S.18).

#### Catalog / object inventory

| Metric | Count |
|--------|------:|
| `public.videos` rows | **0** |
| `storage.objects` in `videos` | **0** |

**Blocker for B5 on Production today:** no `clearId` or object path for byte probes.

#### Deployed playback code

| Route | Behavior |
|-------|----------|
| `POST /api/videos/{id}/playback` | `evaluateVideoSignedPlaybackAccess` → `createSignedUrl` ([`app/api/videos/[id]/playback/route.ts`](../../app/api/videos/[id]/playback/route.ts)) |
| Signed playback enabled | `isVideoSignedPlaybackServerEnabled()` on Production ref |
| Public URL synthesis | **Off** on locked ref (`video-private-bucket-policy.test.mjs` **PASS**) |
| Live **B6** (no row) | **404** `NOT_FOUND`, no `signedUrl` ([10S.10](./phase-10s10-production-video-acceptance-preparation.md)) |

**Service-role / delivery:** Playback bytes are delivered via **short-lived signed URL** from service client, not anonymous Storage. There is no parallel public `GET /api/video` stream; **B5 signed `ftyp` probe = application delivery proof**.

---

### A3. Disposable Production video fixture plan (**not executed**)

**Purpose:** One **`moderation_state = 'clear'`** catalog row + one object in **`videos`** bucket for B5/B1 after optional `videos.public = false`.

| Field | Proposed value |
|-------|----------------|
| **Title pattern** | `MDB Production Video Acceptance Test` (grep-friendly; matches staging convention) |
| **Owner** | Platform owner account with `canAccessApp` / video creator gates |
| **Media** | Minimal **MP4** (H.264 + `ftyp`); **&lt; few MB** |
| **Moderation** | **`clear`** only for acceptance window |
| **Visibility** | Clear catalog visible to anon metadata via RLS; bytes via signed playback only after flip |

#### Proposed write operations (authorization-gated)

| Step | Operation | Target | Mutates |
|------|-----------|--------|---------|
| **F1** | Owner **video upload** (normal product path) | `POST` [`/api/video-upload`](../../app/api/video-upload/route.ts) + resumable Storage upload | **`storage.objects`** (`videos` bucket, `{owner_uid}/…`) |
| **F2** | Finalize / publish catalog row | `public.videos` **INSERT/UPDATE** | `id`, `storage_path`, `moderation_state='clear'`, `user_id`, title per pattern |
| **F3** | Record **only** `id` prefix + title in audit (never `storage_path`, `signedUrl`, or JWTs) | Audit doc for next phase | — |

**Do not** copy staging rows into Production.

#### Cleanup plan (after B5 / bucket sign-off)

| Step | Operation |
|------|-----------|
| **C1** | Owner or service: **delete** Storage object under owner prefix for fixture |
| **C2** | **DELETE** `public.videos` row where title matches acceptance pattern (or by recorded `id`) |
| **C3** | Re-run **B6** on deleted id → **404** |
| **C4** | Optional CDN purge for object URL if stale **HIT** observed ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)) |

**Risk:** Brief **clear** catalog visibility; owner-only publish; beta content policy.

---

### A4. B5 acceptance matrix (prepare — run after fixture + optional flip)

Host: **`https://www.digitalmusicdatabase.com`** · Supabase: **`aehuszoadgqtbkxsliyy`**

| ID | When | Method | Probe | Expected |
|----|------|--------|-------|----------|
| **B6** | Pre/post | `POST` | `/api/videos/00000000-0000-0000-0000-000000000001/playback` | **404** `NOT_FOUND` |
| **B7** | Post-fixture | `POST` | foreign pending id (if row exists) | **404** |
| **B5a** | Post-fixture | `POST` | `/api/videos/{clearId}/playback` `{}` | **200** `ok: true`; **do not log** `signedUrl` |
| **B5b** | Post-fixture | `HEAD` | signed URL (memory only) | **200** `video/*` |
| **B5c** | Post-fixture | `GET` | signed URL `Range: bytes=0-15` | **`ftyp`** at bytes 4–7 |
| **B1a** | After `videos.public=false` | `HEAD` | `/object/public/videos/{path}?mdb10s18={ts}` | **400+** |
| **B1b** | After flip | `HEAD/GET` | `/object/videos/{path}?mdb10s18={ts}` anon | **400+** / non-video JSON |
| **B8** | Optional | Owner | Upload + play in UI | Same as B5 chain |

**Verifier commands (no secrets in logs):**

```bash
export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
export PRODUCTION_CLEAR_VIDEO_ID='<uuid-from-F2-id-prefix-recorded-in-audit>'
export NEXT_PUBLIC_SUPABASE_URL='https://aehuszoadgqtbkxsliyy.supabase.co'
# anon key via MDB_PRODUCTION_* or secure operator env — not printed
export EXPECT_VIDEOS_BUCKET_PRIVATE=true   # after flip (extend env mirror of songs runner)

npm run verify:production-video-readonly
```

Fork patterns: [`scripts/verify-staging-video-playback-http.mjs`](../../scripts/verify-staging-video-playback-http.mjs), [`scripts/verify-staging-video-rls-storage.mjs`](../../scripts/verify-staging-video-rls-storage.mjs) — ref **Production**, cache-bust query param.

---

### A5. CDN cache-busting & `cf-cache-status`

Per [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md) (songs; same CDN behavior):

| Rule | Detail |
|------|--------|
| Probes | `?mdb10s18={timestamp}` on **GET/HEAD**; `cache: no-store` / `Cache-Control: no-store` |
| Record | **`cf-cache-status`**: **HIT** vs **DYNAMIC** / **BYPASS** / **MISS** |
| Sign-off | Do **not** claim anon deny if **GET** **HIT** returns video bytes; **HEAD** + cache-bust often reflects **origin** |
| Purge | **Separate approval** ([8J](../research/phase-8j-cdn-purge-and-security-closure.md)); **not** in 10S.18 |

---

### A6. Service-role / signed playback

| Path | 10S.18 assessment |
|------|-------------------|
| `createSignedUrl` in playback route | Uses **server** Supabase client (service role on Vercel) — **no DB write** |
| Proof without fixture | **B6 only** |
| Proof with fixture | **B5a–c** = delivery acceptance (same role as songs **`/api/audio`** for catalog bytes) |
| HTTP service-role raw `GET /object/videos/…` | **Optional** operator probe; not required if **B5c** passes (per [10S.17](./phase-10s17-production-private-media-acceptance-consolidation.md) songs precedent) |

---

### A7. Bucket privacy SQL (**videos only**)

**Pre snapshot (read-only):**

```sql
SELECT id, public FROM storage.buckets WHERE id IN ('videos', 'songs');
```

**Approved change (not executed):**

```sql
UPDATE storage.buckets SET public = false WHERE id = 'videos';
```

**CLI:**

```bash
npx supabase db query --remote=aehuszoadgqtbkxsliyy --yes \
  "UPDATE storage.buckets SET public = false WHERE id = 'videos';"
```

**Verify:**

```sql
SELECT id, public FROM storage.buckets WHERE id = 'videos';
-- expect one row: videos | false
```

**Order:** **F1–F2 fixture → B5 on `public=true` (optional) → flip → B1 + B5 + CDN matrix** (mirror 10S.15 songs).

---

### A8. Rollback

```sql
UPDATE storage.buckets SET public = true WHERE id = 'videos';
```

| Consequence |
|-------------|
| Anon `/object/public/videos/…` may **200** again for existing objects while legacy permissive policies remain |
| **`videos_bucket_select_guard`** **stays** — direct `/object/videos/` may still deny at PG layer; **public bucket** restores public-route behavior |
| Signed playback **unchanged** — app still avoids permanent public URLs on Production ref |
| CDN may cache allow or deny inconsistently until TTL/purge |
| Fixture cleanup (**§A3**) independent of rollback |

---

### A9. Local / static tests (10S.18 run)

| Command | Result |
|---------|--------|
| `npm run verify:private-media-delivery` | **PASS** (all modules) |
| `node lib/video-private-bucket-policy.test.mjs` | **PASS** |
| `node lib/verify-production-video-readonly.test.mjs` | **PASS** |
| `VERIFY_BASE_URL=… npm run verify:production-video-readonly` | Requires env; **B6**-capable when `VERIFY_BASE_URL` set |

---

### A10. Workstream A verdict

| Item | Status |
|------|--------|
| Preparation | **COMPLETE** |
| Production execution | **BLOCKED** — await explicit authorization for **§A3 writes** and **§A7 SQL** |
| Safe transition considered? | **Yes, after fixture + B5 + flip matrix** — **not** safe **without** fixture |

---

## Workstream B — Phase 9D handset acceptance (preparation)

**Master P0:** Physical Android/iPhone ringtone save/play ([public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)).  
**Server streams:** Phase **9C** **PASS** (entitled download bytes on Production).  
**Android public release:** **On hold** until 9D completes.

Checklist doc: [phase-9d-physical-device-ringtone-acceptance.md](./phase-9d-physical-device-ringtone-acceptance.md) (**prepared in 10S.18** — execution **NOT_VERIFIED**).

| B item | Preparation status |
|--------|-------------------|
| Device matrix template | **Ready** in 9D doc |
| Production URL / entitled ringtone | Use **existing** owner-acquired free ringtone from 9C path — **no new purchase** |
| Evidence capture | Device model, OS, pass/fail, screenshot policy — **no tokens in audits** |
| Execution | **BLOCKED** until owner runs matrix on hardware |

---

## §6. Summary — wait for authorization

| Category | Proposed action | Executed in 10S.18? |
|----------|-----------------|---------------------|
| Fixture upload + catalog row | **F1–F2** | **No** |
| Fixture cleanup | **C1–C2** | **No** |
| `videos.public = false` | **§A7** | **No** |
| CDN purge | — | **No** |
| Migrations / repair | — | **No** |
| 9D handset tests | Checklist only | **No** |

**Next authorized phase (suggested):** **10S.19** — execute **F1–F2** → **B5** → **`videos.public = false`** → B1/CDN → cleanup **C1–C2**; parallel **9D** execution on handsets.

---

## Overall verdict (10S.18)

| Workstream | Verdict |
|------------|---------|
| **A — Video preparation** | **PASS** (ready to authorize) |
| **B — 9D preparation** | **PASS** (checklist only) |
| **Production mutations** | **BLOCKED** (by design) |
| **Program** | **PARTIAL PASS** |

---

*End of Phase 10S.18.*