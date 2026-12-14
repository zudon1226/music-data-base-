# Phase 8M — Video security release readiness audit

**Date:** 2026-12-14  
**Scope:** Staging `jzlegcbotqfzevtczwhx` only · read-only except local dev server + evidence files  
**Workstream:** Phases 8G–8L (RLS, CDN, URL cleanup, per-object purge, regression gate)

---

## Executive status: **BLOCKED** (staging-ready, Production **not** authorized)

| Layer | Status |
|-------|--------|
| Staging automated security gate + HTTP probes | **PASS** |
| Staging CDN anon denial (6 objects, inventory delta 0) | **PASS** (recent 8L; not re-purged this audit) |
| Browser in-app `<video>` playback | **BLOCKED** |
| Hold-video / admin playback matrix | **BLOCKED** |
| Production signed playback route | **BLOCKED** (not implemented) |
| Supabase Support TTL / bucket invalidation policy | **BLOCKED** (ticket not filed) |

**FAIL:** None for staging security controls exercised in this audit.

---

## Architecture and controls verified (staging)

1. **PostgreSQL `videos` RLS** — anon clear-catalog metadata only; hold rows not visible (0 hold rows to negative-test).
2. **`storage.objects` RLS** — anon denied at origin (`cacheNonce` / cache-bust); bucket list empty for anon.
3. **Private bucket** — `videos.public = false`; no new public URL persistence (`buildPersistedVideoUrlForUpload` → empty on staging).
4. **Catalog playback** — `POST /api/videos/:id/playback` (preview-staging) issues short-lived signed URLs after `evaluateVideoSignedPlaybackAccess`.
5. **CDN remediation** — per-object `purgeCache`; 8K inventory 6/6 anon denied after purge (8L gate).
6. **Regression gate** — `lib/staging-video-storage-security-gate.mjs` + `npm run verify:staging-video-security-gate`.

---

## Upload and playback coverage

| Path | Staging behavior | Verified |
|------|------------------|----------|
| `app/api/video-upload/route.ts` | Signed/direct upload; empty `video_url` | Policy tests + 8I/8L docs |
| `app/api/upload-video/route.ts` | Same persistence policy | Code audit |
| Desktop upload runner/completion | `buildPersistedVideoUrlForUpload` | Code audit |
| `lib/canonical-video.ts` | No public URL synthesis from `storage_path` alone on staging | Unit tests |
| `app/api/videos/[id]/playback/route.ts` | Staging-only signed URLs | HTTP probe **PASS** |
| Legacy `video_url` rows | Honored for compat; player forces signed URL on staging browser identity | HTTP + code |
| Production project URL | Still persists/synthesizes public URLs (unchanged) | By design until Prod rollout |

---

## Role-based test coverage

| Actor | Coverage | Result |
|-------|----------|--------|
| **Anonymous** | Storage object GET (bare/bust), list, signed URL create, clear metadata, CDN probe | **PASS** (denied / no bytes) |
| **Anonymous** | Hold-video metadata denial | **BLOCKED** — `holdCount: 0` on staging |
| **Anonymous** | Hosted hold playback matrix | **BLOCKED** — no `PHASE8D_PREVIEW_BASE_URL`, no hold fixtures |
| **Owner** | Storage prefix read via RLS script | **PASS** (when owner creds loaded from mixtape file) |
| **Owner** | Browser upload/playback UX | **BLOCKED** — no browser login in this audit |
| **Non-owner authenticated** | Storage download denied | **PASS** (RLS script) |
| **Platform admin** | Admin storage probe | **BLOCKED** — admin test creds not in repo |
| **Catalog listener (anon)** | Signed public-catalog playback | **PASS** (HTTP); UI **BLOCKED** (empty `/videos` list for anon) |

### Fixture / credential blockers (precise)

| Blocker | Detail |
|---------|--------|
| Hold-video rows | Staging has **0** rows with `moderation_state` in `takedown_pending` / `removed` (cannot assert anon denial on hold metadata/playback). |
| Mixtape E2E creds | `tmp-mixtape-approved-e2e/staging-artist-credentials.env` **missing** — owner path in RLS verifier may BLOCK without it. |
| Phase 8D Preview | `PHASE8D_PREVIEW_BASE_URL` **unset** — hosted playback matrix BLOCKED. |
| Admin creds | No staging platform-admin test account file documented in repo. |

---

## CDN purge and regression gate (this audit)

| Check | Action | Result |
|-------|--------|--------|
| Inventory delta | 6 → 6, **added 0** | No new objects since 8L |
| Full gate re-purge | **Skipped** (unnecessary per Phase 8M brief) | Prior 8L evidence still valid |
| `verify-staging-storage-cdn-cache-probe.mjs` | Run | **PASS** exit 0 |
| `verify-staging-video-rls-storage.mjs` | Run | **PASS** `failCount: 0` |
| `verify-staging-video-playback-http.mjs` | Run (localhost:3010) | **PASS** |

---

## Browser verification

**Server:** `node scripts/run-staging-dev.mjs` → `http://127.0.0.1:3010` (preview-staging env).

| Test | Result |
|------|--------|
| Home load | **PASS** |
| Navigate to `/videos` | **PASS** |
| Anonymous catalog UI | Shows “No published videos yet” (no cards) |
| `<video>` element play through UI | **BLOCKED** — no playable cards without session/catalog UI |
| Direct Storage anon access | **PASS** via HTTP scripts (not browser address bar) |
| Signed playback | **PASS** via `verify-staging-video-playback-http.mjs` |
| API error bodies | `NOT_FOUND` / generic errors — **no `storage_path` in error JSON**; success response includes `signedUrl` (required for `<video src>`) |

Evidence: `tmp/phase8m-release-readiness/browser-coverage.json`

---

## Bundle scan (dev server running)

**Command:** `BASE_URL=http://127.0.0.1:3010 node scripts/verify-video-playback-regression.mjs` — bundle section **PASS**.

**Supplemental scan:** `tmp/phase8m-release-readiness/bundle-secret-scan.json` (29 JS chunks).

| Finding | Assessment |
|---------|------------|
| `service_role` string in `@supabase/auth-js` / lib chunks | **Benign** — role name / SDK literals; **service role key value not present** in bundle |
| `SUPABASE_SERVICE_ROLE` env name in lib chunk | **Benign** — identifier string only; **no secret value** |
| `object/public/videos/` in client chunks | **Expected** — legacy URL helpers + production-compat paths; not a live credential |
| `eyJ…` JWT prefix in lib chunk | **Expected** — `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable) in client; **not** service role |
| Embedded signed URL with token in static JS | **Not found** (`object/sign/...?token=` absent from chunks) |

---

## Automated tests (Phase 8M run)

| Command | Exit code |
|---------|----------:|
| `verify-staging-video-rls-storage.mjs` | **0** |
| `verify-staging-video-playback-http.mjs` | **0** |
| `verify-staging-storage-cdn-cache-probe.mjs` | **0** |
| `lib/staging-video-storage-security-gate.test.mjs` | **0** |
| `lib/video-private-bucket-policy.test.mjs` | **0** |
| `verify-video-playback-regression.mjs` (with dev server) | **0** |
| `npx tsc --noEmit` | **0** |
| ESLint (gate scripts) | **0** errors |

**Not re-run:** `npm run verify:staging-video-security-gate` (would re-purge all 6 objects; inventory unchanged).

---

## Support escalation

[phase-8i-supabase-storage-cdn-support-escalation.md](./phase-8i-supabase-storage-cdn-support-escalation.md) remains **draft, not submitted**. Required for Production confidence on CDN TTL and bucket-wide invalidation when privatizing Production `videos`.

---

## Conditions required before Production authorization

1. **Enable Production signed playback** — extend `isPreviewStagingVideoSignedPlaybackServerEnabled()` / deployment config so Production uses authorized signing, not durable public `video_url` URLs.
2. **Production URL persistence** — switch Production uploads to empty or non-public `video_url` once signing is live.
3. **Production RLS / bucket** — apply and verify 8G-equivalent policies on Production (separate approved migration apply).
4. **Production CDN** — purge / invalidate after privatization; document TTL with Supabase Support.
5. **Run security gate equivalent on Production** — or promote staging gate patterns with Production ref guards.
6. **Hold-video matrix** — seed or use real hold rows + creds; verify anon/owner/non-owner/admin.
7. **Browser acceptance** — logged-in catalog play on Production URL (desktop + mobile) per production-first workflow.
8. **Deploy** — owner-approved SHA only; no accidental monetization unlock.

---

## Evidence paths (local)

- `tmp/phase8m-release-readiness/browser-coverage.json`
- `tmp/phase8m-release-readiness/bundle-secret-scan.json`
- `tmp/phase8l-video-storage-security-gate/gate-run.json` (last full gate)
- `tmp/phase8k-videos-cache-audit/summary.json`

---

## Boundaries observed

Staging-only audit; no Production, migrations, policy edits, uploads, account changes, commits, or secrets in this report.