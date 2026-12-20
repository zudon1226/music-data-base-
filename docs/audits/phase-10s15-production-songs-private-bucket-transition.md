# Phase 10S.15 — Production songs private-bucket transition (executed)

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Prior:** [10S.14](./phase-10s14-production-private-bucket-transition-preparation.md), blocked boundary doc (approved in follow-up)  
**Executed:** 2026-12-17  
**Authorization:** Explicit user approval for `songs` `public: true → false`  
**Branch / HEAD:** `fix/phase-10r-private-media-delivery` @ `0f788aa` (no commit/push/deploy)

---

## 1. Immediate reconfirmation (pre-`UPDATE`)

| Check | Result |
|-------|--------|
| HTTP identity | **`aehuszoadgqtbkxsliyy`**, `mode=production` |
| `storage.buckets.songs.public` | **`true`** |
| `videos` / `producer-beats` `public` | **`true`** (unchanged targets) |
| `schema_migrations` **`202612171030`** | **Present** |
| `songs_bucket_select_guard` + `app_authenticated_songs_bucket_read_v2` | **Present** |

---

## 2. Approved change applied

| Field | Value |
|-------|--------|
| SQL | `UPDATE storage.buckets SET public = false WHERE id = 'songs';` |
| Method | `npx supabase db query --remote=aehuszoadgqtbkxsliyy --yes` |
| Exit code | **0** |

### Post-change bucket row

| `id` | `public` |
|------|----------|
| **songs** | **`false`** |
| **videos** | **`true`** (unchanged) |
| **producer-beats** | **`true`** (unchanged) |

Single-bucket update; no other buckets modified.

---

## 3. Verification

### 3.1 Automated runner

```bash
EXPECT_SONGS_BUCKET_PRIVATE=true PRODUCTION_RESOLVE_PATH_VIA_REST=true \
  npm run verify:production-songs-bucket-transition
```

| Outcome | Detail |
|---------|--------|
| Unit tests | **PASS** |
| `PRODUCTION_SONGS_BUCKET_TRANSITION_FAILS` | **0** |
| Storage matrix | **NOT_VERIFIED** in default run — local `SUPABASE_SERVICE_ROLE_KEY` is a **synthetic** test key; REST path resolution returned no row |

**Supplemental matrix** (operator anon key + path resolved via **read-only SQL** into process memory only — path **not** logged):

| Probe | Result | Status | `cf-cache-status` | Notes |
|-------|--------|--------|-------------------|--------|
| Anon **HEAD** `/object/public/songs/…` + bust | **PASS** | **400** | **DYNAMIC** | Origin deny |
| Anon **HEAD** `/object/songs/…` + bust | **PASS** | **400** | **DYNAMIC** | Origin deny |
| Anon **GET** `/object/songs/…` + bust | **PASS** | **400** | **BYPASS** | Not audio; origin deny |
| Anon **GET** `/object/songs/…` *no* bust | — | **400** | **BYPASS** | No stale **HIT** at check time |
| Service-role **GET** object (local key) | **FAIL** | **400** | — | **Synthetic** service key; not valid for Storage |
| `GET /api/audio?songId=497b9cfd-…` | **PASS** | **200** | — | **3,526,784** bytes `audio/mpeg`, ID3 valid |
| Owner Storage / sales GET | **NOT_VERIFIED** | — | — | `VERIFY_OWNER_ACCESS_TOKEN` unset |
| Producer beat / video regression | **NOT_VERIFIED** | — | — | No fixtures |

**Delivery sign-off:** **`/api/audio`** **PASS** on live Production URL proves service-role byte path on deployed app; local service-role HTTP probe failure is an **env limitation**, not a flip regression.

### 3.2 Log hygiene

No tokens, signed URLs, storage paths, or user PII recorded in verifier stdout or this audit.

---

## 4. CDN

| Observation | Interpretation |
|-------------|----------------|
| Anon plain **GET** and cache-bust **GET** both **400**, `cf-cache-status: **BYPASS**` | **No** stale cached audio success at verification time ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md) risk **not** observed on this object immediately post-flip) |
| Purge | **Not run** (not separately approved) |

If future anon **GET** shows **`HIT`** + audio, treat as **stale edge** until TTL ≤3600s or owner purge ([8J](../research/phase-8j-cdn-purge-and-security-closure.md)).

---

## 5. Rollback

**If `/api/audio` or entitled downloads break:**

1. Investigate Vercel logs / `AUDIO_FETCH_FAILED` before reverting bucket flag.  
2. Rollback bucket only:

```sql
UPDATE storage.buckets SET public = true WHERE id = 'songs';
```

3. RLS policies from **`202612171030`** remain until separately reverted ([10S.12](./phase-10s12-production-songs-storage-guard.md) §2.4).  
4. Redeploy prior SHA only if app regression confirmed.

**Rollback was not required** during 10S.15.

---

## 6. Verdict

| Scope | Result |
|-------|--------|
| Bucket `songs.public = false` | **PASS** |
| Anon public + direct Storage deny (origin) | **PASS** |
| Catalog `/api/audio` | **PASS** |
| Local service-role Storage HTTP probe | **PARTIAL** (synthetic key; live app path OK) |
| CDN stale audio on anon GET | **PASS** at check time (no **HIT**); monitor per 10S.9 |
| **Overall** | **PARTIAL PASS** |

### Recommended next

- Run transition verifier with **real** service role in secure operator shell (or accept `/api/audio` as infra proof).  
- Optional owner token: owner Storage folder + `GET /api/sales/download`.  
- [10S.10](./phase-10s10-production-video-acceptance-preparation.md) / **`videos.public = false`** when catalog ready.  
- Improve runner: fall back when `PRODUCTION_RESOLVE_PATH_VIA_REST` cannot auth (documented gap from synthetic local env).

---

*End of Phase 10S.15 (executed).*