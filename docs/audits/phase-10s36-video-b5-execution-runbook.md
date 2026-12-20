# Phase 10S.36 — Video B5 execution runbook (F1/F2)

**Production:** `aehuszoadgqtbkxsliyy` · **Host:** `https://www.digitalmusicdatabase.com`  
**Reference:** [10S.18](./phase-10s18-production-video-private-storage-transition-preparation.md) · Verifier: [`lib/verify-production-video-readonly.mjs`](../../lib/verify-production-video-readonly.mjs)

**Hard stop:** Phases **before** explicit owner authorization perform **read-only preflight only**. **Do not** execute F1/F2/C1–C4 without written authorization.

---

## 1. Why B5 is BLOCKED today

| Prerequisite | Production state |
|--------------|------------------|
| `public.videos` clear row | **0 rows** |
| `storage.objects` in `videos` | **0 objects** |
| `PRODUCTION_CLEAR_VIDEO_ID` | Unset |
| **B6** (missing id) | **PASS** (`NOT_FOUND`) |
| Application playback route | Implemented (signed URL) |
| `videos.public` | **`true`** (flip is **post-B5** authorized step) |

---

## 2. Read-only preflight (authorized anytime)

```bash
export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
node scripts/verify-release-acceptance-preflight.mjs   # expect B5 MISSING until fixture env set
# B6 only (no fixture):
node scripts/verify-production-video-readonly.mjs      # or npm script if wired
```

**SQL (read-only, operator):**

```sql
SELECT count(*) FROM public.videos;
SELECT count(*) FROM storage.objects WHERE bucket_id = 'videos';
SELECT id, public FROM storage.buckets WHERE id = 'videos';
```

**Expected pre-fixture:** counts **0**, bucket **public true**.

---

## 3. Authorization gate

Owner must explicitly approve:

- Production **write** via normal upload path (F1–F2).  
- Optional later: `UPDATE storage.buckets SET public = false WHERE id = 'videos'` (§7).  
- Optional cleanup (C1–C4) after acceptance.

---

## 4. Fixture prerequisites (F1/F2)

| Item | Requirement |
|------|-------------|
| Actor | Platform owner with video upload + `canAccessApp` |
| Media | Minimal **MP4** (H.264), `ftyp` box, few MB max |
| Title pattern | `MDB Production Video Acceptance Test` (grep-friendly) |
| Moderation | **`clear`** only for acceptance window |
| Path | Owner UID prefix under `videos` bucket (normal product path) |

### F1 — Upload object

- Use product flow: `POST /api/video-upload` + resumable Storage upload to **`videos`** bucket.  
- **Creates:** `storage.objects` row under `{owner_uid}/…`.

### F2 — Catalog row

- Finalize/publish **`public.videos`**: `moderation_state='clear'`, valid `storage_path`, linked to object.  
- **Record in audit:** UUID **prefix only** (first 8 chars); **never** `storage_path`, signed URLs, JWTs.

---

## 5. Expected behavior (post-fixture, pre-bucket-flip)

| Test | Method | Expected |
|------|--------|----------|
| **B6** | `POST /api/videos/{nonexistent}/playback` | **404** `NOT_FOUND` |
| **B5a** | `POST /api/videos/{clearId}/playback` | **200**, `ok: true` |
| **B5b** | `HEAD` signed URL (memory) | **200**, `video/*` |
| **B5c** | `Range: bytes=0-15` on signed URL | bytes 4–7 = **`ftyp`** |
| **Negative** | Anon raw Storage path without entitlement | Deny or non-video (policy-dependent pre-flip) |

**Run:**

```bash
export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
export PRODUCTION_CLEAR_VIDEO_ID='<uuid-from-F2>'
export NEXT_PUBLIC_SUPABASE_URL='https://aehuszoadgqtbkxsliyy.supabase.co'
# anon key: secure operator env only — not logged
node scripts/verify-production-video-readonly.mjs
```

**B5 PASS:** log lines `B5-playback-api` and `B5-signed-video-bytes` both **PASS**; `B5-acceptance-gate` absent or not BLOCKED.

---

## 6. Private bucket transition (after B5 PASS only)

1. Snapshot: `SELECT id, public FROM storage.buckets WHERE id IN ('videos','songs');`  
2. Authorized SQL: `UPDATE storage.buckets SET public = false WHERE id = 'videos';`  
3. Re-run **B5** (must still PASS via signed playback).  
4. **B1** anon object probes with cache-bust `mdb10s18={ts}` — expect deny ([10S.18 §A5](./phase-10s18-production-video-private-storage-transition-preparation.md)).  
5. Do **not** claim anon deny if CDN **HIT** serves bytes — record `cf-cache-status`.

---

## 7. Cleanup (after sign-off)

| Step | Action |
|------|--------|
| C1 | Delete Storage object for fixture |
| C2 | Delete `public.videos` row (title pattern or recorded id) |
| C3 | **B6** on deleted id → **404** |
| C4 | Optional CDN purge (separate approval) |

---

## 8. Evidence to archive (for audit PASS)

- Authorization message / ticket id (no secrets).  
- Fixture id **prefix** + title confirmation.  
- Verifier JSON lines: **B6 PASS**, **B5a/b/c PASS** (no signed URL in logs).  
- Optional: bucket `public=false` before/after query output.  
- UI smoke note if **B8** run.

**Do not** mark B5 PASS from unit tests or staging alone.

---

*End video B5 runbook (10S.36).*