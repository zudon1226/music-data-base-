# Phase 10S.9 — CDN cache investigation & Production private-media readiness

**Executed:** 2026-12-17  
**Staging:** `jzlegcbotqfzevtczwhx` · **Production:** `aehuszoadgqtbkxsliyy` (read-only)  
**Repository:** `fix/phase-10r-private-media-delivery` @ `0f788aa` (WIP preserved; uncommitted changes present)  

**Boundaries:** No SQL, migration repair, cache purge, bucket flip, Storage writes, Production mutations, commit, push, or deploy.

---

## 1. Current state confirmation

| Check | Result |
|-------|--------|
| Branch / HEAD | `fix/phase-10r-private-media-delivery` · `0f788aa` |
| Staging ref (env + CLI) | **`jzlegcbotqfzevtczwhx`** |
| Production ref (CLI read-only) | **`aehuszoadgqtbkxsliyy`** |
| `schema_migrations` **`202612171030`** | **Present** — `name=songs_bucket_storage_select_guard` |
| Staging `songs_bucket_select_guard` | **Present** |
| Staging `videos_bucket_select_guard` | **Present** (unchanged) |
| Staging `songs` / `videos` bucket `public` | **`false`** / **`false`** (unchanged) |

---

## 2. CDN / cache investigation (staging)

### 2.1 Evidence summary

Anonymous probes against **the same catalog song** (id prefix `d8f4002a…`; path not logged):

| Probe | HTTP | `cf-cache-status` | `body` | Origin vs edge |
|-------|------|-------------------|--------|----------------|
| `GET /object/songs/{path}` (no query) | **200** | **`HIT`** | binary audio | **Stale edge cache** |
| `GET /object/songs/{path}?mdb10s9=<ts>` | **400** | **`DYNAMIC`** | JSON not found | **Origin deny** (post-guard) |
| `HEAD /object/songs/{path}` (no query) | **400** | **`DYNAMIC`** | JSON | Origin deny |
| `HEAD /object/public/songs/{path}` | **400** | **`DYNAMIC`** | JSON | Origin deny |

**Response headers (plain GET, cache hit):**

- `cache-control`: `private, max-age=3600, must-revalidate`
- `sb-gateway-mode`: `direct`
- `sb-project-ref`: `jzlegcbotqfzevtczwhx`
- `vary`: `Authorization, apikey`
- No `age` header on sampled responses (TTL inferred from `max-age=3600` + object metadata).

**Object metadata** (service-role list, folder prefix only): `metadata.cacheControl`: **`max-age=3600`**.

### 2.2 Interpretation

| Question | Answer |
|----------|--------|
| Is the stale **200** cached? | **Yes** — `cf-cache-status: HIT` on anon **GET** without cache-bust. |
| Does origin enforce deny after guard? | **Yes** — cache-busted **GET** and plain **HEAD** return **400** / not found. |
| TTL / invalidation | Object + response suggest **~3600s** private cache eligibility; **no** purge run; **stale GET not resolved** at edge without bust/TTL expiry or owner purge ([8J](./../research/phase-8j-cdn-purge-and-security-closure.md)). |
| HEAD vs GET | **GET** can still return cached bytes; **HEAD** reaches origin and denies — important for probes. |

### 2.3 Application / upload cache settings (code, not changed)

| Surface | Setting |
|---------|---------|
| `GET /api/audio` response | `Cache-Control: public, max-age=3600` ([`app/api/audio/route.ts`](../../app/api/audio/route.ts)) — **app CDN**, not Storage object URL |
| Video upload routes | `cacheControl: "3600"` on upload ([`app/api/video-upload/route.ts`](../../app/api/video-upload/route.ts)) |
| Songs Storage objects (sampled) | `max-age=3600` in object metadata |

**Unresolved:** Exact Supabase Storage CDN invalidation policy on policy flip without `purgeCache`; whether all edge PoPs clear within `max-age` without query-string bust.

---

## 3. Staging regression results (10S.9 run)

| Suite | Result |
|-------|--------|
| `npm run verify:private-media-delivery` | **PASS** (all modules) |
| `npm run verify:staging-songs-rls-storage` | **0 FAILS** (uses cache-bust + `no-store` on object GET) |
| **ST-3** `GET /api/audio` (`@3010`, staging identity) | **200** `audio/wav`, **1,764,044** bytes, RIFF OK |
| Anon videos direct (verifier) | **PASS** (400 / not found) |
| Service-role songs download (verifier) | **PASS** (200) |

**Distinction:** Automated **PASS** for anon songs **deny** uses **cache-busted** origin requests. **Uncache-busted anon GET** remains **200 HIT** at time of investigation — **not** claimed resolved.

---

## 4. Production read-only assessment

### 4.1 Buckets & storage guards

| Item | Production state |
|------|------------------|
| `storage.buckets.songs.public` | **`true`** |
| `storage.buckets.videos.public` | **`true`** |
| `songs_bucket_select_guard` | **Absent** |
| `videos_bucket_select_guard` | **Present** (10P / `202612141200`) |
| `app_public_bucket_read_v2` (qual prefix) | Still includes **`songs`** (and covers, albums, producer-beats, …) |

Production has **video** storage guard + catalog RLS bundle; **does not** have **songs** guard migration (`202612171030` not applied on Production).

### 4.2 Code paths (repository; unchanged in 10S.9)

| Path | Private-ref behavior |
|------|----------------------|
| Catalog audio | `GET /api/audio` → service-role `storage.download` ([`lib/song-audio-storage-download.ts`](../../lib/song-audio-storage-download.ts)); no public fallback when `isPrivateSongsBucketPlaybackRequired()` |
| Video playback | `POST /api/videos/{id}/playback` → signed URL |
| Sales download | `authorizeSalesCatalogDownload` → `purchase_history` then Storage |
| Producer beats | Intended `/api/audio` helpers ([10R.3](./phase-10r3-producer-beat-private-delivery-remediation.md)) |
| Legacy `audio_url` | Remapped to `/api/audio` in queue/catalog tests; DB rows may still store public URLs |

### 4.3 M2 (separate from bucket privacy)

Production owner readonly: **`GET /api/sales/download`** non-entitled probe may return **503** `SALES_STORAGE_UNAVAILABLE` when `purchase_history` SELECT is classified as unavailable — **not** songs bucket I/O ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md), [10S.4](./phase-10s4-private-media-readiness-gaps.md) §6). Staging **ST-4/ST-5** **PASS** with fixture ([10S.3](./phase-10s3-staging-m1-entitlement-test.md)).

---

## 5. Readiness verdicts (Production `public = false`)

### 5.1 `videos.public = false`

| Area | Verdict |
|------|---------|
| Code / signed playback | **READY** (locked refs) |
| Production storage RLS | **READY** (`videos_bucket_select_guard` + narrowed public read) |
| Staging proof | **B1/B5/B6** PASS ([10S.4](./phase-10s4-private-media-readiness-gaps.md)); **B8** owner upload/play **NOT_VERIFIED** |
| Catalog | **BLOCKER** — few/zero clear Production videos for live B5 ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |
| **Flip readiness** | **CONDITIONALLY READY** — authorized bucket flag only after clear catalog row + B5/B8 (optional) on Production URL |

**Tests still required before flip:** B1, B5, B6, B7, B12, B15, B16 on **https://www.digitalmusicdatabase.com**; owner **B8** if upload path must be signed off.

### 5.2 `songs.public = false`

| Area | Verdict |
|------|---------|
| Code / `/api/audio` | **CONDITIONALLY READY** |
| Production storage RLS | **NOT READY** — apply **`202612171030`** on Production (authorized separately) before or with flip |
| Staging proof | Guard + **ST-3/7**, **ST-4/5** PASS; origin anon deny with cache-bust; **edge stale GET** remains |
| Legacy / beats | Rows with public `audio_url` / producer URLs ([10S.4](./phase-10s4-private-media-readiness-gaps.md)) |
| M2 | Classifier / Production **503** track — **separate PR** |
| CDN | After flip, expect same **HIT** risk for previously public objects until TTL/purge |
| **Flip readiness** | **NOT READY** |

**Tests still required before flip:** Apply songs guard on Production → **B2**, **B9**, **B10**, **B11**; owner **M2** stable **403**; **M1** entitled download; post-flip cache-bust matrix; optional CDN purge plan (8J).

---

## 6. Proposed next safe steps (authorization-gated)

| Step | Environment | Action |
|------|-------------|--------|
| S1 | Staging (optional) | Owner CDN `purgeCache` for sampled song objects or wait **≤3600s** TTL; re-probe plain GET without bust |
| S2 | Production | Owner apply **`202612171030`** via approved workflow (not `db query` alone if history matters) |
| S3 | Production | Publish **clear** video → run **B5** matrix |
| S4 | Production | Fix **M2** classifier / logs → re-run `verify:production-owner-acceptance` |
| S5 | Production | Authorized **`videos.public = false`** then **`songs.public = false`** only after §5.1–5.2 tests |

---

## 7. Phase 10S.9 verdict

| Item | Result |
|------|--------|
| Migration history synced | **Confirmed** (`202612171030`) |
| CDN stale 200 explained | **Yes** — Cloudflare **HIT** + `max-age=3600`; origin deny on bust |
| Stale response resolved? | **No** — plain anon GET still **200** at investigation time |
| Staging regressions | **PASS** (verifier + ST-3) |
| Production mutated | **No** |
| Videos flip | **Conditionally ready** |
| Songs flip | **Not ready** |

---

*End of Phase 10S.9.*