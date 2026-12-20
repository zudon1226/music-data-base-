# Phase 10R.2 — Producer-beat and legacy-song private-storage audit

**Prepared (UTC):** 2026-12-16T18:35:00Z  
**Branch:** `fix/phase-10r-private-media-delivery` @ **`bd95912ed6700b778e88a125d9df357c7c31d4e1`** (Phase 10R)  
**Production Supabase (read-only SQL):** **`aehuszoadgqtbkxsliyy`** (confirmed HTTP identity @ audit time)  
**Production app deploy (live):** **`32c1a6e`** — Phase 10R **`bd95912`** **not** deployed at audit time

**Method:** Static code review + read-only `npx supabase db query --read-only` counts. **No** code changes, commits, DB writes, Storage operations, env changes, push, or deploy.

**Verdict:** **Songs bucket privacy is NOT READY** for owner sign-off until Phase 10R is on Production **and** producer-beat URL persistence / marketplace download paths are remediated (separate scoped phase). Production legacy row volume is **low** (1 song) but **pattern risk** remains in code.

---

## Executive summary

| Workstream | Finding |
|------------|---------|
| **A — Producer beats** | Beat **audio bytes live in the `songs` bucket**, not `producer-beats`. Client `audioUrl` is **persisted** on `producer_beats`. Several UI/marketplace paths still assume **HTTP `audio_url`**, not `/api/audio`. |
| **B — Legacy songs (Production)** | **1** catalog row; **0** missing `storage_path`; **1** with public `songs` URL **and** usable `storage_path`; **0** producer_beats rows. |
| **C — Readiness** | Post-**10R deploy**, primary **song** playback likely **OK** for the single row with `storage_path`. **Beat marketplace / cart download URLs** and **beat-only playback** remain **at risk** without follow-up code. **Video** privacy after **10R deploy**: **sufficient** (signed playback path). |

---

## Workstream A — Producer beats

### A.1 Data model and storage

| Question | Answer | Evidence |
|----------|--------|----------|
| **1. Is client `audioUrl` persisted?** | **Yes** | `app/api/producers/route.ts` `upsert-beat`: `audio_url: String(body.audioUrl \|\| "").trim()` |
| **2. Which Storage bucket?** | **`songs`** (not `producer-beats`) | Beat upload uses `uploadAudioToSupabase` → `SONGS` upload path; `saveProducerBeatMetadata` sends `song.audio` + `song.audioPath` |
| **3. Public URL assumed?** | **Yes** in multiple paths | See A.2 |
| **4. Affected by `songs.public=false`?** | **Yes** — object bytes are in **`songs`** | Same bucket as catalog audio |
| **5. `producer-beats` bucket?** | **Separate bucket**, **public: true** on Production; listed in `app_public_bucket_read_v2` | Read-only SQL; **no app upload** uses `.from("producer-beats")` |

**Production buckets (read-only):**

| Bucket | `public` |
|--------|----------|
| `songs` | **true** |
| `producer-beats` | **true** |

### A.2 Call graph (upload → persist → play → download)

```mermaid
flowchart LR
  UI[addUploadedProducerBeat] --> UP[uploadAudioToSupabase]
  UP --> SONGS[(songs bucket)]
  UP --> META[saveProducerBeatMetadata]
  META --> API["POST /api/producers upsert-beat"]
  API --> PB[(producer_beats row)]
  PB --> PLAY[playProducerBeat / playMarketplaceBeat]
  PLAY --> PS[playSong synthetic Song]
  PS --> GAP[getAudioPlaybackUrl]
  GAP --> AUDIO["/api/audio" if storage_path]
  PB --> CART[getMarketplaceDownloadUrl / sales-catalog]
  CART --> RAW[raw audio_url string]
```

| Surface | File / symbol | Behavior | Private `songs` risk |
|---------|---------------|----------|----------------------|
| Upload | `app/page.tsx` `addUploadedProducerBeat` | Same pipeline as song upload | After 10R deploy: new songs may have **empty** `audio_url`; beat row copies that unless API fixed |
| Persist | `app/api/producers/route.ts` `upsert-beat` | Stores `audio_url`, `storage_path` from body | **Persists public URLs** from client today |
| Dashboard play | `playProducerBeat` | Builds synthetic `Song` with `audio: beat.audioUrl`, `audioPath: beat.storagePath` → `playSong` → `getAudioPlaybackUrl` | **Medium** — OK if `storage_path` + song id; fails if only stale `audio_url` |
| Marketplace play | `playMarketplaceBeat` | Prefers linked `songs` row; else requires `beat.audioUrl` | **High** when linked song missing and `audio_url` empty/public |
| Cart / sales | `getMarketplaceDownloadUrl`, `lib/sales-catalog.ts` | `downloadUrl: beat.audioUrl` or `audio_url \|\| storage_path` | **High** — not `/api/audio`; public URL or raw path string |
| Library mapping | `mapProducerBeatRow` | `audioUrl: row.audio_url` | Metadata only |
| Delete | `app/api/producers/route.ts` delete beat / song | Storage delete uses **`SONGS_BUCKET`** for song storage path | Independent of public flag |

**Download route:** There is **no** dedicated beat download API; beats reuse song/marketplace URL strings.

### A.3 `producer-beats` bucket policies

- Included in Production `app_public_bucket_read_v2` alongside `songs`, `covers`, `albums`, `ringtone-previews` ([10P](./phase-10p-production-video-policy-migration-result.md)).
- **Application does not upload beat audio to this bucket** (grep: no `from("producer-beats")` in app code).
- Flipping **`songs`** private does **not** require migrating objects to `producer-beats` unless product chooses to split storage later.

### A.4 Recommended remediation (separate phase — not implemented in 10R.2)

| Priority | Change | Rationale |
|----------|--------|-----------|
| **P0** | `upsert-beat`: persist empty `audio_url` on locked refs; require `storage_path` + `song_id` | Mirror `resolvePersistedAudioUrlForUpload` |
| **P0** | `playMarketplaceBeat` / dashboard: resolve playback via `getAudioPlaybackUrl` on linked song or `/api/audio?songId=&path=` from beat `storage_path` | Remove dependency on `beat.audioUrl` HTTP |
| **P1** | `lib/sales-catalog.ts` + `getMarketplaceDownloadUrl`: same-origin delivery or entitled download route, not raw Storage URL | Marketplace/cart |
| **P2** | Optional: store beats only in `producer-beats` bucket (larger product change) | **Not required** for songs privacy if playback uses authorized paths |

---

## Workstream B — Legacy songs (Production inventory)

**Project:** `aehuszoadgqtbkxsliyy`  
**Timestamp:** 2026-12-16T18:35Z (read-only queries)

### B.1 Counts

| Metric | Count |
|--------|------:|
| `public.songs` total | **1** |
| Missing / empty `storage_path` | **0** |
| Empty `storage_path` but non-empty `audio_url` | **0** |
| `audio_url` contains `/storage/v1/object/public/songs/` | **1** |
| Public URL **without** usable path (`empty` path or legacy filename-only path) | **0** |
| Both usable `storage_path` **and** public `songs` URL | **1** |
| Legacy filename-only `storage_path` (no `/`) | **0** |
| `producer_beats` rows | **0** |
| Beats with public `songs` `audio_url` | **0** |

### B.2 Row classification (no object paths or URLs recorded)

| `id` (UUID) | `storage_path` | `audio_url` class |
|-------------|----------------|-----------------|
| `497b9cfd-e752-4060-9528-5134a2ff7f37` | **set** (folder-style) | **public_songs_url** |

**Owned-object mapping:** For rows with **folder-style** `storage_path` (`uid/filename`), mapping to Storage objects is **deterministic** without guessing. For **filename-only** legacy paths, app logic (`isLegacySongFilenamePath`, `/api/audio` catalog lookup) may resolve — **0** such rows on Production today.

### B.3 SQL for owner re-run (read-only)

```sql
-- Identity: run only on aehuszoadgqtbkxsliyy
select count(*)::int as total_songs from public.songs;

select count(*)::int as missing_storage_path
from public.songs where coalesce(trim(storage_path), '') = '';

select count(*)::int as missing_path_with_audio_url
from public.songs
where coalesce(trim(storage_path), '') = ''
  and coalesce(trim(audio_url), '') <> '';

select count(*)::int as public_songs_url
from public.songs
where audio_url ilike '%/storage/v1/object/public/songs/%';

select count(*)::int as public_url_no_usable_path
from public.songs
where audio_url ilike '%/storage/v1/object/public/songs/%'
  and (
    coalesce(trim(storage_path), '') = ''
    or not (trim(storage_path) like '%/%')
  );

select count(*)::int as legacy_filename_paths
from public.songs
where coalesce(trim(storage_path), '') <> ''
  and not (trim(storage_path) like '%/%');

select id,
  case when coalesce(trim(storage_path), '') = '' then 'empty' else 'set' end as path_state,
  case
    when audio_url ilike '%/object/public/songs/%' then 'public_songs_url'
    when coalesce(trim(audio_url), '') = '' then 'empty'
    else 'other_url'
  end as url_class
from public.songs
order by created_at desc nulls last;

select count(*)::int as producer_beats_total from public.producer_beats;
select count(*)::int as beats_public_songs_url
from public.producer_beats
where audio_url ilike '%/storage/v1/object/public/songs/%';
```

**Do not** run Storage `list`, `download`, or object HEAD in this audit class without separate authorization.

---

## Workstream C — Readiness impact

### C.1 Song records that could fail after `songs.public = false`

| Scenario | Production today | After **10R** deploy | After **10R** + private bucket |
|----------|------------------|----------------------|------------------------------|
| Clear-catalog song with `storage_path` + `songId` | Works via public URL **or** `/api/audio` | `/api/audio` + service download | **Expected PASS** |
| Row with **only** public `audio_url`, no path | **0 rows** | `getAudioPlaybackUrl` returns `""` on locked refs | **FAIL** until backfill |
| Legacy filename path only | **0 rows** | `/api/audio` catalog resolution | **Conditional** |
| Producer beat play without linked song, empty `audio_url` | N/A (0 beats) | Toast “not available” | **FAIL** until beat remediation |
| Marketplace/cart `downloadUrl` = public URL | Code path exists | URL dead when private | **FAIL** until sales path fixed |

### C.2 Backfill determinism

| Data condition | Deterministic backfill? |
|----------------|-------------------------|
| `storage_path` like `{uuid}/{file}` | **Yes** — keep path; clear or ignore public `audio_url` |
| `audio_url` public songs URL, extractable path | **Yes** — `extractSongStoragePathFromPublicUrl` |
| Filename-only `storage_path` | **Conditional** — requires catalog row match / owner verification |
| Beat row `audio_url` without `storage_path` | **No** — manual unless `song_id` joins to song with path |

**Production:** With **1** row in the “both path and public URL” bucket, backfill is **trivial** (optional `audio_url` clear only); **no object copy** required.

### C.3 Manual reconciliation

- Rows with **mismatched** `audio_url` path vs `storage_path` (not counted on Production) — owner listen + compare.
- Beats pointing at deleted songs — manual delete or re-link.
- External non-Supabase `audio_url` — unchanged by bucket privacy.

### C.4 Producer beats vs bucket migration

- **No separate bucket migration required** for songs privacy: beats already use **`songs`** storage.
- **`producer-beats` bucket** privacy is a **separate** product decision (currently unused for beat audio uploads).

### C.5 Video privacy (10R code after deploy)

| Check | Status |
|-------|--------|
| Signed playback API | **Ready** (`POST /api/videos/[id]/playback`) |
| Canonical / queue public fallbacks removed on locked refs | **In `bd95912`** |
| Production **0** video rows | Runtime **NOT_VERIFIED** until catalog clip exists |
| **`videos.public = false`** | **Blocked** until **10R** deployed + owner matrix ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |

---

## Unresolved risks

1. **Producer-beat marketplace and cart** still surface raw `audio_url` strings.
2. **`upsert-beat`** still accepts client public URLs on API (even if 10R client sends empty for new song uploads).
3. **Live Production** still runs **`32c1a6e`** without 10R delivery changes.
4. **`producer-beats` Storage bucket** remains **public** (low risk while unused for audio bytes).
5. **Future scale:** Any increase in “URL-only” legacy rows will break silently after private flip.

---

## Recommended next phase

| Order | Phase | Action |
|-------|-------|--------|
| **1** | Deploy **10R** (`bd95912`) to Production | No bucket change yet |
| **2** | **10R.3** (proposed) | Producer-beat persistence + marketplace download remediation |
| **3** | Optional SQL | `UPDATE` clear redundant public `audio_url` where `storage_path` set (owner DDL) |
| **4** | **10S** | Owner `songs.public = false` only after **1–3** + smoke on entitled song + beat flows |
| **5** | **10S** | `videos.public = false` after deploy + video smoke |

---

## Safety attestation

Read-only Production SQL on **`aehuszoadgqtbkxsliyy`** only. No credentials printed. No commits in this phase. Unrelated WIP on branch preserved.