# Phase 10S.14 — Production songs private-bucket transition preparation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Continues:** [10S.13](./phase-10s13-production-migration-history-reconciliation.md) (**PASS**), [10S.12](./phase-10s12-production-songs-storage-guard.md)  
**Executed:** 2026-12-17 · **Preparation + read-only checks only** — no bucket flip, SQL, CDN purge, or deploy.

---

## 1. Read-only preflight

### 1.1 Identity & migration

| Check | Result |
|-------|--------|
| HTTP `serverProjectRef` | **`aehuszoadgqtbkxsliyy`**, `mode=production` |
| `songs_bucket_select_guard` | **Present** |
| `app_authenticated_songs_bucket_read_v2` | **Present** |
| `app_public_bucket_read_v2` | **Excludes `songs`** — `covers`, `albums`, `producer-beats`, `ringtone-previews` only |
| `schema_migrations` **`202612171030`** | **Present** — name **`songs_bucket_storage_select_guard`** |

### 1.2 Bucket & video policy state

| `storage.buckets.id` | `public` | Notes |
|----------------------|----------|--------|
| **songs** | **`true`** | Flip target for separate operation |
| **videos** | **`true`** | Unchanged this phase |
| **producer-beats** | **`true`** | Remains in `app_public_bucket_read_v2` (beats not in `songs` bucket RLS scope) |

| Policy | Production |
|--------|------------|
| `videos_bucket_select_guard` | **Present** |
| Legacy permissive `Allow public read songs` / `Public read songs` | **Still present** (not dropped by `202612171030`; RESTRICTIVE guard + staging proof apply) |

### 1.3 Catalog inventory (no paths / credentials)

| Metric | Count |
|--------|------:|
| `public.songs` rows | **1** |
| `moderation_state = clear` | **1** |
| With non-empty `storage_path` | **1** |
| Legacy `audio_url` matching `%object/public/%` | **1** |
| `beat_id` set | **0** |
| `public.producer_beats` rows | **0** (table empty) |
| `storage.objects` in `songs` | **2** |
| `storage.objects` in `producer-beats` | **0** |

Clear catalog fixture for acceptance: song id prefix **`497b9cfd…`** (`KNOWN_CATALOG_SONG_ID` in owner verifier).

### 1.4 `/api/audio` service-role path (code + live read-only)

| Layer | Behavior |
|-------|----------|
| Route | [`app/api/audio/route.ts`](../../app/api/audio/route.ts) → `resolveSongAudioStorageDownload` |
| Storage I/O | [`lib/song-audio-storage-download.ts`](../../lib/song-audio-storage-download.ts) — **`supabase.storage.from('songs').download`** (service role / BYPASSRLS) |
| Public URL fallback | **Disabled** when `isPrivateSongsBucketPlaybackRequired()` (**Production ref locked**) |
| Live probe (10S.14) | `GET /api/audio?songId=497b9cfd-…` → **200** `audio/mpeg`, **3,526,784** bytes, **ID3** magic **valid** |

### 1.5 Playback, marketplace, download & legacy dependencies

| Surface | Dependency on **public** `songs` bucket | Mitigation on Production ref |
|---------|------------------------------------------|-------------------------------|
| Catalog / queue playback | Client must not rely on permanent public object URLs | [`buildCatalogAudioDeliveryUrl`](../../lib/catalog-audio-delivery-url.ts), [`desktop-media-queue.ts`](../../lib/desktop-media-queue.ts) → **`/api/audio`** |
| Legacy `songs.audio_url` (**1 row**) | Browser could still open stored public URL **until bucket private** | App ignores public URL for delivery when private mode; **DB value not auto-rewritten** |
| Upload persistence | — | [`app/api/upload-audio/route.ts`](../../app/api/upload-audio/route.ts) — empty `audio_url` when private required |
| Producer beats | Linked `songs` row + optional `producer-beats` bucket | [`lib/producer-beat-audio-metadata.ts`](../../lib/producer-beat-audio-metadata.ts) → `/api/audio`; **no Production beat fixture** |
| Marketplace download | Storage bytes via same download helper | [`app/api/sales/download/route.ts`](../../app/api/sales/download/route.ts) — **GET**, auth + `authorizeSalesCatalogDownload` |
| Sales vault URLs | Reject legacy public song URLs in vault | [`lib/sales-vault-download-url.ts`](../../lib/sales-vault-download-url.ts) |
| Ringtones / podcasts / avatars | Other buckets | Unchanged; **not** blocked by `songs` flip |

**Unresolved / post-flip risks**

| Risk | Severity | Action |
|------|----------|--------|
| **CDN stale anon GET** on old object URLs | **High** | Cache-bust probes; optional purge/TTL ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)) |
| **Direct use of legacy `audio_url`** outside app (bookmark, external embed) | **Medium** | Breaks after `public=false`; acceptable if product uses `/api/audio` only |
| **M2** `SALES_STORAGE_UNAVAILABLE` on non-entitled probe | **Separate** | Not bucket I/O ([10S.11](./phase-10s11-production-songs-private-storage-readiness.md)) |
| **No producer-beat / M1 purchase** rows for regression | **Low** | **NOT_VERIFIED** until fixtures or owner inventory |

---

## 2. Acceptance runner (prepared)

### 2.1 Artifacts

| File | Role |
|------|------|
| [`lib/verify-production-songs-bucket-transition.mjs`](../../lib/verify-production-songs-bucket-transition.mjs) | Assessors + `runProductionSongsBucketTransitionVerifier` |
| [`lib/verify-production-songs-bucket-transition.test.mjs`](../../lib/verify-production-songs-bucket-transition.test.mjs) | Unit tests (**PASS**) |
| [`scripts/verify-production-songs-bucket-transition.mjs`](../../scripts/verify-production-songs-bucket-transition.mjs) | CLI entry |
| `npm run verify:production-songs-bucket-transition` | Tests + runner |

### 2.2 Probe matrix (redacted logs)

| Row id | Method | Probe | Post-flip expectation |
|--------|--------|-------|------------------------|
| `anon-public-songs-head` | HEAD | anon `/object/public/songs/…` + cache-bust | **Deny** (400+) |
| `anon-object-songs-head-cache-bust` | HEAD | anon `/object/songs/…?mdb10s14=` | **Deny** at origin |
| `anon-object-songs-get-cache-bust` | GET | same + reports `cf-cache-status` | **Deny** at origin; **HIT** may still cache bytes |
| `service-role-songs-object` | GET | service key | **200** binary |
| `authenticated-owner-object` | GET | optional `VERIFY_OWNER_ACCESS_TOKEN` | **200** if owner folder |
| `production-api-audio-clear-song` | GET | `/api/audio?songId=…` | **200** audio + magic |
| `marketplace-sales-download-get` | GET | `/api/sales/download?…` + owner token | **200** if entitled |
| `producer-beat-regression` | — | — | **NOT_VERIFIED** (no beat catalog) |
| `videos-policy-regression` | — | — | **NOT_VERIFIED** (no clear video row) |

**Env**

- Required: `NEXT_PUBLIC_SUPABASE_URL` (production), anon + service role keys.  
- `EXPECT_SONGS_BUCKET_PRIVATE=true` after flip (else anon rows report `NOT_VERIFIED` while bucket public).  
- `PRODUCTION_RESOLVE_PATH_VIA_REST=true` — path resolved in-memory only, **never logged**.  
- Optional: `VERIFY_OWNER_ACCESS_TOKEN` for owner Storage + sales GET.

**CDN:** Each Storage probe records **`cf-cache-status`** and distinguishes **HIT** vs **DYNAMIC** / **MISS**.

---

## 3. Rollback preparation (do not execute)

### 3.1 Bucket privacy reversal

```sql
-- Owner authorization + backup only
UPDATE storage.buckets SET public = true WHERE id = 'songs';
```

| Consequence | Detail |
|-------------|--------|
| Anon `/object/public/songs/…` | May **200** again for objects while legacy permissive policies exist |
| RLS guard from `202612171030` | **Remains** — anon direct `/object/songs/` may still deny at PG layer depending on route; **public bucket** often restores anonymous public-route behavior |
| `/api/audio` | **Unaffected** — still uses service-role download |
| CDN | Stale **deny** or **allow** responses possible until TTL/purge |
| App code | Still treats Production as **private playback required** — no public URL synthesis in locked refs |

### 3.2 Full policy rollback

Only if migration itself must be undone: per [10S.12](./phase-10s12-production-songs-storage-guard.md) §2.4 — restore four policies to pre–`202612171030` shape; **separate** from bucket flag.

---

## 4. Boundaries (10S.14)

| Action | Done? |
|--------|-------|
| `songs.public` / `videos.public` change | **No** |
| SQL / RLS change | **No** |
| CDN purge | **No** |
| Commit / push / deploy | **No** |
| WIP preserved | **Yes** |

---

## 5. Readiness recommendation

| Question | Answer |
|----------|--------|
| **READY for separate `songs.public = false` operation?** | **READY** (owner-gated) |
| Preconditions met? | **Yes** — guard policies + migration history **202612171030**; `/api/audio` **verified**; acceptance runner **prepared** |
| Must run immediately after flip? | **`npm run verify:production-songs-bucket-transition`** with `EXPECT_SONGS_BUCKET_PRIVATE=true` + cache-bust matrix; optional CDN purge plan |
| Still **NOT READY** to claim full matrix green **before** flip? | **Yes** — anon Storage probes correctly **NOT_VERIFIED** while `songs.public = true` ([10S.12](./phase-10s12-production-songs-storage-guard.md)) |

### Recommended next phase

**10S.15 (owner authorization):**  
1. Pre snapshot: `SELECT id, public FROM storage.buckets WHERE id = 'songs'`.  
2. `UPDATE storage.buckets SET public = false WHERE id = 'songs'`.  
3. Run transition verifier with production env + `EXPECT_SONGS_BUCKET_PRIVATE=true`.  
4. Document CDN probe results; purge or wait ≤3600s if plain GET **HIT** persists.  
5. Optional: backfill/clear legacy `audio_url` on catalog row ( **separate** data change if desired).

---

*End of Phase 10S.14.*