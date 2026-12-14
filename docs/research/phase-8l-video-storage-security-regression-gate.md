# Phase 8L — Video storage security regression gate

**Date:** 2026-12-14  
**Staging:** `jzlegcbotqfzevtczwhx` · bucket `videos`  
**Builds on:** [phase-8k-staging-video-bucket-cache-audit.md](./phase-8k-staging-video-bucket-cache-audit.md), [phase-8j-cdn-purge-and-security-closure.md](./phase-8j-cdn-purge-and-security-closure.md), [phase-8i-video-cdn-remediation.md](./phase-8i-video-cdn-remediation.md)

---

## Overall status

**PASS** — staging security gate exit **0** (bucket anon denial 6/6, RLS **PASS**, signed playback **PASS**).

Browser playback: **BLOCKED** (not run; HTTP probes only).

Supabase Support ticket: **not submitted** (unchanged from Phase 8J).

---

## Upload paths inspected (no new regressions)

| Path | Creates `videos` object | Staging `video_url` persistence | Notes |
|------|-------------------------|----------------------------------|--------|
| `app/api/video-upload/route.ts` | Signed/direct upload | Empty via `buildPersistedVideoUrlForUpload` | Metadata save rejects new public URLs |
| `app/api/upload-video/route.ts` | Server upload | Same | Legacy route |
| `lib/desktop-video-upload-runner.ts` | Desktop transfer | Same | Completion payload |
| `lib/desktop-video-upload-completion.ts` | Metadata POST | Same | |
| `lib/supabase-storage-upload.ts` | N/A (URL helpers) | Staging → `""`, prod → public shape | |
| `lib/canonical-video.ts` | N/A | No staging synthesis from `storage_path` alone | Legacy `video_url` still honored |
| `app/api/videos/[id]/playback/route.ts` | N/A | Signed playback | Staging-only enablement |
| `app/api/videos/repair-urls/route.ts` | N/A | No-op on staging | Does not rewrite DB |
| Songs / covers / podcasts / ringtones | Other buckets | Unchanged | Out of scope |

**Regressions fixed in 8L:** None required; upload policy from 8I confirmed.

---

## Security properties verified

1. Staging project ref guard (`jzlegcbotqfzevtczwhx` only).
2. Full bucket inventory (nested `list()`).
3. Delta vs prior inventory file (8K/8L evidence).
4. Per-object `purgeCache(exactPath)` — API success **not** sufficient; anon HTTP must deny.
5. Bare + cache-busted anon `GET` — fail gate on video byte leak (≥100 KB + `video/*` or large `HIT`).
6. `verify-staging-video-rls-storage.mjs` — origin RLS probes.
7. `verify-staging-video-playback-http.mjs` — signed catalog playback.
8. `verify-staging-storage-cdn-cache-probe.mjs` — catalog probe object.
9. `lib/video-private-bucket-policy.test.mjs` — persistence / synthesis policy.

---

## Regression gate implementation

| Artifact | Role |
|----------|------|
| `lib/staging-video-storage-security-gate.mjs` | Shared inventory, purge, anon probe, evaluation |
| `scripts/verify-staging-video-storage-security-gate.mjs` | **Primary gate** — orchestrator + subprocess checks |
| `scripts/phase8k-staging-videos-bucket-cache-audit.mjs` | Thin wrapper (8K compatibility) |
| `lib/staging-video-storage-security-gate.test.mjs` | Mocked unit tests |

### Rerun commands

```bash
npm run verify:staging-video-security-gate
# or
node scripts/verify-staging-video-storage-security-gate.mjs
```

Focused unit tests only:

```bash
node lib/staging-video-storage-security-gate.test.mjs
node lib/video-private-bucket-policy.test.mjs
```

**Safe after each new staging upload:** Yes — run the gate; new objects appear in `inventoryDelta.addedHashes`, receive `purgeCache`, and anon denial checks.

---

## Tests added

`lib/staging-video-storage-security-gate.test.mjs` covers:

- Anonymous video byte leak detection (bare / bust).
- Purge failure → gate fail.
- Successful purge + anon denial.
- Bare URL video leak / cache-bust leak.
- Inventory delta (new objects).
- Nested `list()` traversal.
- Empty bucket.
- Missing credentials / wrong project ref.
- Mocked bucket audit fail on leak.

---

## Latest gate run (inventory + purge)

| Metric | Value |
|--------|------:|
| Objects inventoried | **6** |
| `purgeCache` success | **6** |
| Anon denial verified | **6** |
| Failed / unresolved | **0** |
| New since prior inventory | **0** |
| Stale CDN HIT (post-check) | **0** |

Sanitized console output only; full paths in `tmp/phase8l-video-storage-security-gate/inventory-paths.json` (local, do not commit).

---

## Subprocess results (same run)

| Step | Exit | Result |
|------|-----:|--------|
| `bucket_inventory_purge_anon_deny` | 0 | **PASS** |
| `policy_unit` | 0 | **PASS** |
| `storage_rls` | 0 | **PASS** |
| `signed_playback_http` | 0 | **PASS** |
| `cdn_cache_probe` | 0 | **PASS** |
| `playback_regression_unit` | 0 | **PASS** (bundle scan skipped without dev server) |

---

## Tooling

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | **PASS** |
| ESLint (8L changed scripts/lib) | **PASS** |

---

## Evidence paths (local)

- `tmp/phase8l-video-storage-security-gate/gate-run.json` — full step manifest
- `tmp/phase8l-video-storage-security-gate/summary.json` — bucket totals
- `tmp/phase8l-video-storage-security-gate/per-object-results.json` — probes by path hash
- `tmp/phase8l-video-storage-security-gate/inventory-paths.json` — full paths (sensitive)
- `tmp/phase8k-videos-cache-audit/` — 8K-compatible mirror when using 8K script

---

## Remaining blockers

| Item | Status |
|------|--------|
| Supabase Support TTL / bucket-wide invalidation policy | **BLOCKED** — owner submission |
| Browser manual staging playback | **BLOCKED** |
| Hold-video playback matrix | **BLOCKED** (fixtures) |
| Bundle scan in playback regression | **BLOCKED** unless `next dev` running (skipped in gate via `VERIFY_VIDEO_PLAYBACK_SKIP_BUNDLE`) |

---

## Next operational action

After **each new video upload to staging `videos`**, run:

`npm run verify:staging-video-security-gate`

If `inventoryDelta.addedCount` > 0 and anon checks pass, CDN exposure for new objects is cleared. Optionally file the Phase 8I support escalation for platform-level TTL documentation before Production privatization.

---

## Boundaries

Staging only; no Production, migrations, policy changes, object mutations, commits, or secrets in reports.