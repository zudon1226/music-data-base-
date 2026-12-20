# Phase 10B — Deep staging / Production database parity (read-only)

**Executed (UTC):** 2026-12-16T07:00:00Z  
**Code reference:** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (`f2244cd`)  
**Staging Supabase:** `jzlegcbotqfzevtczwhx`  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Aligned Preview (10A):** https://music-data-base-13tue01i1-zudon1226-5137s-projects.vercel.app  

**Legend:** **MATCH** | **DIFFERENT** | **INTENTIONAL** | **UNRESOLVED** | **NOT_VERIFIED** | **OBSOLETE**

**Method:** `npx supabase migration list --remote=<ref>`; `npx supabase db query --remote=<ref> --read-only` (fingerprints + targeted probes); HTTP beta-lock probes. **No** migrations, DDL, DML, repair, sync, or config changes. **No** credentials or secret values in this report.

---

## Executive summary

| Area | Verdict |
|------|---------|
| Migration **history** parity | **DIFFERENT** — staging `schema_migrations` **113** rows; Production **14** rows (format/ops drift, not “14 migrations applied”) |
| Migration **tail** (repo `202612*`) | **DIFFERENT** — staging has **`202612152030`** history; Production has **`20261210022218`** only; **`202612141200`** on staging, not in Production history |
| **Launch-required** tables (60) | **DIFFERENT** — all **59** present on both; **`platform_errors`** **MISSING** on Production (`information_schema` + direct `SELECT`); staging has table |
| **Video RLS / storage (202612141200)** | **UNRESOLVED** — staging policies applied; Production still on **`public_catalog_read`**; missing **`videos_bucket_select_guard`** |
| **Support tickets RLS (202612152030)** | **MATCH** (live policies) — both envs have `owners_*` + `platform_admin_full_access`; Production **lacks** history row |
| **Profile privilege (202610272000)** | **MATCH** (enforcement) — `prevent_client_profile_privilege_change` trigger on **both**; history on staging only (consistent with [8W.70](../../../music-data-base-/docs/audits/phase-8w70-production-privilege-parity-scoring.md)) |
| Full-schema fingerprint | **DIFFERENT** — legacy Production tables/buckets; staging-only catalog tables; column counts differ on core commerce tables |
| Public-beta HTTP locks | **MATCH** (marketplace flags); **INTENTIONAL** payment mode divergence |
| Staging as Production DB RC | **NO** |

---

## 1. Migration history comparison

### 1.1 Sources

| Source | Staging | Production |
|--------|---------|------------|
| CLI `migration list --output-format json` | **113** parsed rows; **99** local↔remote version matches @ `f2244cd` (99 local SQL files) | **101** CLI rows; **~6** local↔remote string matches (known CLI under-reporting) |
| Live `supabase_migrations.schema_migrations` (read-only SQL) | **113** versions | **14** versions |

Production’s **14** database history rows are a **subset** with **legacy naming** (e.g. `202607160001_ringtone_platform_foundation`). Do **not** infer Production schema equals “14 migrations.”

### 1.2 Highest remote version (CLI + DB)

| Environment | Max `version` (DB) | Notes |
|-------------|-------------------|--------|
| Staging | **`202612152030`** | Remote-only vs repo @ `f2244cd` (file only on WIP clone) |
| Production | **`20261210022218`** | Name: `add_video_compatibility_metadata_columns` |

### 1.3 Staging remote-only (no local file @ `f2244cd`)

| Version | Classification | Impact if treated as repo truth |
|---------|----------------|----------------------------------|
| `202606050003` | **OBSOLETE** / staging ops | History-only; no repo file; **no CLI push** |
| `202610211200` … `202611151430` (11 ids) | **OBSOLETE** / staging-only | SQL Editor / removed files / branch experiments per [8W.32](../../../music-data-base-/docs/research/phase-8w32-full-staging-migration-alignment-audit.md) |
| **`202612152030`** | **INTENTIONAL** on staging | Support-ticket RLS reconcile (see §3.2); **not** in `f2244cd` tree |

### 1.4 Production remote-only (no local file or version skew)

| Version | `name` (DB) | Classification | Impact |
|---------|-------------|----------------|--------|
| **`20260623025806`** | `verify_reuploaded_video_codec_metadata` | **DIFFERENT** timestamp vs repo `20260623025837` | Likely same intent, different apply path |
| `202607160001` … `202607160005` | `*_ringtone_*` | **OBSOLETE** naming | Ringtone DDL in repo under numeric-only ids; enforcement via later migrations |
| `202607210001` | `media_downloads_vault_sync` | **NOT_VERIFIED** vs repo file | History label only |
| **`20261210022218`** | `add_video_compatibility_metadata_columns` | **UNRESOLVED** | Production-only history; **column probe suggests DDL present on both** (see §3.3) |

### 1.5 Repo migrations @ `f2244cd` not in Production `schema_migrations`

**93+** local files show empty `remote` in CLI for Production — **history gap**, not proof DDL absent. Cross-check enforcement per migration class (privilege, video, support) below.

---

## 2. Investigation: `202612141200` (video catalog RLS + storage guard)

**Local file @ `f2244cd`:** `202612141200_video_catalog_rls_and_storage_guard.sql`

| Check | Staging | Production |
|-------|---------|------------|
| History row `202612141200` | **Present** | **Absent** (CLI `remote` empty) |
| `videos_anon_read_clear_catalog` | **Present** | **Absent** |
| `videos_authenticated_read_catalog_and_own` | **Present** | **Absent** |
| `public_catalog_read` on `videos` | **Absent** (replaced) | **Present** |
| `videos_bucket_select_guard` on `storage.objects` | **Present** | **Absent** |
| `app_authenticated_videos_bucket_read_v2` | **Present** | **Absent** |
| `app_public_bucket_read_v2` (videos removed from anon list) | **Present** (per migration intent) | **Present** (legacy wider behavior risk) |

**Videos column sets:** Both have `moderation_state`, compatibility columns (`video_codec`, `mobile_compatible`, etc.). Staging **32** columns; Production **36** (extra legacy `creator`, `cover_url`, `producer_name`, …).

**Classification:** **UNRESOLVED security / parity gap** — Production has **not** received the **8G** video catalog + **videos bucket restrictive guard** bundle reflected in staging, despite shared compatibility metadata.

**Impact:** Anonymous / cross-user **video catalog and storage** posture may **differ** from staging and from repo @ `f2244cd`. **Do not** assume staging video security proofs apply to Production without apply + re-probe.

---

## 3. Investigation: `202612152030` (support tickets reconcile)

**Repo file:** `202612152030_reconcile_support_tickets_authenticated_access.sql` — **not** in `f2244cd` worktree; exists on WIP clone only.

| Check | Staging | Production |
|-------|---------|------------|
| History `202612152030` | **Present** | **Absent** |
| Policies `owners_insert`, `owners_read`, `owners_update`, `platform_admin_full_access` | **Present** | **Present** |
| `information_schema.role_table_grants` for `support_tickets` | **NOT_VERIFIED** (CLI role returned empty) | Same |

**Classification:** **MATCH** on **live RLS policy names**; **DIFFERENT** on **history**. Likely Production received equivalent DDL via `202609131400` + ops or manual alignment (per [8W.27–8W.31](../../../music-data-base-/docs/research/phase-8w31-staging-migration-history-repair-retry.md)).

**Impact:** App support-ticket model **aligned** at policy level. **`db push`** on Production using WIP file would be **idempotent** per migration comments; **history repair** still needed for CLI linearity.

---

## 4. Investigation: `20261210022218` (Production-only history)

| Check | Result |
|-------|--------|
| Staging history | **Absent** |
| Production history | **`20261210022218`** — `add_video_compatibility_metadata_columns` |
| `public.videos` compatibility columns | **Present on both** (codecs, `mobile_compatible`, `mime_type`, `container`, `compatibility_status`, `compatibility_reason`) |

**Classification:** **INTENTIONAL** / **history-only** skew — DDL appears **applied on both**; Production records a **dashboard-named** migration staging never registered.

**Impact:** Low for runtime if columns match; medium for **migration tooling** (staging `db push` might attempt duplicate DDL if a repo file is added later).

---

## 5. Schema comparison (read-only fingerprints)

### 5.1 Database-wide MD5 fingerprints (`public` + `storage` policies)

| Fingerprint | Staging | Production | Match |
|-------------|---------|------------|-------|
| Columns (`public`) | `02817e8f…` | `634ad80a…` | **No** |
| Constraints | `559a9ce3…` | `88f3ee1e…` | **No** |
| Indexes | `5f1a89c1…` | `aa56ffc7…` | **No** |
| RLS enable flags | `5d9e54ff…` | `4588db2a…` | **No** |
| RLS policies (`public` + `storage`) | `017e9564…` | `cc78b95b…` | **No** |
| Functions (`public`) | `374eb883…` | `c23f1ba3…` | **No** |
| Triggers | `null` / empty aggregate | same | **NOT_VERIFIED** |

### 5.2 Table inventory

| Metric | Staging | Production |
|--------|---------|------------|
| `public` base tables | **108** | **112** |
| Launch-required (60) missing | **0** | **`platform_errors`** |

**Staging-only tables (examples):** `apple_catalog_skus`, `apple_payment_events`, `music_catalog_products`, `music_purchase_download_tickets`, `platform_errors`.

**Production-only tables (legacy):** `admins`, `artists`, `artist_submissions`, `favorites`, `follows`, `playlist_songs`, `recent_plays`, `streams`, **`public`** (spurious base table name).

### 5.3 Launch-required column-count deltas

| Table | Staging cols | Production cols | Notes |
|-------|-------------|-----------------|-------|
| `songs` | 34 | 30 | **DIFFERENT** |
| `videos` | 32 | 36 | **DIFFERENT** (legacy cols on Production) |
| `albums` | 24 | 20 | **DIFFERENT** |
| `subscriptions` | 35 | 36 | **DIFFERENT** |
| `sales_cart_items` | 16 | 12 | **DIFFERENT** |
| `purchase_history` | 21 | 17 | **DIFFERENT** |
| `download_vault` | 16 | 10 | **DIFFERENT** |
| **`platform_errors`** | **11** | **0** (relation does not exist) | **UNRESOLVED** |

Launch-table set fingerprint: staging `6a884567…` vs Production `66182962…` — **DIFFERENT**.

### 5.4 `platform_errors` discrepancy

| Probe | Result |
|-------|--------|
| `to_regclass('public.platform_errors')` | Staging **true**; Production **false** |
| `SELECT … FROM public.platform_errors` (CLI read-only) | Staging OK; Production **`42P01` relation does not exist** |
| `GET /api/launch/status` → `platform_errors` | **Both** report **`ok: true`** |

**Classification:** **UNRESOLVED** — HTTP launch gate **does not match** direct SQL on Production. Treat error reporting schema as **NOT_VERIFIED** on Production until owner reconciles (missing table vs false-positive launch check).

### 5.5 Profile privilege (`202610272000`)

| Probe | Staging | Production |
|-------|---------|------------|
| Trigger `prevent_client_profile_privilege_change` on `profiles` | **Yes** | **Yes** |
| History `202610272000` | **Yes** | **No** (per [8W.70](../../../music-data-base-/docs/audits/phase-8w70-production-privilege-parity-scoring.md)) |

**Classification:** Enforcement **MATCH**; history **DIFFERENT** (accepted Production pattern).

---

## 6. Storage buckets and policies

### 6.1 Bucket names and `public` flag (live `storage.buckets`)

| Bucket | Staging `public` | Production `public` | Expected (repo / launch) |
|--------|------------------|---------------------|--------------------------|
| `songs` | **false** | **true** | Launch list expects bucket; privacy **DIFFERENT** |
| `videos` | **false** | **true** | **DIFFERENT** (pairs with §2 video guard gap) |
| `ringtone-*`, `downloads`, `sponsor-assets`, … | Aligned private/public with launch set | Mostly aligned | **MATCH** on named launch buckets |
| Extra buckets | — | `artists`, `audio`, `music` (**public true**) | **OBSOLETE** legacy on Production |
| Staging extras | `avatars`, `mixtapes`, `podcast-*`, `user-media-queues`, `support-attachments` | Partial overlap | **INTENTIONAL** staging feature surface |

**Launch `EXPECTED_STORAGE_BUCKETS` (11):** All **11 names exist** on both (HTTP launch status prior audits). **Privacy / policy text** — **DIFFERENT** (fingerprints §5.1).

### 6.2 Policy parity

Full `pg_policies` fingerprint **DIFFERENT**. Targeted **202612141200** probes in §2. Remaining storage policies: **NOT_VERIFIED** byte-for-byte.

---

## 7. Public-beta security controls (HTTP)

| Signal | Staging Preview (10A URL) | Production |
|--------|---------------------------|------------|
| `serverProjectRef` | `jzlegcbotqfzevtczwhx` | `aehuszoadgqtbkxsliyy` |
| `publicBetaPaidPurchaseLocked` | **true** | **true** |
| `paidCheckoutAvailable` | **false** | **false** |
| `paymentMode` | **`safely-disabled`** | **`live`** |

**Classification:** Marketplace **locks MATCH**; Stripe **paymentMode DIFFERENT** by design (10A staging Preview isolation). Per-env `NEXT_PUBLIC_PUBLIC_BETA_*` values **NOT_VERIFIED** (not read from Vercel).

---

## 8. Migration-by-migration impact assessment (prioritized)

| Version / group | On staging | On Production | Live DDL vs repo | Risk | Owner action |
|-----------------|------------|---------------|-------------------|------|--------------|
| **202612141200** video RLS + storage | History + policies | Policies **not** updated | **Production behind repo** | **High** (video exposure) | Authorized Production apply + verify probes §2 |
| **202612152030** support tickets | History + policies | Policies **match**, no history | **MATCH** | **Low** | Optional history repair; commit file when ready |
| **20261210022218** video metadata | No history | History | Columns **likely MATCH** | **Low** (tooling) | Document Production-only name; avoid duplicate apply |
| **202610272000** profile privilege | History + trigger | Trigger only | **MATCH** enforcement | **Low** | Optional history repair (8W.70) |
| Staging remote-only 13 + `202606050003` | History only | N/A | N/A | **Low** on Production | Treat as staging baggage |
| Production legacy tables/buckets | N/A | Present | **OBSOLETE** | **Medium** (confusion, wider ACLs) | Do not copy to staging; eventual retirement plan |
| **`platform_errors`** (repo migrations) | Table present | **Missing** | **UNRESOLVED** | **Medium** (error reporting) | Apply missing migration or fix launch false-positive |

---

## 9. Remaining blockers

1. **Production video security bundle (`202612141200`)** — **UNRESOLVED** vs staging and `f2244cd` repo.  
2. **`platform_errors` on Production** — missing relation vs launch **Ready** — **UNRESOLVED**.  
3. **Migration history linearity** — Production **14** vs staging **113** vs repo **99** — blocks naive `db push` / automated parity.  
4. **Commerce table column drift** — songs/videos/cart/vault — **NOT_VERIFIED** row-level impact; needs targeted DDL diff or app contract tests.  
5. **Full RLS / grant byte parity** — fingerprints differ; only spot checks performed.  
6. **Staging not Production RC** — unchanged; code @ `f2244cd` on Preview (10A) does **not** imply DB parity.

---

## 10. Safety confirmation

- Read-only Supabase CLI queries only (`--read-only`).  
- No migrations, repair, `db push`, or data sync.  
- No commits, pushes, or deployments.  
- Worktree WIP preserved.

---

## 11. Related documents

- [staging-production-parity-audit.md](./staging-production-parity-audit.md) — updated §3–§4 summary  
- [phase-10a-production-code-staging-preview-alignment.md](./phase-10a-production-code-staging-preview-alignment.md) — Preview @ `f2244cd`  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md) — §2 / §9 touchpoints  