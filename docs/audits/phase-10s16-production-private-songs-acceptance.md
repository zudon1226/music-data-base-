# Phase 10S.16 — Production private songs acceptance completion

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Continues:** [10S.15](./phase-10s15-production-songs-private-bucket-transition.md) (**PARTIAL PASS**)  
**Executed:** 2026-12-17  
**Constraint:** `storage.buckets.songs.public` remains **`false`** — not modified.

---

## 1. Operator environment (no secrets displayed)

| Source | Present | Metadata |
|--------|---------|----------|
| `music-data-base-clone/.env.local` | **Yes** | URL host ref **`aehuszoadgqtbkxsliyy`**; anon + service JWT **`jwtRef=aehuszoadgqtbkxsliyy`**; **`synthetic: true`** (not valid for Storage HTTP) |
| `MDB_PRODUCTION_*` shell variables | **No** | Unset in operator shell |
| `.env.production.local` | **No** | Not on disk |
| `npx vercel env pull` (Production) | Attempted | Supabase keys written as **`[SENSITIVE]`** placeholders — not usable for HTTP probes |
| Repo `music-data-base-/.env.local` | **Yes** | **`VERCEL_OIDC_TOKEN` only** (no Supabase keys) |

**Service-role JWT validation (metadata):** When set from clone `.env.local`, `jwtRole=service_role` and `jwtRef=aehuszoadgqtbkxsliyy` — **correct project**, **invalid signature** (synthetic test material).

**Privileged operator path that worked:** Supabase CLI authenticated to **`aehuszoadgqtbkxsliyy`** (same linked target as `db query` / `storage`).

---

## 2. Verification runs

### 2.1 `npm run verify:production-songs-bucket-transition`

With `EXPECT_SONGS_BUCKET_PRIVATE=true` and `PRODUCTION_RESOLVE_PATH_VIA_REST=true`, **REST path resolution fails** under synthetic service key → storage matrix **NOT_VERIFIED** in default npm path.

### 2.2 Operator wrapper (10S.16)

```bash
node scripts/run-verify-production-songs-bucket-transition.mjs
```

- Loads clone `.env.local` + `MDB_PRODUCTION_*` (if set).  
- Resolves catalog `storage_path` via **read-only SQL** (value not logged).  
- Runs transition assessors with `EXPECT_SONGS_BUCKET_PRIVATE=true`.

| Row id | Result | Detail |
|--------|--------|--------|
| `anon-public-songs-head` | **PASS** | **400**, `cf-cache-status: **DYNAMIC**` |
| `anon-object-songs-head-cache-bust` | **PASS** | **400**, **DYNAMIC** |
| `anon-object-songs-get-cache-bust` | **PASS** | **400**, **BYPASS** (not audio) |
| `service-role-songs-object` (HTTP) | **NOT_VERIFIED** | Synthetic service key — use **`MDB_PRODUCTION_SERVICE_ROLE_KEY`** or CLI |
| `production-api-audio-clear-song` | **PASS** | **200**, **3,526,784** bytes, ID3 valid |
| `authenticated-owner-object` | **NOT_VERIFIED** | No `VERIFY_OWNER_ACCESS_TOKEN` |
| `marketplace-sales-download-get` | **NOT_VERIFIED** | No owner token |
| `producer-beat-regression` | **NOT_VERIFIED** | No beat fixture (by design) |
| `videos-policy-regression` | **NOT_VERIFIED** | No clear video row (by design) |

`PRODUCTION_SONGS_BUCKET_TRANSITION_FAILS=0`

### 2.3 Service-role Storage download (supplemental)

| Method | Result |
|--------|--------|
| HTTP `Authorization: Bearer <service_role>` with local env | **Not valid** (synthetic JWT) |
| **`npx supabase storage cp`** `ss:///songs/…` → local temp, `--remote=aehuszoadgqtbkxsliyy` | **PASS** — **3,526,784** bytes, **ID3** magic (catalog object; path not recorded in this audit) |

This confirms **privileged** Production Storage read on the private `songs` bucket, aligned with `/api/audio` service-role delivery on Vercel.

---

## 3. CDN (no purge)

| Probe | Status | `cf-cache-status` | Audio body? |
|-------|--------|-------------------|-------------|
| Anon **GET** `/object/songs/…` cache-bust | **400** | **BYPASS** | **No** |
| Anon **GET** plain (post-10S.15 check) | **400** | **BYPASS** | **No** |

**No** anon **HIT** returning audio at verification time. If **HIT** + `audio/*` appears later, classify as **stale edge** per [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md); purge remains a **separate** approval.

---

## 4. Bucket & policy sanity (read-only)

| Check | Value |
|-------|--------|
| `songs.public` | **`false`** |
| Guards + `202612171030` | Unchanged ([10S.13](./phase-10s13-production-migration-history-reconciliation.md)) |

---

## 5. Acceptance criteria map

| Requirement | Status |
|-------------|--------|
| Anon public songs URL denied | **PASS** |
| Anon direct GET/HEAD denied (origin) | **PASS** |
| Service-role download succeeds | **PASS** (CLI + `/api/audio`); HTTP header probe **NOT_VERIFIED** without real `MDB_PRODUCTION_SERVICE_ROLE_KEY` |
| `/api/audio` valid MP3 | **PASS** |
| Owner optional probes | **NOT_VERIFIED** (no session) |
| Beat/video invented tests | **Skipped** |
| CDN stale audio | **None observed** |
| Log hygiene | **PASS** |

---

## 6. To reach full PASS on HTTP service-role row

Export non-synthetic Production credentials in the operator shell (never commit):

```bash
export MDB_PRODUCTION_SUPABASE_URL='https://aehuszoadgqtbkxsliyy.supabase.co'
export MDB_PRODUCTION_SUPABASE_ANON_KEY='…'
export MDB_PRODUCTION_SERVICE_ROLE_KEY='…'
node scripts/run-verify-production-songs-bucket-transition.mjs
```

Optional: `VERIFY_OWNER_ACCESS_TOKEN` for owner folder + `GET /api/sales/download`.

---

## 7. Verdict

| Overall | **PARTIAL PASS** |
|---------|------------------|
| Private bucket + anon deny + catalog playback | **PASS** |
| HTTP service-role row in npm verifier | **NOT_VERIFIED** (synthetic local key); **mitigated** by CLI + live `/api/audio` |
| Owner marketplace / Storage folder | **NOT_VERIFIED** |

### Recommended next

- Owner exports real **`MDB_PRODUCTION_SERVICE_ROLE_KEY`** once in secure shell → re-run wrapper for **FAIL=0** on HTTP service-role row.  
- Optional owner token for M1/sales/folder probes.  
- Video private-bucket track ([10S.10](./phase-10s10-production-video-acceptance-preparation.md)) when catalog exists.

---

## 8. Artifacts (WIP preserved)

| File | Purpose |
|------|---------|
| `scripts/run-verify-production-songs-bucket-transition.mjs` | Operator env metadata + SQL path handoff |
| `lib/verify-production-songs-bucket-transition.mjs` | Synthetic service-key → **NOT_VERIFIED** (not **FAIL**) |

No commit, push, deploy, bucket change, CDN purge, or fixture creation in 10S.16.

---

*End of Phase 10S.16.*