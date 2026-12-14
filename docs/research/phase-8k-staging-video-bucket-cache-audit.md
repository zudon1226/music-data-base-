# Phase 8K — Staging video bucket cache inventory and per-object purge

**Date:** 2026-12-14  
**Project:** Staging `jzlegcbotqfzevtczwhx`  
**Bucket:** `videos` (private)  
**Continues from:** [phase-8j-cdn-purge-and-security-closure.md](./phase-8j-cdn-purge-and-security-closure.md)

---

## Scope confirmation

| Check | Result |
|-------|--------|
| Target project | `jzlegcbotqfzevtczwhx` (staging) |
| Bucket | `videos` |
| Production | Not accessed |
| DB / RLS / object content | Unchanged |

---

## purgeCache API (installed client)

`@supabase/storage-js` (via `@supabase/supabase-js`):

- **Method:** `storage.from(bucket).purgeCache(path)` → `DELETE /cdn/{bucket}/{path}`
- **Auth:** **service_role** JWT required
- **Scope:** Single exact object path only (no wildcard)
- **Options:** `{ transformations: true }` purges transformation variants only (not used here)
- **Success:** `{ message: "success" }`

Automation script: `scripts/phase8k-staging-videos-bucket-cache-audit.mjs`

---

## Inventory

| Metric | Value |
|--------|-------|
| **Object count** | **6** |
| **Listing method** | Recursive `storage.from('videos').list()` with service role |
| **Full paths on disk** | `tmp/phase8k-videos-cache-audit/inventory-paths.json` (local only — **do not commit**) |
| **Public report identifies objects by** | SHA-256 path hash prefix (16 hex chars) |

Object path hashes inventoried:

`54b583642897d4d7`, `0ead3e4b80a59fd5`, `9ba7bbd949e9fe37`, `9e223f25ceec6c01`, `c747a68ae3665bae`, `c7bbdb73a76873b4`

---

## Per-object purge and anonymous verification

| Metric | Count |
|--------|------:|
| **purgeCache success** | **6** |
| **purgeCache failed** | **0** |
| **Anonymous verify pass** (bare + bust, no video leak) | **6** |
| **Anonymous verify failed** | **0** (after retry — see note) |
| **Unresolved** | **0** |

### Verification criteria (each purged object)

- Anon `GET` **bare** `/storage/v1/object/videos/{path}` (no query)
- Anon `GET` **cache-busted** same path
- **Fail** if HTTP 200 with ≥100 KB and `video/*` (especially `cf-cache-status: HIT`)
- **Pass** if denied (typically HTTP 400 JSON, BYPASS)

### Propagation note

First pass on hash `0ead3e4b80a59fd5` still showed bare **200 / HIT / ~1.17 MB** immediately after `purgeCache` success; cache-busted request was already **400 BYPASS**. A **second purge** after ~2.5s cleared the bare edge entry. The audit script now waits 1.5s post-purge and **retries purge + verify** once if bare still leaks.

---

## Stale CDN HIT status

| Question | Answer |
|----------|--------|
| Any stale anon **video** bytes on inventoried objects after final pass? | **No** (6/6 denied on bare URL) |
| Origin authorization (cache-bust / `cacheNonce`) | **PASS** (unchanged) |
| Signed catalog playback | **PASS** (`verify-staging-video-playback-http.mjs`) |

---

## Evidence locations (local)

| File | Contents |
|------|----------|
| `tmp/phase8k-videos-cache-audit/inventory-paths.json` | Full paths + count (sensitive — local only) |
| `tmp/phase8k-videos-cache-audit/per-object-results.json` | Purge + probe per hash |
| `tmp/phase8k-videos-cache-audit/summary.json` | Aggregates |
| `tmp/phase8j-cdn-closure/evidence.json` | Phase 8J single-object before/after |

Console output uses hashes only.

---

## Regression scripts (post–8K run)

| Script | Result |
|--------|--------|
| `scripts/phase8k-staging-videos-bucket-cache-audit.mjs` | **PASS** (exit 0) |
| `scripts/verify-staging-storage-cdn-cache-probe.mjs` | **PASS** |
| `scripts/verify-staging-video-rls-storage.mjs` | **PASS** (`failCount: 0`) |
| `scripts/verify-staging-video-playback-http.mjs` | **PASS** |

---

## Support escalation (still recommended)

Per-object `purgeCache` cleared edge cache for **all 6 known storage objects** on staging. This does **not** replace official guidance on:

- **Bucket-wide** CDN invalidation guarantees
- **TTL** for authenticated object routes
- **Automatic invalidation** when a bucket becomes private

Owner should still submit [phase-8i-supabase-storage-cdn-support-escalation.md](./phase-8i-supabase-storage-cdn-support-escalation.md) via [Supabase Dashboard Support](https://supabase.com/dashboard/support/new) (no ticket filed in automation).

---

## Risks / limits

- **Future uploads** or **objects created after this audit** are not covered; repeat inventory + purge if new files appear.
- **CDN propagation race:** immediate verify after purge can false-fail; script retries once.
- **Hold-video / browser matrix** — still **BLOCKED** (fixtures / manual).
- Objects added to bucket without going through Storage list (none observed) would not appear in inventory.

---

## Boundaries observed

Staging only; no Production, migrations, policy changes, deletes, or content modifications; no secrets in this document; no git commit/push.