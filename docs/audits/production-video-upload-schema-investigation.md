# Production video upload schema investigation (read-only)

**Project:** `aehuszoadgqtbkxsliyy` (Production)  
**Date:** 2026-12-09  
**Scope:** Repository and migration analysis only. **No SQL executed.** No schema, files, credentials, or deployments changed.

---

## Confirmation of task boundaries

| Item | Status |
|------|--------|
| SQL run against Production / Staging | **Not performed** |
| Migrations applied | **Not performed** |
| Application or database objects modified | **Not performed** |
| Commits / deploys | **Not performed** |
| Payment / subscription / checkout / payout / beta-lock logic | **Not touched** |

**User-confirmed Production `public.videos` (verified by owner inspection, not re-run here):**

| Present | Absent |
|---------|--------|
| `video_codec`, `audio_codec`, `mobile_compatible` | `mime_type`, `container`, `compatibility_status`, `compatibility_reason` |

This report treats those findings as **verified facts** for comparison. Everything else about live Production is labeled **UNKNOWN** unless cited from repo code.

**Explicit scope note:** This investigation covers **video table compatibility columns only**. It does **not** recommend replacing Production authorization functions or INSERT policies (per your instruction).

---

## 1. Migration: `202606100003_verify_and_fix_videos_storage.sql`

**Path:** `supabase/migrations/202606100003_verify_and_fix_videos_storage.sql`

**Purpose (file header):** Direct browser → Storage bucket `videos` + `public.videos` metadata insert. Does not define app upload API routes.

### Relevant SQL (complete substantive statements)

```sql
create extension if not exists pgcrypto;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 1073741824, null)
on conflict (id) do update
set public = true, file_size_limit = 1073741824, allowed_mime_types = null;

alter table storage.objects enable row level security;
grant select on storage.objects to anon, authenticated;
grant insert, update, delete on storage.objects to authenticated;

-- (multiple drop/create policies on storage.objects for bucket_id = 'videos')

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  title text,
  artist_name text,
  producer_id text,
  video_url text,
  storage_path text,
  file_name text,
  file_size bigint,
  created_at timestamptz default now()
);

-- add column if not exists for same columns listed above
alter table public.videos enable row level security;

create policy "Music Data Base public read videos table" on public.videos for select to public using (true);
create policy "Music Data Base authenticated insert video metadata" on public.videos for insert to authenticated
  with check (user_id is null or user_id = auth.uid());
```

**What this migration does *not* include:**

- No `video_codec`, `audio_codec`, `mobile_compatible`
- No `mime_type`, `container`, `compatibility_status`, `compatibility_reason`
- No indexes on codec/compatibility columns
- No triggers or functions on `public.videos`
- Ends with **SELECT** verification queries against `storage.buckets` and `pg_policies` (read-only checks)

### Side effects if replayed on Production today

**High risk — do not replay whole file on Production.** It would:

- Upsert `videos` storage bucket settings
- Replace storage RLS policies on `storage.objects`
- Potentially recreate baseline `public.videos` policies (`Music Data Base authenticated insert video metadata`)

Production already has buckets, storage policies, and evolved RLS (owner reported passing storage INSERT policies). **This file is context for history, not the minimal column repair.**

---

## 2. Migration: `202607140002_video_upload_compatibility_status.sql`

**Path:** `supabase/migrations/202607140002_video_upload_compatibility_status.sql`

### Complete migration SQL

```sql
-- Optional compatibility metadata for newly published videos.
-- Existing AV1 / incompatible rows are not rewritten.
-- Insert path falls back gracefully if columns are absent.

alter table public.videos
  add column if not exists mime_type text,
  add column if not exists container text,
  add column if not exists compatibility_status text,
  add column if not exists compatibility_reason text;

create index if not exists videos_compatibility_status_idx
on public.videos (compatibility_status);
```

### Migration metadata summary

| Aspect | Value |
|--------|--------|
| Columns added | `mime_type`, `container`, `compatibility_status`, `compatibility_reason` |
| Data types | `text` (all four) |
| Nullability | Nullable (no `NOT NULL`) |
| Defaults | None |
| Indexes | `videos_compatibility_status_idx` on `(compatibility_status)` |
| Constraints | None added |
| Triggers / functions | None |
| Storage / grants | None |
| Data backfill | None |
| Unrelated changes | **None** — file is isolated to columns + one index |

**Repo comment (line 3):** insert path falls back if columns absent — matches implementation in `app/api/video-upload/route.ts` (`insertVideoRowWithFallback`).

---

## 3. Related migrations (Production codec trio — not the four missing columns)

Production’s existing **`video_codec` / `audio_codec` / `mobile_compatible`** align with **earlier** migrations, **not** with `202607140002`:

| Migration | Relevant DDL |
|-----------|----------------|
| `supabase/migrations/202606120001_add_video_compatibility_fields.sql` | Adds `video_codec text`, `audio_codec text`, `mobile_compatible boolean`; indexes `videos_mobile_compatible_idx`, `videos_video_codec_idx`; **UPDATE** one known AV1 row pattern |
| `supabase/migrations/202606120003_backfill_video_codec_audit.sql` | Same column adds + indexes + targeted **UPDATE** rows |
| `supabase/migrations/20260623025837_verify_reuploaded_video_codec_metadata.sql` | Same column adds + indexes + targeted **UPDATE** |

**Verified inference:** Production likely received the **20260612-family** codec columns (manual or partial apply) but **not** `202607140002`. **UNKNOWN:** exact apply path and whether backfill UPDATEs ran.

**Do not confuse with:** `supabase/migrations/202608200001_podcast_phase1_foundation.sql` — `mime_type` / compatibility fields on **`podcast_episodes`**, with `NOT NULL DEFAULT ''` on several columns. That is **not** the `public.videos` contract.

---

## 4. Repository reference map (application / API / lib)

### 4.1 Canonical compatibility logic

| Path | Lines (approx.) | Role |
|------|-----------------|------|
| `lib/video-upload-compatibility.ts` | 1–280 | Byte inspection; `classifyVideoUploadForPublication`; publication gate |
| `lib/video-upload-compatibility.ts` | 249–259 | `buildCompatibleVideoPublishMetadata` — **writes all seven DB fields** including four missing on Production |
| `lib/video-upload-compatibility.ts` | 19–20, 134–137 | Incompatible upload user message |

`buildCompatibleVideoPublishMetadata` output (verified):

```typescript
video_codec: "h264",
audio_codec: "aac",
mobile_compatible: true,
container: "mp4",
mime_type: "video/mp4",
compatibility_status: "compatible",
compatibility_reason: inspection.compatibilityReason,
```

### 4.2 Primary metadata insert (Production upload completion)

| Path | Lines | Role |
|------|-------|------|
| `app/api/video-upload/route.ts` | 701–724 | `OPTIONAL_VIDEO_INSERT_COLUMNS` lists `mime_type`, `container`, `compatibility_status`, `compatibility_reason` |
| `app/api/video-upload/route.ts` | 727–752 | `VIDEO_INSERT_SELECT_COLUMNS` — **does not** select the four columns on read-back |
| `app/api/video-upload/route.ts` | 795–841 | `insertVideoRowWithFallback` — strips missing columns from insert payload on error |
| `app/api/video-upload/route.ts` | 858–883 | `inspectStoredObjectCompatibility` — re-reads storage object before metadata save |
| `app/api/video-upload/route.ts` | 967–1005 | Builds `videoRow` with all codec + compatibility fields |
| `app/api/video-upload/route.ts` | 1092–1176 | `POST`: `prepare-storage-upload`, multipart storage, JSON metadata save |
| `app/api/video-upload/route.ts` | 843–856 | `assertSavedVideoRow` — checks id, `storage_path`, `video_url` only (not compatibility columns) |

### 4.3 Storage-only upload (no `videos` row)

| Path | Lines | Role |
|------|-------|------|
| `app/api/upload-video/route.ts` | 168–215 | Inspects file; uploads to Storage; returns JSON `compatibility` object **in response only** — **no** `videos` insert |

### 4.4 Catalog read API (list videos)

| Path | Lines | Role |
|------|-------|------|
| `app/api/videos/route.ts` | 13–26 | `FULL_SELECT` / fallbacks include `video_codec`, `audio_codec`, `mobile_compatible` — **not** `mime_type`, `container`, `compatibility_status`, `compatibility_reason` |

### 4.5 Metadata update

| Path | Lines | Role |
|------|-------|------|
| `app/api/videos/[id]/route.ts` | 204–210 | PATCH **ignores** codec/compatibility field overwrites |

### 4.6 Desktop upload orchestration (frontend → API)

| Path | Lines | Role |
|------|-------|------|
| `lib/desktop-video-upload-runner.ts` | 247–312 | Codec check; calls `saveDesktopVideoMetadataWithTransaction` with `container`, `mimeType`, `compatibilityStatus`, `compatibilityReason` |
| `lib/desktop-video-upload-completion.ts` | 72–109 | POST body to `/api/video-upload` JSON save |
| `lib/desktop-video-upload-codec.ts` | 1–72 | Wrapper around `video-upload-compatibility.ts` |
| `app/page.tsx` | 222–231, 12476, 14250+ | Imports desktop upload stack; `desktopActionFetch("/api/video-upload", …)` |

### 4.7 Playback / UI normalization

| Path | Lines | Role |
|------|-------|------|
| `app/page.tsx` | 2745–2753 | Maps `mimeType`, `container`, `compatibilityReason` on normalized video objects when present on row |
| `app/page.tsx` | 2765–2778 | `isVideoMarkedMobileIncompatible` uses `compatibility_status` **if present**, else `video_codec` / `mobile_compatible` |
| `app/page.tsx` | 21887–21893 | UI copy references `video_codec`, `audio_codec`, `mobile_compatible` |

### 4.8 Podcast (separate table — not `public.videos`)

| Path | Lines | Role |
|------|-------|------|
| `app/api/podcasts/episodes/route.ts` | 65–114 | Writes `mime_type`, `container`, `compatibility_*` on **podcast episodes** |
| `lib/podcast-data.ts` | 42–48 | Select list includes compatibility fields for podcast tables |

### 4.9 Verify scripts (local / CI, not Production runtime)

| Path | Role |
|------|------|
| `scripts/verify-video-upload-compatibility.mjs` | Asserts `buildCompatibleVideoPublishMetadata` includes all four text fields |
| `scripts/audit-existing-videos.mjs` | Reads `video_codec`, `audio_codec`, `mobile_compatible` from `videos` |

### 4.10 Database generated types

No `types/database*.ts` hits for `public.videos` compatibility columns in repo search — **UNKNOWN** if types are generated outside this clone or omitted.

---

## 5. Comparison table: Production vs migration target

| Object | Current Production (verified) | Target after `202607140002` only | Source |
|--------|------------------------------|-----------------------------------|--------|
| `video_codec` | **Present** (`text`, inferred from migrations) | Unchanged | `202606120001` family |
| `audio_codec` | **Present** | Unchanged | `202606120001` family |
| `mobile_compatible` | **Present** (`boolean`, inferred) | Unchanged | `202606120001` family |
| `mime_type` | **Absent** | `text`, nullable, no default | `202607140002` |
| `container` | **Absent** | `text`, nullable, no default | `202607140002` |
| `compatibility_status` | **Absent** | `text`, nullable, no default | `202607140002` |
| `compatibility_reason` | **Absent** | `text`, nullable, no default | `202607140002` |
| Index `videos_compatibility_status_idx` | **UNKNOWN** | Created on `compatibility_status` | `202607140002` |
| Indexes `videos_video_codec_idx`, `videos_mobile_compatible_idx` | **Assumed present** (codec columns exist) | Unchanged | `202606120001` |
| Functions / policies on upload | **Inspected by owner; out of scope** | **No change** in this repair | — |

---

## 6. Is each missing column required by the current upload path?

| Column | Required for upload to **succeed** today? | Required for **full** repo metadata contract? | Evidence |
|--------|-------------------------------------------|-----------------------------------------------|----------|
| `mime_type` | **No** — stripped on insert if missing | **Yes** — set in `buildCompatibleVideoPublishMetadata` and `videoRow` | `insertVideoRowWithFallback` + migration comment |
| `container` | **No** | **Yes** | Same |
| `compatibility_status` | **No** | **Yes** | Same; used in UI when row includes field |
| `compatibility_reason` | **No** | **Yes** | Same |

**Verified conclusion:** With Production’s **existing codec trio**, the **current Production application can complete video uploads** without the four columns because the API **degrades** the insert payload. Uploads **succeed** but **do not persist** MIME/container/compat status/reason on the row.

**Assumption (reasonable, not live-tested here):** End-to-end owner upload on Production without columns still passes `assertSavedVideoRow` because it only validates URL/path/id.

---

## 7. Additional dependencies beyond four columns?

| Dependency | Needed if only `202607140002` applied? |
|------------|----------------------------------------|
| `can_upload_creator_content` / RLS policy changes | **No** for column DDL; separate upload-gate work |
| App deploy | **No** — fallback already handles both states |
| `app/api/videos/route.ts` SELECT extended | **No** for upload; **yes** if catalog API must return new fields to all clients |
| Backfill existing video rows | **No** — migration explicitly avoids rewriting existing rows |
| `202606100003` replay | **No** — unrelated and unsafe to replay wholesale |

**UNKNOWN:** Whether any external reporting, BI, or non-repo client SELECTs `compatibility_status` on Production.

---

## 8. Migration side effects and risks (`202607140002` isolated)

| Risk | Severity | Notes |
|------|----------|-------|
| `ALTER TABLE ... ADD COLUMN` lock | Low–medium | Nullable `text` without volatile defaults; brief metadata lock on `public.videos`. **UNKNOWN:** table size / concurrent traffic. |
| Index build `videos_compatibility_status_idx` | Low | Empty column initially; index still created. |
| Data loss on rollback | Low | New columns only; rollback drops empty columns if no uploads wrote values yet. |
| Payment / beta locks | **None** | Migration touches neither |
| Accidental replay of `202606100003` | **High** | Would change storage policies — **exclude** from minimal repair |

**Staging parity:** Staging may have all seven metadata fields; Production’s **codec trio without four text fields** is a **valid partial state** relative to repo history. **Do not assume** “replay all Staging migrations” is safe.

---

## 9. Smallest recommended Production repair (if justified)

**Justification:**

- Aligns DB with repo audit check `videos_compatibility_columns_present` (4/4).
- Allows `/api/video-upload` to **persist** full publish metadata without stripping fields.
- **Isolated** from function/policy repair you excluded.
- **Does not** block or enable payments.

**Recommended SQL (isolated — manual apply only after review; NOT executed in this task):**

```sql
-- From supabase/migrations/202607140002_video_upload_compatibility_status.sql only
alter table public.videos
  add column if not exists mime_type text,
  add column if not exists container text,
  add column if not exists compatibility_status text,
  add column if not exists compatibility_reason text;

create index if not exists videos_compatibility_status_idx
  on public.videos (compatibility_status);
```

**Not included (intentionally):**

- `production-creator-upload-minimal-repair.sql` function/policy sections
- Any statement from `202606100003_verify_and_fix_videos_storage.sql`
- Backfill UPDATEs from `202606120001` / `202606120003`

**If uploads already work and only audit compliance matters:** this DDL is **optional for basic upload success** but **recommended for metadata fidelity and audit PASS**.

---

## 10. Rollback plan (columns + index only)

**Before apply (read-only snapshot):**

```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'videos'
  and column_name in ('mime_type','container','compatibility_status','compatibility_reason')
order by column_name;

select indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename = 'videos'
  and indexname = 'videos_compatibility_status_idx';
```

**Rollback DDL (only if no reliance on stored values — review row counts first):**

```sql
drop index if exists public.videos_compatibility_status_idx;

alter table public.videos
  drop column if exists compatibility_reason,
  drop column if exists compatibility_status,
  drop column if exists container,
  drop column if exists mime_type;
```

**Caveat:** If any rows were inserted **after** repair with non-null compatibility fields, rollback **drops** that metadata. **UNKNOWN** until post-repair row inspection.

---

## 11. If the migration cannot be safely isolated

**Verdict:** `202607140002` **can** be safely isolated — it has no storage, grant, trigger, or policy changes.

**What would *not* be safe to isolate:**

- Full `202606100003` (storage + table policy churn)
- Bundled `production-creator-upload-minimal-repair.sql` when you only want schema columns (mixes DDL with policy/function changes)

**Next investigation if column-only repair is applied but issues remain (do not guess):**

1. Re-run `production-staging-upload-object-audit.sql` Production block — expect `videos_compatibility_columns_present` **PASS**.
2. One test upload on Production; confirm returned `video` row / DB SELECT shows populated `mime_type`, `container`, `compatibility_status`, `compatibility_reason`.
3. If catalog UI should show compatibility status from API, verify whether `GET /api/videos` must extend `FULL_SELECT` (**repo gap**, not fixed by DDL alone).

---

## 12. Plain-English summary

Production’s `videos` table reflects an **older codec-focused schema** (`video_codec`, `audio_codec`, `mobile_compatible`) that matches early 202606 migrations. The app was later updated to also record **four optional text fields** defined in **`202607140002`**, but that migration was **never applied** on Production.

The main upload API **already tolerates** missing columns by removing them from the insert until the row saves. So **missing columns probably do not block uploads today**; they **do** mean compatibility metadata is **not stored** on new rows, audit checks **fail**, and UI logic that prefers `compatibility_status` falls back to codec flags.

The **minimum safe schema fix** is **only** the `ALTER TABLE` + index from `202607140002` — **not** replaying `202606100003` and **not** changing authorization functions or policies in this workstream.

---

**End of report. No repair performed.**