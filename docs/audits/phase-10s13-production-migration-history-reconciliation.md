# Phase 10S.13 — Production migration history reconciliation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Migration version:** `202612171030`  
**Migration name (history):** `songs_bucket_storage_select_guard`  
**Prior:** [10S.12](./phase-10s12-production-songs-storage-guard.md) (SQL applied via `db query -f`)

**Executed:** 2026-12-17  
**Action:** History repair **only** — **no** SQL re-apply, `db push`, bucket flip, CDN purge, or app deploy.

---

## 1. Production ref confirmation

| Source | Value |
|--------|--------|
| `GET /api/launch/supabase-server-identity` | `serverProjectRef=aehuszoadgqtbkxsliyy`, `mode=production` |
| Supabase CLI `--remote` | `aehuszoadgqtbkxsliyy` |

---

## 2. Pre-repair read-only checks

### 2.1 Songs guard policies (10S.12 still live)

| Policy | Present |
|--------|---------|
| `songs_bucket_select_guard` | **Yes** (RESTRICTIVE) |
| `app_authenticated_songs_bucket_read_v2` | **Yes** (PERMISSIVE) |
| `app_public_bucket_read_v2` | **Yes** — qual **excludes `songs`** (`covers`, `albums`, `producer-beats`, `ringtone-previews` only) |

**Conclusion:** Migration SQL **already applied** — **not** re-executed in 10S.13.

### 2.2 Migration history (pre-repair)

| `schema_migrations.version` | `name` |
|----------------------------|--------|
| **`202612171030`** | **(no row)** |

---

## 3. History reconciliation

| Field | Value |
|-------|--------|
| Command | `npx supabase migration repair 202612171030 --status applied --remote=aehuszoadgqtbkxsliyy --yes` |
| Exit code | **0** |
| CLI message | `Repaired migration history: [202612171030] => applied` |

**Not run:** `db query -f` migration file, `db push`, policy DDL, `songs.public` / `videos.public` updates.

---

## 4. Post-repair verification

### 4.1 Migration history row

| version | name |
|---------|------|
| **`202612171030`** | **`songs_bucket_storage_select_guard`** |

Row exists and matches applied status via repair (CLI + SQL).

### 4.2 Policies unchanged

| policyname | permissive |
|------------|------------|
| `app_authenticated_songs_bucket_read_v2` | PERMISSIVE |
| `app_public_bucket_read_v2` | PERMISSIVE |
| `songs_bucket_select_guard` | RESTRICTIVE |
| `videos_bucket_select_guard` | RESTRICTIVE |

---

## 5. Boundaries

| Constraint | Honored |
|------------|---------|
| No SQL re-apply | **Yes** |
| No bucket / CDN / Storage object changes | **Yes** |
| No commit / push / deploy | **Yes** |
| WIP preserved | **Yes** |

---

## 6. Verdict

| Overall | **PASS** |
|---------|----------|
| History repair | **PASS** |
| Policies intact | **PASS** |

### Recommended next phase

**10S.14 / owner-gated bucket privacy:** Production **`songs.public = false`** with anon Storage acceptance matrix (cache-bust + distinguish CDN **HIT** vs origin), optional CDN purge/TTL per [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md); add **`verify:production-songs-rls-storage`** or operator runbook forked from [10S.12](./phase-10s12-production-songs-storage-guard.md) §5. Parallel: **`202612141200`** history repair if CLI parity for video migration is still desired; video catalog + **B5** per [10S.10](./phase-10s10-production-video-acceptance-preparation.md).

---

*End of Phase 10S.13.*