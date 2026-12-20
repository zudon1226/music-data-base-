# Upload-critical migration verification (Phase 2 prep)

**Purpose:** Verify whether the **nine** upload-critical migrations from `production-staging-upload-audit-queries.md` §1.2 are recorded in `supabase_migrations.schema_migrations` on **Production** and **Staging**.

**Context (your migration-history audit):**

| Environment | Project ref | `schema_migrations` row count |
|-------------|-------------|-------------------------------|
| Production | `aehuszoadgqtbkxsliyy` | **13** |
| Staging | `jzlegcbotqfzevtczwhx` | **110** |
| Difference | — | **97** |

The **97-record gap does not mean 97 repo files are missing on Production.** Production may have been migrated via dashboard SQL, squashed history, older CLI conventions, or a partial track. Use **§1.2 checklist** plus **§1.1 full list** (in `production-staging-upload-audit-queries.md`) to interpret reality—not the count alone.

**Repository baseline:** `supabase/migrations/` on `main` contains **98** SQL files. All nine critical versions below map to **exactly one** file each (verified in repo; no duplicate prefix).

**Safety:** This document is preparation only. **Do not** apply migrations from this file. **Do not** change beta payment, purchase, subscription, or payout locks.

---

## 1. Nine upload-critical versions (from audit §1.2)

These are the **version prefixes** (filename stem before the first `_`) referenced in the audit.

| # | Version (prefix) | Repository filename | Upload role (summary) |
|---|------------------|---------------------|------------------------|
| 1 | `202606100003` | `202606100003_verify_and_fix_videos_storage.sql` | `videos` bucket + storage policies + `public.videos` baseline |
| 2 | `202606100005` | `202606100005_fix_songs_videos_rls_insert.sql` | Songs/videos `user_id` + insert RLS (may be superseded by later `owners_insert`) |
| 3 | `202607140002` | `202607140002_video_upload_compatibility_status.sql` | Video compatibility columns (`compatibility_status`, etc.) |
| 4 | `202607150001` | `202607150001_founding_onboarding.sql` | `founding_members` onboarding table/foundation |
| 5 | `202607150002` | `202607150002_harden_founding_members_rls.sql` | Founding members RLS hardening |
| 6 | `202607150003` | `202607150003_align_founding_rls_verification.sql` | Founding RLS alignment / verification |
| 7 | `202609091001` | `202609091001_align_creator_rls_with_account_roles.sql` | `can_upload_creator_content`, `owners_insert` on songs/videos |
| 8 | `202609101002` | `202609101002_legal_acceptances.sql` | `legal_acceptances` table (creator_upload gate data) |
| 9 | `202609191200` | `202609191200_require_approved_creator_upload.sql` | **Replaces** `can_upload_creator_content` to require **approved** founding member |

**Apply order in repository:** Rows 1–6 precede 7–9. **`202609191200` must apply after `202609091001`** (same function name). **`202609101002` is independent** but required for API legal gate.

**Not in the nine (but often required for full upload path):** Earlier songs bucket / storage hardening (`202606080007`, `202607140004`, `202607140005`, etc.). A PASS on all nine **does not** guarantee every storage boundary policy exists—follow audit §5–§7 after this checklist.

---

## 2. Does audit §1.2 SQL match repository version format?

**Repository convention:** Almost all migrations use a **12-digit** prefix `YYYYMMDDHHMMSS` (e.g. `202609091001`). One repo file uses **14 digits:** `20260623025837_verify_reuploaded_video_codec_metadata.sql` (not one of the nine).

**Supabase `schema_migrations.version` (typical):** The `version` column stores that numeric prefix; `name` stores the descriptive suffix (e.g. `align_creator_rls_with_account_roles`). Staging with **110** rows is consistent with a near-complete CLI history. Production with **13** rows suggests a **different or incomplete history table snapshot**—versions may still be numeric, or `name` may not match repo filenames.

**Audit §1.2 join:**

```sql
on m.version::text like e.version || '%'
```

| Aspect | Verdict |
|--------|--------|
| Matches all **nine** repo files (unique 12-char prefix each) | **Yes** |
| Risk of duplicate expected rows (multiple `m` per `e`) | **Low** for these nine (one file per prefix in repo) |
| Risk of false positive (another version starts with same prefix) | **Low** among repo files; none share these prefixes |
| Risk of false negative on Production | **Higher** if Production `version` values are **not** the repo timestamp (manual SQL, legacy tracker) — run §1.1 and compare raw `version` / `name` |
| 14-digit versions in history | **N/A** to the nine; use **exact** match if you add other migrations to the checklist |

**Recommendation:** Use the **primary query** below (`matched` via exact `version::text = expected_version`). It is stricter and matches how Supabase CLI records these nine files. Keep the audit’s **prefix `LIKE`** as an alternate if §1.1 shows extra suffix digits on `version`.

---

## 3. SQL to run manually

Run in **Supabase Dashboard → SQL Editor**.  
**Production** and **Staging** use the **same SQL**; only switch the selected project.

### 3.1 Primary — exact version match (recommended)

```sql
-- READ-ONLY — Upload-critical migrations (exact version match)
-- Run on Production (aehuszoadgqtbkxsliyy), then Staging (jzlegcbotqfzevtczwhx)
with expected(expected_version, repo_hint) as (
  values
    ('202606100003', 'verify_and_fix_videos_storage'),
    ('202606100005', 'fix_songs_videos_rls_insert'),
    ('202607140002', 'video_upload_compatibility_status'),
    ('202607150001', 'founding_onboarding'),
    ('202607150002', 'harden_founding_members_rls'),
    ('202607150003', 'align_founding_rls_verification'),
    ('202609091001', 'align_creator_rls_with_account_roles'),
    ('202609101002', 'legal_acceptances'),
    ('202609191200', 'require_approved_creator_upload')
)
select
  e.expected_version,
  e.repo_hint,
  (m.version is not null) as applied,
  m.version::text as matched_version,
  m.name as matched_name
from expected e
left join supabase_migrations.schema_migrations m
  on m.version::text = e.expected_version
order by e.expected_version;
```

### 3.2 Alternate — audit §1.2 prefix match (same as `production-staging-upload-audit-queries.md`)

Use if §1.1 shows `version` values that **start with** the expected prefix but are not exactly 12 digits.

```sql
-- READ-ONLY — Upload-critical migrations (prefix match — audit §1.2)
-- Run on Production, then Staging
with expected(version) as (
  values
    ('202606100003'),
    ('202606100005'),
    ('202607140002'),
    ('202607150001'),
    ('202607150002'),
    ('202607150003'),
    ('202609091001'),
    ('202609101002'),
    ('202609191200')
)
select
  e.version as expected_version_prefix,
  exists (
    select 1
    from supabase_migrations.schema_migrations m
    where m.version::text like e.version || '%'
  ) as applied,
  (
    select m.version::text
    from supabase_migrations.schema_migrations m
    where m.version::text like e.version || '%'
    order by m.version
    limit 1
  ) as matched_version,
  (
    select m.name
    from supabase_migrations.schema_migrations m
    where m.version::text like e.version || '%'
    order by m.version
    limit 1
  ) as matched_name
from expected e
order by e.version;
```

### 3.3 Companion — full history export (required when any row FAILs)

From `production-staging-upload-audit-queries.md` §1.1:

```sql
-- READ-ONLY — Full migration history (run on Production, then Staging)
select
  version,
  name,
  statements is not null as has_statements
from supabase_migrations.schema_migrations
order by version;
```

### 3.4 Companion — checklist summary row

```sql
-- READ-ONLY — Count how many of the nine exact versions are present
with expected(expected_version) as (
  values
    ('202606100003'),
    ('202606100005'),
    ('202607140002'),
    ('202607150001'),
    ('202607150002'),
    ('202607150003'),
    ('202609091001'),
    ('202609101002'),
    ('202609191200')
)
select
  count(*) filter (where m.version is not null)::int as upload_critical_applied,
  count(*)::int as upload_critical_total,
  (count(*) filter (where m.version is not null) = count(*)) as all_nine_present
from expected e
left join supabase_migrations.schema_migrations m
  on m.version::text = e.expected_version;
```

---

## 4. Expected result format

### 3.1 / 3.2 detail query

**9 rows**, sorted by `expected_version` / `expected_version_prefix`.

| Column | Meaning |
|--------|---------|
| `expected_version` | Repo prefix; should match `matched_version` when applied |
| `repo_hint` | Human-readable suffix (not authoritative; `name` in DB may differ) |
| `applied` | `true` if a history row matched |
| `matched_version` | `version` from `schema_migrations` (null if FAIL) |
| `matched_name` | `name` from `schema_migrations` (null if FAIL) |

### 3.4 summary query

One row:

| Column | PASS |
|--------|------|
| `upload_critical_applied` | **9** |
| `upload_critical_total` | **9** |
| `all_nine_present` | **true** |

---

## 5. How to interpret PASS, FAIL, and unexpected results

### PASS (environment)

- All **nine** rows show `applied = true`.
- `matched_version` equals `expected_version` for each row (exact query).
- **Staging:** PASS here is necessary but not sufficient for Production go-live.

### FAIL (environment)

- One or more rows with `applied = false`, `matched_version` null.
- **Production FAIL + Staging PASS:** Strong signal those migrations are **candidates for human review** before creator uploads on Production—not automatic apply.
- **Production FAIL on `202609101002`:** Legal gate needs table; expect API **403** on creator agreement until fixed.
- **Production FAIL on `202609091001` / `202609191200`:** RLS / `can_upload_creator_content` may be missing or wrong generation (only 091001 without 191200 = founding approval not enforced).

### Unexpected results

| Observation | Likely meaning | Action |
|-------------|----------------|--------|
| `applied = true` but `name` does not resemble `repo_hint` | Same `version`, different label, or renamed migration | Compare §3.3 export; confirm SQL body offline if unsure |
| `applied = true` but object missing in DB (table/function) | History row without successful apply, or manual DDL revert | Run audit §4 / §8 object checks—not history alone |
| All nine FAIL on Production but §1.1 shows **13** other versions | Production history **not aligned** to repo timestamps | Inspect §1.1 `version` format; objects may exist via dashboard SQL without these version ids |
| Prefix query PASS, exact query FAIL | `version` stored with extra digits | Trust prefix match; document actual `matched_version` |
| Staging `110` rows but nine FAIL | Unlikely; recheck project ref in dashboard | Confirm you are on `jzlegcbotqfzevtczwhx` |
| Production `13` rows, many nine FAIL | Consistent with **large drift** vs repo | Full §1.1 diff vs `supabase/migrations/`; do not equate to “97 migrations to apply” |

---

## 6. Discrepancies and limitations

1. **Count mismatch (13 vs 110 vs 98 repo files):** The checklist tests **nine** upload-critical versions only—not full parity.
2. **`statements` column:** §1.1 `has_statements` may vary by Supabase version; irrelevant to PASS/FAIL on `version`.
3. **`202609091001` + `202609191200`:** Both redefine `can_upload_creator_content`; Production must have **191200** for current repo upload rules (founding approval).
4. **Squashing / out-of-band DDL:** Production schema might partially match staging while history does not.
5. **Alternate SQL:** Original §1.2 `LEFT JOIN` without `EXISTS` can duplicate rows if multiple history entries share a prefix; the alternate query in §3.2 avoids that.
6. **Phase 2 scope:** This file does **not** approve applying migrations—only **verification** preparation.

---

## 7. Suggested manual workflow

1. Run **§3.4** on **Production** → note `upload_critical_applied` / `all_nine_present`.
2. Run **§3.1** on **Production** → list FAIL rows.
3. If any FAIL, run **§3.3** on **Production** → map the **13** versions to repo filenames offline.
4. Repeat **§3.4** + **§3.1** on **Staging** (expect **9/9** if staging is the reference track).
5. Continue with `production-staging-upload-audit-queries.md` §4–§8 on **Production** for live objects.

---

## Related documents

- `docs/audits/production-staging-upload-audit-queries.md` — §1.1, §1.2, full audit SQL
- `docs/audits/production-upload-readiness-final.md` — P0/P1 context and **BLOCKED** verdict
- `supabase/migrations/` — source filenames for all versions