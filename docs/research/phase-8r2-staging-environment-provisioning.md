# Phase 8R.2 — Staging environment provisioning and gate run

**Date:** 2025-12-14  
**Main checkout:** `music-data-base-/`  
**Staging project ref:** `jzlegcbotqfzevtczwhx`

---

## 1. Checkout inspection

| Location | `.env.staging.local` | Staging ref validated |
|----------|----------------------|------------------------|
| `music-data-base-/` (before) | Absent | — |
| `music-data-base-clone/` (parent) | Present | **Yes** — URL ref exactly `jzlegcbotqfzevtczwhx`; no Production ref; anon + service role keys present (values not recorded) |
| Parent file mode | — | **600** |

No Production `.env.local` was copied.

---

## 2. Provisioning (main checkout)

| Step | Result |
|------|--------|
| Conflict check (existing main file) | **None** — file did not exist |
| Copy parent → `music-data-base-/.env.staging.local` | **Success** (`cp -a`, mode **600**) |
| Parent file | **Unchanged** |
| Git ignore | Added `.env.staging.local` to `.gitignore` (line 5) |
| `git check-ignore .env.staging.local` | **Ignored** |
| `git status` for env file | **Not listed** (ignored) |
| `.gitignore` | **Modified** (` M .gitignore`) — unrelated to secrets; do not commit env file |

Main-checkout gate loader reads this file from the app root only.

---

## 3. Staging gate run

**Command (from `music-data-base-/`):**

```text
npm run verify:staging-video-security-gate
Exit code: 1
```

### Project-ref validation

Loaded from main-checkout `.env.staging.local`; bucket audit and manifests record:

```text
projectRef: jzlegcbotqfzevtczwhx
```

(`assertStagingGateTarget` passed — gate proceeded to inventory/purge/anon probes.)

### Bucket security core (Phase 8L audit)

| Metric | Value |
|--------|------:|
| Video object inventory count | **6** |
| Inventory delta (vs prior empty baseline in gate tmp) | **+6** new objects (hashes only in evidence) |
| Cache purge success | **6** |
| Cache purge failed | **0** |
| Unresolved purge | **0** |
| Anonymous verify failed (byte leak) | **0** |
| Stale CDN hits | **0** |
| Objects with failed anon verify | **0** |

**Per-object anonymous probes (6/6):** each object `pathHash` in evidence — **bare** URL HTTP **400** (non-video JSON body, ~88 bytes, `cf-cache-status: BYPASS`); **cache-busted** URL HTTP **400** (same pattern). Treated as **denied**, not byte leaks.

### Subprocess steps

| Step | Status |
|------|--------|
| `bucket_inventory_purge_anon_deny` | **PASS** |
| `policy_unit` | **PASS** |
| `storage_rls` | **PASS** |
| `signed_playback_http` | **PASS** |
| `cdn_cache_probe` | **PASS** |
| `playback_regression_unit` | **FAIL** |

### Failure detail (exact)

**Step:** `playback_regression_unit` (`scripts/verify-video-playback-regression.mjs` with `VERIFY_VIDEO_PLAYBACK_SKIP_BUNDLE=1` set for bundle section behavior in gate — still reports bundle scan sub-check).

**Sub-check failed:** `Bundle scan against running server` — `TypeError: fetch failed` (no local Next.js dev server on expected port).

**Not a staging RLS/CDN/anon bypass failure.** Core staging video bucket gate **PASS**; overall orchestrator status **FAIL** due to optional playback regression bundle requiring a running app server.

### Final gate status

| Layer | Status |
|-------|--------|
| **Staging bucket security (inventory + purge + anon deny)** | **PASS** |
| **Overall `verify:staging-video-security-gate` exit** | **FAIL** (playback regression subprocess) |

Evidence (no raw storage paths in committed doc): `tmp/phase8l-video-storage-security-gate/summary.json`, `gate-run.json`, `per-object-results.json` (uses `pathHash` only).

---

## 4. Boundaries

- Staging project only; no Production env substitution for the gate load path
- No migrations, policy edits, deploy, or commits
- Credentials not printed in terminal capture or this report
- `.env.staging.local` must **not** be committed (gitignored)

---

## 5. Owner follow-up

1. **Re-run full gate PASS:** start local dev (e.g. port **3010** per `verify-staging-video-playback-http.mjs`) and re-run `npm run verify:staging-video-security-gate`, **or** accept bucket-only PASS with documented playback-regression skip for RC sign-off.
2. Keep `.env.staging.local` only on operator machines / CI secrets — never in git.
3. Phase **8S** — **not started**