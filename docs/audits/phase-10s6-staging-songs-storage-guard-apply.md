# Phase 10S.6 — Staging songs storage guard apply

**Migration:** `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql`  
**SHA256:** `240fd81553184ad1c1f118c4b9edff1e2f11b37dd07490865c06dda28864cd70`  
**Staging:** `jzlegcbotqfzevtczwhx` · **Production:** `aehuszoadgqtbkxsliyy` — **not modified**

**Executed:** 2026-12-17  
**No** commit, push, deploy, or bucket `public` flag changes.

---

## 1. Pre-apply safety

| Check | Result |
|-------|--------|
| Migration file on disk | Read from repo path; SHA256 above |
| `.env.staging.local` host | `jzlegcbotqfzevtczwhx` only |
| CLI target (pre-apply query) | `MDB Staging project (jzlegcbotqfzevtczwhx)` |
| `schema_migrations.version = '202612171030'` | **false** (not previously applied) |
| `songs_bucket_select_guard` present | **false** (pre-apply) |
| `videos_bucket_select_guard` present | **true** (8G prerequisite) |
| Scope vs [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md) | **Match** — `storage.objects` only, four policy replacements |

---

## 2. Apply

| Field | Value |
|-------|--------|
| Method | `npx supabase db query --remote=jzlegcbotqfzevtczwhx --yes -f supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` |
| Exit code | **0** |
| CLI target line | `jzlegcbotqfzevtczwhx` |
| Other migrations | **None** |

---

## 3. Post-apply policy evidence (staging SQL)

Policies present on `storage.objects`:

| policyname | permissive |
|------------|------------|
| `songs_bucket_select_guard` | RESTRICTIVE |
| `app_authenticated_songs_bucket_read_v2` | PERMISSIVE |
| `app_public_bucket_read_v2` | PERMISSIVE (no **`songs`** in qual) |
| `videos_bucket_select_guard` | RESTRICTIVE (unchanged) |

`app_public_bucket_read_v2.qual` (staging):  
`(bucket_id = ANY (ARRAY['covers','albums','producer-beats','ringtone-previews']))`

**Migration history row:** CLI `db query -f` does **not** auto-insert `schema_migrations` (same pattern as [10P](./phase-10p-production-video-policy-migration-result.md)); optional `migration repair` is separate owner ops.

---

## 4. Verification

### 4.1 `npm run verify:staging-songs-rls-storage`

**Result:** `VERIFY_STAGING_SONGS_RLS_STORAGE_FAILS=0`

| Probe | Status |
|-------|--------|
| anon `/object/public/songs/…` | **PASS** (400) |
| anon `/object/songs/…` (origin + cache bust) | **PASS** (400 JSON, object not found) |
| service-role `/object/songs/…` | **PASS** (200 audio) |
| anon `/object/videos/…` | **PASS** (400, unchanged) |

**Note:** Without cache-bust query on origin Storage GET, edge cache could still return **200** for previously public objects ([phase-8j](./../research/phase-8j-cdn-purge-and-security-closure.md)). Verifier updated to use `?mdb10s6=<ts>` + `cache: no-store` (aligned with video RLS script).

### 4.2 ST-3 — `GET /api/audio` (localhost `@3010`, staging identity)

| Field | Result |
|-------|--------|
| `serverProjectRef` | `jzlegcbotqfzevtczwhx` |
| HTTP status | **200** |
| Content | `audio/wav`, **1,764,044** bytes, RIFF valid |

---

## 5. Production untouched

| Check | Result |
|-------|--------|
| Apply command remote | **Only** `jzlegcbotqfzevtczwhx` |
| Production read-only probe | `songs_bucket_select_guard` on Production = **false** |
| Production bucket / policy writes | **None** |

---

## 6. Verdict

| Item | Result |
|------|--------|
| Staging migration apply | **PASS** |
| Storage verifier | **0 FAILS** |
| ST-3 `/api/audio` | **PASS** |
| Production | **Untouched** |

---

## 7. Phase 10S.7 addendum — migration history & cache (read-only)

**Executed:** 2026-12-17 · **No** `migration repair`, SQL re-apply, cache purge, or Production access for writes.

### 7.1 Why history is missing

| Topic | Finding |
|-------|---------|
| Apply path in §2 | `supabase db query … -f <file>` runs arbitrary SQL on the remote DB |
| CLI behavior | **`db query` does not write `supabase_migrations.schema_migrations`** — it is not `db push` / `migration up` ([10P](./phase-10p-production-video-policy-migration-result.md), [8W.28](./../research/phase-8w28-staging-migration-history-audit.md)) |
| DDL on staging | **Live** — `songs_bucket_select_guard` present (10S.6 §3) |
| History row `202612171030` | **`false`** (113 total rows; latest `202612*` = `202612152030`) |
| CLI **3.7.0** `migration list --remote=jzlegcbotqfzevtczwhx` | `local: 202612171030`, **`remote: ""`** (only pending gap) |
| Local `202612*` files | `202612141200`, `202612152030` — **both** on remote history; **`202612171030`** file applied via query only |

**Risk if unrepaired:** `supabase db push` would treat `202612171030` as **pending** and **re-execute** the SQL file (likely idempotent but unnecessary).

### 7.2 `migration repair` — **applied 2026-12-17 (authorized)**

| Field | Value |
|-------|--------|
| Command | `npx supabase migration repair 202612171030 --status applied --remote=jzlegcbotqfzevtczwhx --yes` |
| Exit code | **0** |
| Target | `jzlegcbotqfzevtczwhx` |
| Post-repair row | `version=202612171030`, `name=songs_bucket_storage_select_guard` |
| SQL re-executed | **No** (history-only) |
| `verify:staging-songs-rls-storage` after repair | **0 FAILS** |
| Production | **Not targeted** (repair CLI ref `jzlegcbotqfzevtczwhx` only) |

### 7.2a Former proposal (superseded)

**Supported operation (CLI 3.7.0):** “Repair the **migration history table**” — `--status applied` updates history **only**; it does **not** re-run migration SQL ([8W.28](./../research/phase-8w28-staging-migration-history-audit.md) §6).

**Exact staging-only command (do not run until authorized):**

```bash
cd /path/to/music-data-base-
npx supabase migration repair 202612171030 \
  --status applied \
  --remote=jzlegcbotqfzevtczwhx \
  --yes
```

**Preconditions (operator):**

1. Dashboard / env ref = **`jzlegcbotqfzevtczwhx`** (not `aehuszoadgqtbkxsliyy`).
2. `select exists(… version = '202612171030')` → **false**.
3. `songs_bucket_select_guard` policy → **present** (DDL already applied).

**Expected effect:** One **applied** row for version **`202612171030`**; **no** policy/bucket DDL change. **Do not** use `db push` to “fix” history.

### 7.3 Cache verification (10S.7)

**Verifier** (`scripts/verify-staging-songs-rls-storage.mjs`): direct object GET uses `?mdb10s6=<timestamp>` + `fetch(…, { cache: 'no-store' })`. Public URL probe uses HEAD without bust (both return **400** with/without bust).

| Probe (anon, same catalog path) | No cache-bust | Cache-bust / verifier |
|---------------------------------|---------------|------------------------|
| `/object/songs/{path}` | **200** binary (edge cache) | **400** JSON (origin deny) |
| `/object/public/songs/{path}` | **400** | **400** |

**Limitation:** Legacy CDN entries may still serve bytes on **unchanged** object URLs until TTL/expiry or owner purge ([8J](./../research/phase-8j-cdn-purge-and-security-closure.md)). **RLS/origin deny is confirmed** with cache-bust; **no purge** performed in 10S.7.

### 7.4 Regression (10S.7)

| Check | Result |
|-------|--------|
| `npm run verify:private-media-delivery` | **PASS** (all modules) |
| `npm run verify:staging-songs-rls-storage` | **0 FAILS** |
| ST-3 `GET /api/audio` | **200**, **1,764,044** bytes, RIFF `52 49 46 46` |
| Anon videos direct | **PASS** (denied) |
| Storage policies | **Unchanged** (no SQL in 10S.7) |

---

*End of Phase 10S.6 (includes 10S.7 addendum).*