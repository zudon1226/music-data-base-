# Android public release — master readiness audit

**Production URL:** https://www.digitalmusicdatabase.com  
**Supabase ref:** `aehuszoadgqtbkxsliyy`  
**As of:** 2026-12-20 (Phase **10S.69**) — previous editions: **10S.62–10S.68** (this file), **10S.43** (2026-12-17, main checkout WIP)  
**Live Vercel Production:** `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` **READY** → `www` — deployed **2026-12-17T06:43:23Z** [10S.25](./phase-10s25-production-parity-and-release-continuation.md)  
**Deployed git SHA (owner + verifier):** **`e541e7eb5f447c53bd8a9de50484bb807ae616c0`** — Vercel Production details; ancestry verifier exit **0** [P0-4 evidence](./phase-10s39-p0-4-vercel-production-sha-evidence.md)  
**Local branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa` (ancestor of deploy SHA)  
**Fix worktree (this edition):** `fix/phase-10s60-deferred-signed-video-playback` @ `0f788aa` + 10S.60–10S.66 changes (§9, §11, §14–§16), committed locally in 10S.69 as the product release (§19); release split prepared in 10S.67A (§17) and reviewed in 10S.68 (§18). Main release committed locally on `fix/phase-10r-private-media-delivery`. Not pushed.

**Legend:** **PASS** | **FAIL** | **BLOCKED** (needs owner/external) | **NOT_VERIFIED** (no evidence) | **NOT TESTABLE** (no fixture; not a failure) | **DEVICE-CONFIRMED** (owner observation on the physical device).

**Android public release:** **ON HOLD** until **all** P0 rows below are **PASS** (9D Android + iPhone **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md), [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md); **P0-5** open).

> Links to `phase-10s44`…`phase-10s59` records point at files that exist in the main checkout WIP, not in this worktree.

---

## P0 — Release gates (must PASS)

| ID | Requirement | Verdict | Evidence |
|----|-------------|---------|----------|
| P0-1 | Entitled ringtone **server** download bytes | **PASS** | Phase **9C** ([public-beta](./public-beta-readiness-master-audit.md) §6) |
| P0-2 | Physical **Android** download → save → play outside app | **PASS** | [9D](./phase-9d-physical-device-ringtone-acceptance.md) §3.1 · [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) — Samsung **SM-A326U**, Roll Call, ~588 KB, Samsung Music |
| P0-3 | Physical **iPhone** same matrix | **PASS** | [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) — Files `Roll Call.m4a` + attestations |
| P0-4 | Production deploy parity (SHA + private-media ancestry) | **PASS** | Owner Vercel SHA `e541e7eb…616c0`; verifier exit **0** [evidence](./phase-10s39-p0-4-vercel-production-sha-evidence.md) |
| P0-5 | Play Console / signing / store listing | **BLOCKED** | Owner upload key outside the repo, signed AAB, Play Console listing and Data Safety. Unsigned **validation** AAB exists ([10S.46](./phase-10s46-capacitor-java21-validation.md), reproducible [10S.47](./phase-10s47-reproducible-android-build.md), refreshed [10S.55](./phase-10s55-validation-bundle-refresh.md)) — **not** Play-submission-ready |

---

## 1. Authentication & account flows

| Check | Verdict | Evidence |
|-------|---------|----------|
| Signup / role metadata (code) | **PASS** | `verify-signup-role-auth.mjs` ([public-beta](./public-beta-readiness-master-audit.md)) |
| Password reset / activation (static) | **PASS** | [9H](./phase-9h-production-password-reset-activation-readiness.md), local tests |
| Production signup / reset E2E | **NOT_VERIFIED** | [public-beta](./public-beta-readiness-master-audit.md) |
| `GET /api/auth/repair-metadata` disabled | **PASS** | **410** [9H](./phase-9h-production-password-reset-activation-readiness.md) |
| Biometric / offline (Phase A) | **NOT_VERIFIED** | Research only |
| Biometric environment-mismatch UX | **Implemented** (code) | [10S.53](./phase-10s53-biometric-mismatch-ux.md) — no lock / no futile prompt / no cross-environment enrollment deletion |
| Staging device-test accounts | **Provisioned** (staging) | [10S.58](./phase-10s58-staging-device-test-accounts.md) |

---

## 2. Audio & private-media (songs)

| Check | Verdict | Evidence |
|-------|---------|----------|
| `songs.public = false` | **PASS** | [10S.15](./phase-10s15-production-songs-private-bucket-transition.md) |
| Anon Storage deny (origin) | **PASS** | [10S.16](./phase-10s16-production-private-songs-acceptance.md) |
| Live `GET /api/audio` (clear song) | **PASS** | 200, 3,526,784 B, ID3 [10S.16](./phase-10s16-production-private-songs-acceptance.md) |
| Songs guard migration `202612171030` | **PASS** applied + history [10S.13](./phase-10s13-production-migration-history-reconciliation.md) |
| HTTP service-role verifier row (local synthetic key) | **NOT_VERIFIED** | [10S.17](./phase-10s17-production-private-media-acceptance-consolidation.md) — **not** Production **FAIL** |
| Producer-beat Production fixture | **NOT_VERIFIED** | 0 beats [10S.17](./phase-10s17-production-private-media-acceptance-consolidation.md) |

---

## 3. Video playback & private storage

| Check | Verdict | Evidence |
|-------|---------|----------|
| `videos.public` | **`true`** | 10S.19 SQL |
| Video storage/RLS guards | **PASS** (policies) | [10P](./phase-10p-production-video-policy-migration-result.md), 10S.19 |
| Migration history `202612141200` | **NOT_VERIFIED** (row absent) | 10S.19 — repair **optional** |
| Catalog + objects | **0** / **0** | 10S.19 |
| B5 signed playback + bytes | **BLOCKED** | Runbook [10S.36](./phase-10s36-video-b5-execution-runbook.md) · F1–F2 not executed |
| `videos.public=false` flip | **BLOCKED** | Separate authorization; after B5 **PASS** |
| B6 playback denial | **PASS** | `NOT_FOUND` [10S.10](./phase-10s10-production-video-acceptance-preparation.md) |
| Signed playback code on deploy | **NOT_VERIFIED** | Deploy SHA **PASS** (P0-4); runtime video/signed probe still open (B5) |
| Deferred signed playback + resilience (code, staging) | **PASS** (staging device, §9) | 10S.60–10S.62 — **uncommitted**, not on Production |
| Video view-count PATCH (missing `producer_profile_id` → 500) | **Fixed** (staging device, §9) | 10S.61A root cause; fallback read in worktree — **uncommitted** |
| View-count integrity under concurrency (D1) | **Open** — fix proposed, **not applied** | Read-then-write still live; atomic + idempotent DB function prepared as proposal only (§11.4) |
| Private storage paths in client logs (D3) | **Fixed** (code, offline tests) | §11.2 — not yet device-retested |

---

## 4. Ringtone marketplace & Phase 9D

| Check | Verdict | Evidence |
|-------|---------|----------|
| Beta ringtone purchase lock | **PASS** | [8W.86](./phase-8w86-final-production-beta-security-signoff.md) |
| Download denials (unauth / cross-user) | **PASS** | Phase **9A** |
| Owner entitled streams (9C) | **PASS** | [public-beta](./public-beta-readiness-master-audit.md) §6 |
| Paid ringtone Stripe initiation denied | **PASS** | Phase **9E** |
| **9D Android physical save/play** | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| **9D iPhone physical save/play** | **PASS** | [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) |

---

## 5. Marketplace downloads, entitlement, refund, license

| Check | Verdict | Evidence |
|-------|---------|----------|
| Sales download code path (service-role storage) | **PASS** (static) | `verify:private-media-delivery` (re-run **PASS** 10S.62, §9.4) |
| Owner M1 entitled download | **NOT_VERIFIED** | `assessM1EntitledSalesDownloadProbe` + owner harness — matrix [10S.36](./phase-10s36-acceptance-closure-matrix.md) |
| M2 non-entitled denial | **NOT_VERIFIED** | `assessM2*` + `verify-release-acceptance-preflight.mjs` |
| Refund / license R1 | **NOT_VERIFIED** | `assessR1RefundInventoryProbe`; needs refunded inventory run |
| Beta sales checkout lock | **PASS** | [8W.86](./phase-8w86-final-production-beta-security-signoff.md) |
| Payment-freeze test harness | **PASS** | Repaired [10S.48](./phase-10s48-payment-freeze-test-repair.md) |
| Public beta lock regression (`verify:public-beta-locks`) | **PASS** | Added [10S.49](./phase-10s49-public-beta-lock-regression-coverage.md) |

---

## 6. Owner / admin / producer

| Check | Verdict | Evidence |
|-------|---------|----------|
| Admin route guards (code) | **PASS** | [public-beta](./public-beta-readiness-master-audit.md) §7 |
| Production privilege parity (DB) | **PASS** | [8W.70](./phase-8w70-production-privilege-parity-scoring.md) |
| `verify:producers-route-privilege` on **deployed** SHA | **NOT_VERIFIED** | Harness / SHA drift [public-beta](./public-beta-readiness-master-audit.md) §3 |
| Production upload E2E | **NOT_VERIFIED** | [public-beta](./public-beta-readiness-master-audit.md) §4 |
| Connect `GET /api/connect/status` | **PASS** | [9G](./phase-9g-production-connect-status-read-only.md) |

---

## 7. Security, RLS, storage, API errors

| Check | Verdict | Evidence |
|-------|---------|----------|
| Checkout / payout beta locks | **PASS** | [8W.86](./phase-8w86-final-production-beta-security-signoff.md) |
| Launch probe | **PASS** | `GET /api/launch/status` ok (10S.19) |
| `platform_errors` DDL | **PASS** | [10M](./phase-10m-platform-errors-production-execution-result.md) |
| Platform errors API runtime E2E | **NOT_VERIFIED** | [10N.1](./phase-10n1-platform-errors-production-verification-runbook.md) |
| Staging vs Production migration tail | **FAIL** / **DIFFERENT** | [10B](./phase-10b-deep-database-parity.md), [public-beta](./public-beta-readiness-master-audit.md) §12 |
| CDN stale anon media | **NOT_VERIFIED** long-term | Monitor [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md) |
| Android staging isolation preflight (fail-closed) | **PASS** | 18/18 [10S.52](./phase-10s52-android-staging-isolation-hardening.md); re-run **PASS** 10S.62 (ref `jzlegcbotqfzevtczwhx`, bind `127.0.0.1:3010`) |
| Android backup / D2D / adb-backup opt-out | **PASS** (bundle manifest) | [10S.54](./phase-10s54-android-backup-session-protection.md), [10S.55](./phase-10s55-validation-bundle-refresh.md) |
| Staging device network isolation (WebView watch) | **PASS** (10S.62 run 2) | §9.3 — only `localhost:3010` + staging `jzlegcbotqfzevtczwhx`; **0** Production references |
| Main WebView watcher: WebView poster scheme (D4) | **Patch ready, not applied** | §11.3 — main checkout is off-limits this phase; patch validated on a copy (21/21) |

---

## 8. Android build, signing, Play Console

| Check | Verdict | Evidence |
|-------|---------|----------|
| Repo ESLint (`npm run lint`) | **FAIL** | **64** errors / **188** warnings — [10S.34](./phase-10s34-lint-progress.md); **not** Android P0 |
| Capacitor Android foundation | **PASS** | **26/26** `verify:capacitor-android` (10S.20 re-run) |
| Beta locks in native verify | **PASS** | Same script |
| Release signing in repo | **Env-only** — `mdb-release-signing.gradle` | [10S.37](./phase-10s37-android-release-pipeline.md); no committed keystore |
| Linux Android build host (JDK / SDK / Node 22 / adb) | **PASS** | [10S.44](./phase-10s44-android-host-qualification-audit.md) (supersedes 10S.42 **BLOCKED**) |
| Unsigned validation AAB (`build:android:bundle:validation`) | **PASS** — produced, byte-reproducible | [10S.46](./phase-10s46-capacitor-java21-validation.md), [10S.47](./phase-10s47-reproducible-android-build.md), [10S.55](./phase-10s55-validation-bundle-refresh.md) |
| `npm run build:android:bundle` (signed) | **Ready** (static; prereq probe) | Signed build needs owner upload-key env |
| Valid upload key configured (owner) | **NOT_VERIFIED** | No secrets inspected |
| `google-services.json` in clone | **Absent** | Optional FCM; not P0 shell |
| AAB / Play listing submitted | **BLOCKED** | [10S.28](./phase-10s28-android-release-gate-progress.md) §3.3 |
| Capacitor app on device vs PWA | **PASS** (staging debug app on SM-A326U) | [10S.59](./phase-10s59-android-sdk-detection-and-device-launch.md), §9 — staging build `com.digitalmusicdatabase.app.staging`; Play app untouched |

---

## 9. Phase 10S.60–10S.62 — staging device verification (deferred signed video playback)

**Device:** Samsung SM-A326U, staging debug app `com.digitalmusicdatabase.app.staging` → `http://localhost:3010` (adb reverse) → worktree dev server bound to `127.0.0.1:3010`, staging Supabase `jzlegcbotqfzevtczwhx`. Production app `com.digitalmusicdatabase.app` untouched. **No Production requests, migrations, uploads, edits, deletions, commits or deployments.**

### 9.1 Code changes in the fix worktree (uncommitted)

| Change | Files |
|--------|-------|
| Deferred signed playback for private-bucket catalog videos; cross-video isolation (request tracker) | `lib/video-deferred-signed-playback.ts`, `app/page.tsx` |
| **10S.62 resilience:** 12 s bounded signed-URL request (own timer, independent of fetch abort); caller `AbortSignal`; timeout vs cancellation distinguished; superseded requests aborted and stale responses ignored; per-video signed-URL cache (8 entries, reuse ≤ 50 % of server TTL); re-tap while pending / after failure restarts | same |
| View-count PATCH / DELETE: retry select without `producer_profile_id` only on Postgres `42703` | `lib/video-update-read.ts`, `app/api/videos/[id]/route.ts` |
| Local images replace remote Unsplash placeholders | `public/images/*`, `app/page.tsx`, `components/public-beta/mdb-public-entry.css` |
| Tests | `lib/video-deferred-signed-playback.test.mjs`, `lib/video-update-read.test.mjs` |

### 9.2 Device results (10S.62)

| Check | Verdict | Evidence |
|-------|---------|----------|
| Correct video identity on every switch | **PASS** | Run 2 (watcher + probe attached): 5 play sessions, 4 switches V1→V2→V1→V2→V1, every sample **MATCH** (active video ID = signed source object), **0** MISMATCH, **0** "could not be loaded" |
| Both catalog videos play to completion | **DEVICE-CONFIRMED** | Owner: both at 0:10 / 0:10; probe: each session played ≥ 5 s then paused at end |
| No indefinite "Loading video…" | **PASS** | Loading states cleared in ≤ 12 s (cold dev compile 8.0 s; warm 0.2–0.4 s); 0 timeout / unavailable messages |
| A→B→A signed-URL reuse | **PASS** | Run 1: ~15 switches with no new signing; run 2: re-sign only after the 30-min reuse window |
| View-count PATCH responses | **PASS** (run 2) | 5/5 **200** (V1 ×3, V2 ×2) |
| View counts persisted (DB, via staging `GET /api/videos`) | **PASS** (run 2) | `d04872f4` 6 → **9** (+3), `d515c819` 9 → **11** (+2) — exact match to sessions |
| Recently Played writes | **PASS** (DB-confirmed write responses) | Run 2: 5/5 `POST /api/recently-played` **200** (route returns 200 only after Supabase upsert succeeds); no independent DB read-back (service-role reads not authorized) |
| Recently Played visible | **DEVICE-CONFIRMED** | Videos 2 (both test videos), Songs 4, Podcasts 1, Albums 0 |
| Podcast-video playback + Recently Played entry | **DEVICE-CONFIRMED** | "MDB Staging Video Episode" / "MDB Staging Podcast" at 0:08; server: run 1 `POST /api/podcasts/playback` ×4 **200** (episode signed-URL, read-only) |
| Song playback unaffected | **DEVICE-CONFIRMED** | Songs 4 in Recently Played; no song errors in server log |
| Dead server/tunnel cannot hang playback | **PASS** | Host: server SIGKILL → stop hook removed reverse, liveness alert ≤ 2 s; phone: request with tunnel down failed in **27 ms**; client 12 s timeout covered by tests |
| Logs free of private storage paths / signed URLs / tokens | **PASS** (run 2) | 7/7 logs: 0 storage paths, 0 signed URLs, 0 JWTs (redaction filter). Run 1 server log contained 26,142 storage-path lines (private, mode 600) — deleted at cleanup |

### 9.3 Network isolation

| Run | Result |
|-----|--------|
| Run 1 (10:11–10:30) | Watcher **STOP** at 10:19:35 on `android-webview-video-poster://` (WebView in-process default poster, no network) → app force-stopped by design; coverage after that from server log only. Destinations seen: `localhost:3010`, staging `jzlegcbotqfzevtczwhx` only |
| Run 2 (10:38–11:22) | Temporary watcher copy (`/tmp`, main watcher unchanged) ignoring **only** that scheme; policy check: staging allowed, Production / other Supabase / Stripe / Unsplash / analytics / other ports / look-alike hosts **STOP**. Result: **0 STOP**; origins `http`/`ws` `localhost:3010`, `https`/`wss` `jzlegcbotqfzevtczwhx.supabase.co` |

### 9.4 Offline verification (network-blocked)

| Check | Verdict |
|-------|---------|
| `video-deferred-signed-playback.test.mjs` (timeout, abort, switching, stale, A→B→A, expiry, re-tap, recovery, isolation, podcast wiring) | **PASS** |
| `video-update-read`, video access/policy/enablement/catalog/upload tests, `verify:private-media-delivery`, `verify:media-download`, `verify:download-vault`, `verify:player-autoplay`, `verify:podcasts`, `verify-video-upload-compatibility` | **PASS** |
| `tsc --noEmit` | **PASS** |
| ESLint (changed files) | **PASS** — `app/page.tsx` unchanged at baseline 24 errors / 77 warnings; other changed files 0 |
| Baseline failures (identical output at HEAD `0f788aa`, not caused by this change) | `verify:platform-overview-downloads` (2), `verify:layout` (4), `verify:mobile-layout` (Playwright browser absent), `verify-search-video-layering` (Playwright absent), `verify-video-playback-regression` (needs live server), `verify-video-catalog-migration-static` (missing evidence file); `video-playback-access.test` passes with the `@/` alias hook |

---

## 10. Status by category (10S.63)

### 10.1 Completed (with evidence)

- P0-1 – P0-4 **PASS** (unchanged).
- Android build host qualified; unsigned validation AAB produced, reproducible, refreshed with backup opt-out (10S.44–10S.55, records in main checkout WIP).
- Staging isolation preflight, biometric mismatch UX, backup/session protection (10S.52–10S.54).
- 10S.62 staging device verification: deferred signed video playback, switching identity, view-count PATCH 200 and persisted counts, Recently Played, podcast video (§9). Re-checked in 10S.63 against the run records: values in §9.2 are as recorded (5 sessions all MATCH, PATCH 5/5 200, `d04872f4` 6→9, `d515c819` 9→11, Recently Played 5/5 200, podcast DEVICE-CONFIRMED).
- **10S.63 (code + offline tests, worktree, uncommitted):** D2 queue-save 500 fixed; D3 storage paths removed from client logs and the warning storm gated; D4 watcher patch prepared and validated; D1 atomic view-count design prepared as a proposal (§11).
- **10S.63 validation:** no new failures against HEAD `0f788aa` across all unit tests, 97 package verifiers, TypeScript, ESLint; offline `next build` **PASS** (§11.5).

### 10.2 Pending (authorized work not yet done)

| Item | Why pending |
|------|-------------|
| ~~Device re-test of D2/D3 fixes~~ | **Done in 10S.64** (§14): song queue save + reload DEVICE-CONFIRMED; logs clean |
| ~~D7 video queueing for private-bucket videos~~ | **Done in 10S.65**: DEVICE-CONFIRMED (§15.7) |
| ~~D8 same-video re-selection~~ | **Done in session 3** (§15.9): rapid same-video re-taps from the Queue page suppressed on device. The 0.4 s signed-URL fetch itself was not isolated by a tap; the count decision is made before loading starts |
| ~~D9 single playlist holding both a song and a video~~ | **Done in session 3** (§15.9): DEVICE-CONFIRMED after a reload |
| D10 client notification creates return 500 | **Fixed in 10S.66** (§16.1), CODE/TEST. A device re-test is optional: after a playlist add, `POST /api/notifications` should return 200 |
| Triage of the 43 verifier failures that are identical at HEAD (§11.5) | Pre-existing; several need env/DB/Playwright; some are fixed only in main-checkout WIP |
| D5 cold-start bootstrap failures on a fresh dev server | Dev-only; not investigated |

### 10.3 Blocked (owner / external)

| Item | Blocker |
|------|---------|
| P0-5 Play Console | Owner upload key (outside repo), signed AAB, store listing, Data Safety, content rating, release track |
| B5 Production signed video playback + bytes | Needs Production authorization and a Production video fixture ([10S.36](./phase-10s36-video-b5-execution-runbook.md)) |
| Owner marketplace probes M1 / M2 / R1 | Owner-authenticated Production runs |

### 10.4 Approval required (stop points)

| Action | Scope |
|--------|-------|
| Commit the worktree changes | Needs owner approval and a Git author identity (not configured; not set without approval) |
| Commit the main-checkout WIP release work (10S.44–10S.59: backup rules, release-signing Gradle, staging isolation, watcher, payment-freeze test repair, `verify:public-beta-locks`) | Separate, reviewed commit(s); currently only in main checkout WIP |
| Apply the watcher patch (§11.3) to the main checkout | Main checkout modification |
| Staging migration: atomic view increment (§11.4) | Staging DB migration + staging test writes |
| **Production migration: atomic view increment** | **Production DB change** (exact objects in §11.4) |
| `videos.public=false` | **Production DB/storage change**, after B5 **PASS** |
| Push / PR / merge / Production deploy | Production-first workflow |
| Play upload / release | Owner, Play Console |

### 10.5 Defect register

| # | Defect | Severity | Status (10S.65) |
|---|--------|----------|-----------------|
| D1 | View-count increment is read-then-write | Low (integrity) | **Proposal ready, not applied** — §11.4, approval requirements §14.6. Live route unchanged |
| D2 | `PUT /api/media-queue` 500 on `"5d ago"` | Medium | **Fixed**; song queue **DEVICE-CONFIRMED** (17 PUT 200, 0 errors, no label sent) §14.2. Video items not device-tested (blocked by D7) |
| D3 | `[video normalize] no playable URL` storm with `storage_path` | Medium (privacy/perf) | **Fixed**, **DEVICE-CONFIRMED** (0 warnings, 0 sensitive console hits) §14.3. 10S.64 also fixed 5 more client log sites, including an unredacted signed URL |
| D4 | Main WebView watcher stops on `android-webview-video-poster:` | Low (tooling) | **Integrated in worktree** (21/21), used for the whole 10S.64 session. Main checkout unchanged |
| D5 | Cold-start bootstrap failures on a fresh dev server | Low (dev only) | Open, not investigated |
| D6 | Saved queue wiped on reload (stale catalog closure prunes every song and persists `[]`) | **High** (user data loss) | **Fixed** in worktree, **DEVICE-CONFIRMED** across 2 reloads §14.2 |
| D7 | Private-bucket videos cannot be added to the queue ("This video has no playable URL and cannot be queued.") | Medium (feature broken) | **Fixed in worktree, DEVICE-CONFIRMED** (§15.1, §15.7): queued, saved without a URL, survived 3 reloads, played from the Queue via signed playback |
| D8 | Each video selection sends the view `PATCH` twice (3 increments per 2 selections per video) | Low (integrity) | **Fixed in worktree, DEVICE-CONFIRMED** (§15.3, §15.7, §15.9): one PATCH per play over 11 calls (run 2); in session 3, 9 Queue-page selections produced 3 updates, at least 14 s apart for a 10 s video, with 6 rapid re-taps suppressed. The 0.4 s signed-URL fetch was not isolated by a tap. Concurrent increments remain D1 |
| D9 | Recently Played and playlists pruned with the same stale catalog as D6 | Medium (data loss) | **Fixed in worktree, DEVICE-CONFIRMED** (§15.2, §15.7, §15.9): mixed queue, mixed Recently Played, separate song and video playlists across 3 reloads, and a single playlist holding songs and a video after a reload |
| D10 | Every client-side notification create (`POST /api/notifications`, `action: "create"`) returns 500: `null value in column "event_key" … violates not-null constraint` | Low (fire-and-forget; in-app list still updates locally; nothing persists) | **Fixed in worktree (10S.66), CODE/TEST** (§16.1): the route stores `''` when no event key is sent. Regression test passes on the fix and fails at HEAD. Present at HEAD, and expected in Production (shared migration); not device-retested |
| H1 | Host EHCI `swiotlb buffer is full` drops adb > 256 KB | Host | Workaround: loopback pacing relay |

---

## 11. Phase 10S.63 — release-blocker remediation (worktree, uncommitted)

Worktree `music-data-base--wt-10s60-deferred-video`, branch `fix/phase-10s60-deferred-signed-video-playback`, HEAD `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`, 0 commits, nothing staged. Main checkout not modified (watcher files re-hashed before and after: `lib/android-webview-network-watch.mjs` `5c0d242c79727351…`, test `a12c8caf4d7a4523…`, `scripts/watch-android-webview-network.mjs` `a9f4bed0d3bcdce1…`, `lib/android-staging-isolation.mjs` `e03bc6af33440e78…`). No database, storage, Production, credential, commit, push or deploy actions.

### 11.1 D2 — queue save 500 (`"5d ago"`)

**Root cause.** The page's `normalizeVideo` sets `uploaded` to a display label from `formatVideoCreatedAt` ("Just now", "5d ago", a locale date). The queue normalizers in `lib/desktop-media-queue.ts` used `firstNonEmpty(createdAt, created_at, uploaded)` for `createdAt`, so a video without `created_at` carried "5d ago" into the queue. `saveMediaQueue` wrote it to the `timestamptz` column `source_created_at`, which Postgres rejects (`22007`), and the route returned 500.

**Fix.**
- `toQueueTimestamp()` (new, `lib/desktop-media-queue.ts`) accepts only a real ISO-8601 date/timestamp (calendar-validated). Display labels yield `null`.
- Both normalizers use it for `createdAt` (a real `created_at` still wins).
- `lib/media-queue-store.ts` sanitizes at the server boundary in both insert paths (`saveMediaQueue`, `removeMediaFromAllStoredQueues`), so queues saved by older clients or already stored with labels no longer fail.
- API shape is unchanged: `createdAt` stays `string | null`.

**Tests.** `lib/media-queue-timestamp.test.mjs`:
- valid ISO/Postgres forms pass through unchanged;
- labels, impossible dates, out-of-range offsets and non-strings return `null`;
- the reported `uploaded: "5d ago"` case gives `createdAt: null` for videos and songs, and a real `created_at` is preserved;
- both store writes use `toQueueTimestamp`.

### 11.2 D3 — private storage paths and repeated warnings in logs

**Root cause.** For private-bucket videos an empty `video_url` is the expected state: they play via the deferred signed request. `normalizeVideo` still warned on every normalization pass (25,996 warnings in 10S.62 run 1), and each warning included `storage_path`. Two other logs also printed paths: `"[video selected]"` on every play, and `"VIDEO STORAGE PATH"` on save-to-library. The queue normalizer's dev logs printed `storagePath`, `sourceUrls` and `playableUrl`.

**Fix.**
- New `lib/media-log-diagnostics.ts`:
  - a bounded once-per-key gate (500 keys);
  - `classifyMissingVideoUrl`: the deferred-signed state is silent, and a genuinely missing URL still warns;
  - log details limited to `{ id, reason, hasStoragePath }` and field names.
- `app/page.tsx`:
  - `normalizeVideo` warns once per video and only for a real defect;
  - `[video selected]` logs `hasStoragePath` instead of the path;
  - save-to-library logs `hasStoragePath`.
- `lib/desktop-media-queue.ts`: dev logs carry only field names and booleans, once per video.
- Real playback failures keep their diagnostics: `[video playback] signed URL unavailable` and the signed-URL-redacted native player logs.
- Not changed: the song-upload fallback warning logs the uploader's own new upload path; that's upload code, outside this scope.

**Tests.** `lib/media-log-diagnostics.test.mjs`:
- gate semantics and its bound;
- classification of deferred-signed versus missing;
- no path or URL in log details;
- an unplayable video normalized 25× warns exactly once;
- private-path inputs never log the path or a signed URL;
- `page.tsx` wiring checked statically.

### 11.3 D4 — WebView poster scheme in the main watcher

The watcher exists only in the main checkout WIP, which is off-limits this phase, so the change is delivered as a patch: `docs/audits/proposals/phase-10s63-watcher-webview-poster-scheme.patch`.

- Adds `WEBVIEW_INTERNAL_OPAQUE_SCHEMES = {"android-webview-video-poster:"}`. It is ignored (category `webview-internal`) **only in its opaque, host-less form**, which is the form observed on the device (`android-webview-video-poster:default_video_poster/<n>`). This is narrower than the 10S.62 temporary copy, which ignored the scheme outright.
- A hosted variant (`android-webview-video-poster://<host>/…`) goes through the normal rules: Production host → `production` STOP, Stripe → `stripe` STOP, anything else → `unexpected` STOP.
- Four new tests:
  - ignore cases;
  - 19 must-still-STOP cases: Production site and Supabase ref, other Supabase refs, Stripe, analytics, Unsplash, ports 3000/3011, look-alike hosts and schemes, the poster string inside a Production path;
  - runtime: a poster request mid-session does not stop the watch;
  - runtime: a hosted poster URL to Production still stops and force-stops the staging app.

**Evidence (on `/tmp` copies only).**
- Patched: **21/21 PASS**. Original suite: 17/17 PASS.
- Negative control (new tests against the unpatched watcher): exactly the 2 poster-ignore tests FAIL, and all STOP tests pass.
- `git apply --check` clean on a fresh copy of the main files. Post-apply hashes: watcher `a40378b1e499399a…`, test `4c4fd5848aeb84fd…`.

**Applying it to the main checkout requires approval.**

### 11.4 D1 — atomic, idempotent view increment (proposal only, not applied)

Files are in `docs/audits/proposals/`, outside `supabase/migrations`:

| File | Contents |
|------|----------|
| `phase-10s63-atomic-video-view-increment.md` | Design and approval boundary |
| `.sql` | Forward migration |
| `.rollback.sql` | Rollback |
| `.staging-test.sql` | Staging-only behaviour test (rolled-back transaction) plus a 20-session concurrency procedure |

Guarded by `lib/video-view-increment-proposal.test.mjs`, which checks that:
- no migration references the proposal;
- it is additive only;
- the single UPDATE is `views = coalesce(views,0)+1`, with no pre-read or caller value written;
- it is idempotent per `play_id`, and replay across videos is rejected;
- access matches RLS (`clear` / owner / `is_platform_admin`);
- it is `security definer` with a pinned `search_path`, executable by `service_role` only, with no anon/authenticated grants;
- the ledger stores no viewer/IP/device data;
- preflight runs first;
- rollback drops only the new objects;
- the live route is still unchanged.

The SQL has **not been executed anywhere**: no local Postgres is available, and Docker needs elevated access.

**Exact Production DB change requiring approval:**
- **create table** `public.video_view_events` (`play_id uuid pk`, `video_id uuid → videos(id) on delete cascade`, `created_at`), with index `(video_id, created_at)`, RLS enabled with no policies, and grants to `service_role` only;
- **create function** `public.increment_video_views(uuid, uuid, uuid)` as `security definer`, with execute for `service_role` only.

No existing table, row, policy or grant changes. Order:
1. staging apply and test;
2. route/client change with fallback (not implemented yet, by design);
3. Production apply, as a separate approval.

### 11.5 Validation (10S.63)

All runs are offline. Network was blocked by an import guard: no external `fetch` or socket; the build guard allows loopback IPC only. Baseline is a clean `git archive 0f788aa` export (`<scratch>`), run identically.

| Check | Command | Worktree | HEAD `0f788aa` | New failures |
|-------|---------|----------|----------------|--------------|
| New 10S.63 tests | `NODE_OPTIONS="--import <network-guard>" node lib/{media-queue-timestamp,media-log-diagnostics,video-view-increment-proposal}.test.mjs` | **3/3 PASS** | n/a (new) | — |
| All unit tests | each `lib/*.test.mjs` + `scripts/*.test.mjs`, network guard + `@/` alias hook | **44/52 PASS** | 39/47 PASS | **0** — the same 8 fail with the same cause in both |
| Package verifiers | every `verify:*` script (97 run) in `/tmp` copies; skipped `verify:rls` (live), `verify:cleanup-ui`, `verify:staging-profile-privilege-smoke` | **54 PASS / 43 FAIL** | 54 / 43 | **0** — identical statuses; logs identical apart from PIDs and source offsets |
| Watcher (patched copy) | `node lib/android-webview-network-watch.test.mjs` | **21/21 PASS** | 17/17 (original) | — |
| TypeScript | `NODE_OPTIONS=--max-old-space-size=8192 npx --no-install tsc --noEmit -p tsconfig.json` | **0 errors** | — | — |
| ESLint (12 changed/new files) | `npx --no-install eslint --format json <files>` | `page.tsx` 24 errors / 77 warnings; all others 0 | `page.tsx` 24 / 77 (same rules) | **0** |
| Production build | `next build` in a `/tmp` copy (`turbopack.root` set in the copy only; preview-staging browser identity; fake unsigned placeholder anon key; no `.env*`) | **PASS** — compiled 44 s, TypeScript 3.6 min, 16/16 static pages | — | — |

Release-relevant verifiers that **PASS**:
- `verify:capacitor-android` (26/26) and `verify:capacitor-ios`;
- `verify:private-media-delivery`, `verify:media-download`, `verify:download-vault`;
- `verify:player-autoplay`, `verify:podcasts` (+2e–2i);
- `verify:save-queue`, `verify:queue-playlist-*`, `verify:desktop`.

**Baseline failures (identical at HEAD; not caused by this branch):**

| Count | Cause | Verifiers / tests |
|-------|-------|-------------------|
| 8 | Playwright browser absent | `verify:mobile-layout`, `verify:queue*`, `verify:mobile-search-*`, `verify:ringtone-workflow-mobile-fit` |
| ≥ 7 | Need env, DB or owner token | `verify:billing`, `payment-foundation`, `connect-foundation` (`DATABASE_URL`), `production-owner-*`, `staging-video-security-gate`, `producers-route-privilege` |
| rest | Assertions that already fail at HEAD | e.g. `verify:layout` 4 (frozen geometry tokens), `verify:platform-overview-*`, `verify:public-beta-support` (platform-errors redaction), `verify:playback` (1) |

- **Unit tests:** 5 fail on native-ESM resolution of `next/server` / extensionless imports, plus `moderation-status`, `signup-account-activation` and `supabase-auth-client-surface`.
- **Main-checkout WIP:** some of these are fixed only there (e.g. payment-freeze test repair 10S.48, `verify:public-beta-support` script changes), not on this branch.
- **Production-identity build:** not exercised locally. It requires Production env, and the app's identity guard correctly rejects a staging URL in a Production-identity build.

### 11.6 Worktree file inventory (cumulative 10S.60–10S.63, uncommitted)

| Status | Files |
|--------|-------|
| Modified | `app/api/videos/[id]/route.ts`, `app/page.tsx`, `components/public-beta/mdb-public-entry.css`, `lib/desktop-media-queue.ts` (10S.63), `lib/media-queue-store.ts` (10S.63) |
| New code | `lib/video-deferred-signed-playback.ts`, `lib/video-update-read.ts`, `lib/media-log-diagnostics.ts` (10S.63) |
| New tests | `lib/video-deferred-signed-playback.test.mjs`, `lib/video-update-read.test.mjs`, `lib/media-queue-timestamp.test.mjs` (10S.63), `lib/media-log-diagnostics.test.mjs` (10S.63), `lib/video-view-increment-proposal.test.mjs` (10S.63) |
| New assets | `public/images/mdb-default-artist-banner.jpg`, `public/images/mdb-entry-background.jpg` |
| Docs / proposals | this audit; `docs/audits/proposals/` — watcher patch and atomic-view-increment proposal (md, sql, rollback, staging test) (10S.63) |
| Added in 10S.64 | Modified `lib/use-desktop-media-queue.ts` (D6). New test `lib/media-queue-catalog-prune.test.mjs`. Imported from main-checkout WIP (hash-verified copies): `lib/android-staging-isolation{,.test}.mjs`, `lib/android-webview-network-watch{,.test}.mjs` (+ D4 patch), `scripts/watch-android-webview-network.mjs`, `scripts/run-staging-dev.mjs` (hardened version) |
| Added in 10S.65 | Modified `lib/orphan-media-refs.ts` (D9), `lib/video-deferred-signed-playback.ts` (D7 record-level eligibility); further changes to `app/page.tsx` (D9, D8), `lib/desktop-media-queue.ts` and `lib/media-queue-store.ts` (D7). New code `lib/video-view-session.ts` (D8). New tests `lib/media-queue-deferred-video.test.mjs`, `lib/catalog-pruning-stale-snapshot.test.mjs`, `lib/video-view-session.test.mjs` |
| Added in 10S.66 | Modified `app/api/notifications/route.ts` (D10, one line plus a constraint comment). New test `lib/notifications-route-event-key.test.mjs` |
| Not part of the change | `node_modules` (symlink to main checkout; must not be committed); `next-env.d.ts` (rewritten by `next dev`, same change as in main WIP) |

---

## 14. Phase 10S.64 — D2/D3 device re-test and D4 worktree integration

Same worktree and branch, HEAD `0f788aaa…`, 0 commits, nothing staged. Staging only (`jzlegcbotqfzevtczwhx`). No Production request, migration, SQL, credential change, commit, push or deploy.

**Evidence classes:**
- **DEVICE-CONFIRMED**: observed on the USB-connected phone in the staging app (`com.digitalmusicdatabase.app.staging`), through DevTools network capture and the server log;
- **SERVER-ONLY**: staging API responses read on the host;
- **CODE/TEST**: offline.

### 14.1 D4 integration and session setup

- The watcher, isolation library and staging launcher exist only in main-checkout WIP. They were copied into the worktree (SHA-256 identical to main), and the D4 patch was applied with `git apply` to the **worktree copy only**.
  - Watcher tests: **21/21 PASS**. Isolation test: PASS.
  - The host-less `android-webview-video-poster:` form is ignored. Hosted variants, Production hosts, other Supabase refs, Stripe, analytics and unrelated hosts still STOP (the 19 must-STOP cases).
- **Main-checkout WIP must be reconciled** with the patched worktree copies when committed: the main watcher is still `5c0d242c…` and its test `a12c8caf…`.
- Session method (the 10S.62 method, rebuilt from scratch):
  - all processes were systemd user units;
  - dev server on `127.0.0.1:3010`, with a loopback pacing relay on `:3011` (host USB workaround H1) and `adb reverse tcp:3010 → tcp:3011`;
  - DevTools forward `:9333` for the watcher and a read-only probe;
  - a liveness monitor;
  - all logs mode 600 and redacted.
- A temporary `.env.staging.local` (mode 600) was copied from the main app folder. The clone-root copy is stale and fails preflight.
- Staging identity verified three ways:
  - preflight PASS (server/browser resolvers `preview-staging jzlegcbotqfzevtczwhx`);
  - in-app auth storage ref `jzlegcbotqfzevtczwhx` only;
  - watcher destinations: only `localhost:3010` and `jzlegcbotqfzevtczwhx.supabase.co` (http/ws/https/wss).
- **Watcher STOP events: 0.** The Play Store app was not touched (§14.5).

### 14.2 D2 — queue save and reload (DEVICE-CONFIRMED for songs)

| Step | Result |
|------|--------|
| Add / remove / reorder / select songs (2 rounds) | **17 × `PUT /api/media-queue` 200**, 0 errors. Every item's `createdAt` was `null`; **no relative label** (`"5d ago"`) was ever sent |
| First reload (pre-fix code) | `GET` 200 returned the 3 saved songs, then the client sent **`PUT` with `items=0`** and wiped the queue → **new defect D6** |
| D6 root cause | `reloadSongLibraryFromSupabase` / `reloadVideoLibraryFromSupabase` build the catalog from the *other* media list captured in a stale closure, then call `pruneCatalogOrphans(songIds, videoIds)`. After a reload, the video loader sees an old `songs` list, treats every queued song as an orphan, and persists `[]` (`allowEmptyPersist`) |
| D6 fix | `pruneCatalogOrphans` accepts `null` for a type, meaning "not freshly loaded, keep". The song loader prunes songs only; the video loader prunes videos only. Test `lib/media-queue-catalog-prune.test.mjs` passes, and fails against HEAD |
| Re-test with fix: 4 songs saved | `[d8f4002a, 6a8d025f, 531206ee, a8c41f12]`, activeIndex −1, PUT 200 ×4 |
| Reload 1 | `GET` 200 → same 4 songs, same order. **No PUT afterwards** |
| Reload 2 | `GET` 200 → same 4 songs, same order. **No PUT afterwards**. The app's local queue copy matches with 0 duplicates |
| Video items in queue | **Not tested — blocked by D7** |

**D9 (suspected, not fixed):** the same two loaders also prune Recently Played (`normalizeRecentForSongs`) and playlists (`pruneOrphanPlaylists`) with the stale catalog. Both are persisted through `POST /api/user-music-state`, so the same loss pattern may apply there. Needs a scoped fix and a device test.

### 14.3 D3 — logging privacy (DEVICE-CONFIRMED)

- **Additional leaks found and fixed in 10S.64.** The 10S.63 fix had missed these sites, which the device probe then caught:
  - `[video playback probe]` and `[video playback storage fallback probe]` logged the raw `storagePath`;
  - `[mobile video debug] selected video probe` logged it too;
  - the `logVideoElementState` console payload logged `storage_path`;
  - `[mobile video] exact media error` logged the **signed URL with its token** (`src` / `currentSrc` / `finalVideoUrl`) plus the path. It is now wrapped in `redactSignedUrlsForLog` with `hasStoragePath`, and keeps `errorCode`, `errorMessage`, `networkState`, `readyState` and `canPlayType`, so genuine failures remain diagnosable.
- **New static guard** (`lib/media-log-diagnostics.test.mjs`):
  - scans every `console.*` call in `page.tsx` and `desktop-media-queue.ts`;
  - fails if a call contains a raw path key (two labelled exceptions: the genuinely-missing-URL warning and the upload-failure log);
  - fails if a call mentions a media URL without `redactSignedUrlsForLog`.
  - HEAD has 8 path calls and 17 unredacted media-URL calls; the worktree has 0.
- **Device session:**
  - 2 videos × 2 switches (d04872f4 → d515c819 → d04872f4 → d515c819): every sample `MATCH` (22), 0 `MISMATCH`, all played (`PLAYING`, t = 5–10 s);
  - `POST …/playback` 200 ×8 (one benign cancel on a switch);
  - Recently Played POST 200 ×18;
  - `[video normalize]` warnings: **0**;
  - probe sensitive console hits after the fix: **0**; the single hit is a buffered message from before the reload, emitted by the pre-fix code.
- **Logs:** server, relay, watch, probe, liveness and logcat contain **0** signed URLs, `token=` parameters, JWTs or secrets. The only pattern hit was the preflight label text "service_role JWT", which contains no key.
- **D8:** six view `PATCH`es (all 200) for four selections. `d04872f4` went 9 → 12 and `d515c819` 11 → 14. Two of the four selections sent the PATCH twice, about 2–3 s apart.
- **Intentionally unchanged** (documented, not client-console logs):
  - the user-initiated debug report/clipboard snapshot;
  - `AUDIO UPLOAD SIGNED PREPARE FAILED` (the uploader's own path);
  - server operator error logs in `api/audio`, `api/sales/download`, `api/video-upload` and `media-delete-lifecycle`.
- **10S.62 signed-video playback results are unchanged.** 10S.64 re-observed switching playback; it did not re-grade 10S.62.

### 14.4 D7 — video Add to Queue requires an immediate URL (root cause, not fixed)

**Device:** the toast "This video has no playable URL and cannot be queued.", the Queue page showing "No videos in queue", and the console warning `[media-queue] video normalize failed — no playable URL` (×2). No PUT was sent. **Video queueing NOT PASSED.**

**SERVER-ONLY:** both staging videos have an empty `video_url` and a non-empty `storage_path`. This is the intended private-bucket design: the signed URL exists only after `POST /api/videos/{id}/playback`.

**Root cause:** queue items predate the 10S.60 deferred flow and still require a durable playable URL at four layers.
1. `normalizeVideoToQueueItem` (`lib/desktop-media-queue.ts`) rejects the item when `resolveVideoPlayableUrl` returns `""`. For private-bucket projects that resolver deliberately skips public bucket URLs and never builds one from `storage_path`, so a private video always resolves to `""`.
2. `isMediaQueueItem` requires a non-empty `playableUrl`. `uniqueMediaQueueItems` uses it on the client, in `PUT /api/media-queue` (route input) and in `rowToItem` (server read). So even an accepted URL-less video would be silently dropped from state, the save and hydration.
3. Songs avoid this through a stable proxy URL (`/api/audio?path=…`). Videos have no equivalent, by design: signed URLs must not be stored.
4. Playback is **not** the obstacle. `playQueuedMediaItem` passes `storagePath` to `playVideo`, which already plans `deferred-signed` when the URL is empty and the id/path are eligible (`planVideoPlayStart`).

**Proposed fix (not implemented):**
- Accept a video queue item with `playableUrl: ""` only when it is deferred-signed eligible (UUID id + storage path + private-videos policy).
- Mirror that rule in `isMediaQueueItem` for `mediaType: "video"`.
- Never persist a signed URL: strip any `isSignedStorageUrl` value from `playableUrl` before enqueue and at the store boundary.
- Keep the existing UI and toast for genuinely unplayable videos.
- No migration is needed: `user_media_queue_items.playable_url` is `text not null default ''`.
- Device test: queue a private video, reload twice, play it from the queue, and confirm the signed request happens and no signed URL appears in the PUT body.

### 14.5 Cleanup (verified)

- All six units are inactive, with no adb reverse or forward left; ports 3010, 3011 and 9333 are free.
- The temporary worktree `.env.staging.local` was confirmed identical to its source, then shredded. The main app-folder file is untouched. No `.env*` remains in the worktree.
- All `<scratch>` logs and tooling, and the recovered 10S.61/62 scripts, were shredded.
- Device setting `stay_on_while_plugged_in=7`, the original value (never changed).
- The Play Store app fingerprint is identical before and after: install/update 2026-12-09 10:19:12, installer `com.android.vending`, versionCode 1 / 1.0.0, same code path, not running. The staging app was not reinstalled (last update 2026-12-18 16:55:40).
- Main checkout: HEAD `0f788aa`, 14 staged / 41 unstaged / 240 untracked (unchanged). Watcher and isolation hashes are unchanged.

### 14.6 Validation (10S.64) and D1 status

| Check | Result | Baseline |
|-------|--------|----------|
| Unit tests (`lib/*.test.mjs`, network guard + alias hook) | **46/54 PASS** | Same 8 baseline failures as 10S.63 (`moderation-status`, `producers-route-privilege`, `public-beta-authenticated-lock-routes`, `public-beta-payment-freeze`, `public-beta-ringtone-owner-lock`, `signup-account-activation`, `signup-resume-needs-legal-route`, `supabase-auth-client-surface`); **0 new** |
| Watcher / isolation | 21/21; PASS | — |
| Queue / logging / deferred / private media | `media-queue-timestamp`, `media-queue-catalog-prune`, `media-log-diagnostics`, `video-deferred-signed-playback`, `video-update-read`, `video-view-increment-proposal`, `private-media-delivery` all PASS | — |
| TypeScript | **0 errors** | — |
| ESLint | `page.tsx` 24 / 77, unchanged. `use-desktop-media-queue.ts` 6 `react-hooks/refs`, identical lines at HEAD. Others 0 | **0 new** |

**D1 (not applied; no SQL executed anywhere).** Still required:
1. Owner approval to apply the forward migration on **staging**.
2. Staging validation:
   - run `phase-10s63-atomic-video-view-increment.staging-test.sql` (rolled-back transaction) and the 20-session concurrency procedure;
   - confirm the `+1` per `play_id`, replay rejection, and RLS-equivalent access;
   - confirm rollback.sql drops only the new objects.
3. A route/client change with fallback. It should also resolve D8 by sending one `play_id` per selection.
4. A separate owner approval for the **Production** migration (`video_view_events` table + `increment_video_views` function, `service_role` only).

---

## 15. Phase 10S.65 — deferred video queue (D7), catalog pruning (D9), duplicate view updates (D8)

Same worktree and branch, HEAD `0f788aaa…`, 0 commits, nothing staged. Code and offline tests only (**CODE/TEST**). No device result in this section is upgraded. No Production request, SQL, migration, database or storage change, commit, push or deploy. The 10S.62 signed-playback results (§9) and the 10S.64 D2/D3/D6 device results (§14) are unchanged.

### 15.1 D7 — URL-less private videos in the queue (fixed, CODE/TEST)

**Paths traced:** card Add to Queue → `normalizeVideoToQueueItem` → `isMediaQueueItem` / `uniqueMediaQueueItems` (client state) → `PUT /api/media-queue` (`uniqueMediaQueueItems` on the input) → `toRow` (`playable_url` `text not null default ''`) → `rowToItem` (read) → hydrate / localStorage revive (`reviveStoredQueueItem` → `normalizeVideoToQueueItem`) → `playQueuedMediaItem` → `playVideo` → `planVideoPlayStart`.

**Fix:**
- New `isDeferredSignedVideoQueueCandidate` (queue module) delegates to the existing playback rule through the new record-level `isDeferredSignedPlaybackRecordEligible` (`lib/video-deferred-signed-playback.ts`): UUID id, non-empty storage path, private-videos policy on (`isPrivateVideosBucketPlaybackRequired`, locked project refs), and not a podcast record. Nothing new is enabled: the same rule already decides deferred signed playback.
- `normalizeVideoToQueueItem` accepts an empty `playableUrl` only for such candidates. Everything else keeps the existing error and toast.
- `isMediaQueueItem`: any item with a URL must not carry a signed URL; a URL-less item passes only if it is a video and a deferred candidate. Songs still need a URL.
- **No signed URL or token is ever stored:**
  - `resolveVideoPlayableUrl` / `resolveSongPlayableUrl` skip signed candidates;
  - the new `withoutSignedQueueUrls` clears signed values from every URL field (songs fall back to the `/api/audio?path=` proxy);
  - it runs inside `uniqueMediaQueueItems` (client state and the `PUT` route) and in `rowToItem` (server read).
- Playback is unchanged: a queued URL-less video reaches `playVideo` with its id and storage path, and `planVideoPlayStart` returns `deferred-signed`, i.e. the existing `POST /api/videos/{id}/playback` flow (§9).
- API shape and schema unchanged; no migration.
- `verify:podcasts` (Phase 2F) forbids the word `podcast` in the queue module, so the podcast exclusion lives in the eligibility module. The D7 test asserts this.

**Test** `lib/media-queue-deferred-video.test.mjs` (staging project URL in the test env):
- an eligible URL-less video survives normalize → enqueue → `PUT` body → route validation → row → `rowToItem` → hydrate, twice, plus the localStorage revive;
- the queued item plans `deferred-signed`;
- a signed URL is stripped at enqueue, in the `PUT` body and in the row; a signed song URL becomes the proxy URL;
- rejected: no storage path, non-UUID id, podcast record or type, upload-API URL, missing id, null path, URL-less song, unknown or unset project;
- a durable public URL is kept;
- static wiring of the store, route and `playQueuedMediaItem`.

### 15.2 D9 — stale-catalog pruning of Recently Played and playlists (fixed, CODE/TEST)

**Root cause (confirmed from code):**
- `runDesktopRemoteBootstrap` runs the song, video and album loaders in parallel from one captured render, so each loader sees the other lists as they were at startup (`DEFAULT_SONGS` / `[]`). Each one rebuilt Recently Played (`normalizeRecentForSongs`) and playlists (`pruneOrphanPlaylists`) against all three lists, so a song refresh could drop every video and album entry, and vice versa.
- The playlist and song-likes loaders that run afterwards had the same stale `songs` / `videos`.
- The result is persisted through `POST /api/user-music-state`, which is the same loss pattern as D6.

**Fix (D6 principle — each loader prunes only the type it just loaded):**
- `lib/orphan-media-refs.ts`: new `buildPartialCatalogIdSets`. A `null` set means "not loaded, keep", and unknown entry types are kept. `pruneOrphanRecentEntries`, `pruneOrphanIdList` and `pruneOrphanPlaylists` accept these partial sets.
- `app/page.tsx`:
  - a `loadedCatalogsRef` records the lists each loader has actually loaded;
  - the song, video and album loaders pass only their own fresh list (`null` for the others);
  - the playlist, song-likes and user-music-state loaders and the snapshot effect read `loadedCatalogsRef`, never a closure copy;
  - local bootstrap normalizes with no catalogs (keep everything).
- Deletion still works: once a type's catalog is loaded, its missing records are pruned exactly as before. Access control is unchanged, because the catalogs come from the same access-filtered APIs.

**Test** `lib/catalog-pruning-stale-snapshot.test.mjs`:
- a contrast case reproduces the old loss;
- songs survive the video loader, and videos and albums survive the song loader;
- mixed Recently Played and mixed playlists survive each loader;
- a deleted song, video or album is still pruned by its own loader;
- all three loader orders converge;
- nothing loaded keeps everything, including snapshots;
- static wiring of every `page.tsx` call site (`buildCatalogIdSets(` must be absent).

**Noted, not changed:**
- the song loader still prunes `libraryIds` by song id before the video loader migrates legacy video ids;
- local-bootstrap liked/followed ids are filtered by `DEFAULT_SONGS`; the server reload replaces them.

### 15.3 D8 — duplicate view updates (fixed, CODE/TEST)

**Trace:**
- `playVideo` sends exactly one `PATCH /api/videos/{id}` per call, and it is the only caller (one `{ views: nextViews }` body in `page.tsx`). The route ignores the client number and writes stored value + 1.
- No effect, retry or lifecycle callback calls `playVideo`, and card handlers fire once.
- In 10S.64 the duplicates were a **second `playVideo` call for the same video 2–3 s later, while its signed URL was still pending**. The probe saw the playback `POST` cancelled and restarted, which matches a repeated tap or a second selection handler on the still-loading card. Each call counted as a new view.

**Fix:**
- New `lib/video-view-session.ts`: a session opens on the first counted play of a video. It ends when the video ends (`handleVideoEnded`), when another video starts, or when other media takes over (an effect on `activeMediaType` / `activeVideo.id`, with no state updates).
- In `playVideo`, `countsAsView = !podcastEpisode && session.shouldCountPlay(id)` gates both the optimistic `+1` and the `PATCH`. Podcast behaviour is unchanged (never counted).
- Re-selection, re-render or signed-URL retry inside a session sends nothing. A replay after the video ended, a switch A → B → A, or a play after a song counts again.
- **Limits:** client-side, per page instance. A second tab, a reload or a concurrent client still sends its own update, and concurrent increments can still be lost (read-then-write, **D1**, separate optional proposal §11.4; not applied).

**Test** `lib/video-view-session.test.mjs`:
- the 10S.64 sequence A, B, B, A, A, B gives 4 updates, not 6;
- repeated selection gives 1;
- end/replay, other media and A → B → A count again;
- empty ids are ignored and sessions are per instance;
- static wiring: the PATCH and the `+1` are gated, there is one PATCH call site, the end hooks exist, and a failed start (`missing-url`) never opens a session.

### 15.4 Validation (10S.65), against HEAD `0f788aa`

| Check | Result | Baseline / comparison |
|-------|--------|-----------------------|
| Focused tests | D7, D9 and D8 tests PASS; `media-queue-catalog-prune`, `media-queue-timestamp`, `media-log-diagnostics`, `video-deferred-signed-playback`, `video-update-read`, `video-view-increment-proposal` PASS | — |
| Unit tests (`lib/*.test.mjs`, network guard + alias hook) | **49/57 PASS** | The same 8 baseline failures as 10S.63/64; **0 new** |
| TypeScript | **0 errors** | — |
| ESLint, changed files | `page.tsx` 23 errors / 77 warnings (HEAD 24 / 77). The one removed finding is `set-state-in-effect` on the snapshot effect, which now reads `loadedCatalogsRef`. `use-desktop-media-queue.ts` 6 `react-hooks/refs` (same lines as HEAD). All other changed files 0 | **0 new** |
| Verifiers (isolated copies of the worktree and a HEAD export, network-guarded, no env files) | PASS in both: `private-media-delivery`, `save-queue`, `add-queue-to-existing-playlist`, `queue-playlist-deduplication`, `queue-playlist-modal-mobile-fit`, `queue-playlist-auth`, `player-autoplay`, `podcasts`, `media-download`, `desktop` | `podcasts` failed at first in the worktree (podcast word in the queue module); fixed and re-run PASS |
| Verifiers failing in both | `layout`, `library-album-save`, `playback`, `queue`, `queue-boundaries`, `queue-controls`, `queue-scroll` | **Byte-identical output at HEAD** (frozen-layout CSS checks, album save controls, no Playwright browser); pre-existing |

`next-env.d.ts` is not part of the change set. The main checkout was not touched.

### 15.5 Staging device test (prepared, not yet run)

Until the user runs it, D7, D8 and D9 stay **CODE/TEST** only.

**Session (10S.62/64 method, rebuilt):**
- systemd user units `mdb-10s65-{server,relay,watch,probe,logcat,liveness}`; all logs mode 600 and redacted;
- temporary worktree `.env.staging.local` (mode 600, byte-identical copy of the main app-folder file, git-ignored);
- dev server `127.0.0.1:3010` via `run-staging-dev.mjs` (`env -i`), pacing relay `:3011`, `adb reverse tcp:3010 tcp:3011`;
- watcher on DevTools `:9333` (Production / Vercel / Stripe / email / push / unrelated hosts force-stop the app);
- read-only probe;
- the liveness monitor pauses the session (removes the reverse; stops server, relay and probe) if the watcher stops.

**Checks before handing over (all PASS):**
- staging preflight PASS (18 checks; both resolvers `preview-staging jzlegcbotqfzevtczwhx`);
- page origin `http://localhost:3010`; auth storage ref `jzlegcbotqfzevtczwhx` only; staging test user;
- watcher destinations only `localhost:3010` (http/ws) and `jzlegcbotqfzevtczwhx.supabase.co` (https/wss); 0 STOP;
- the two staging videos are URL-less with a storage path, not podcasts (views 12 and 14, as left by 10S.64);
- after the session reload:
  - the 4 saved songs returned in order with 0 duplicates and no `PUT`;
  - Recently Played kept its 7 mixed entries (4 songs, 2 videos, 1 podcast);
  - 0 view `PATCH`es;
- 0 signed URLs, tokens, JWTs, keys, serials or emails in any session log; 0 sensitive request bodies or console messages;
- Play Store app not running and fingerprint unchanged; main checkout unchanged.

**Notes:**
- The relay and probe units first failed (no `node` on the unit `PATH`). They were restarted with an absolute path and the page was reloaded once over DevTools; the watcher was attached throughout.
- The test user currently has **no playlists**. The playlist check needs a staging playlist holding one song and one video.
- `next-env.d.ts` is rewritten by `next dev` and will be reverted at cleanup.

### 15.6 Device run 1 — interrupted by host USB drop (H1); session paused safely

**What happened:**
- At 17:31:00 the app was streaming a song (`GET /api/audio`) through the USB reverse tunnel.
- The kernel logged `ehci-pci: swiotlb buffer is full (sz: 311296 bytes)`. adb went to `none` at 17:31:03, then `offline`.
- The watcher reported `VISIBILITY LOST` (`NETWORK_WATCH_RESULT=INCOMPLETE`).
- At 17:31:13 the liveness monitor paused the session as designed: reverse removed; server, relay and probe stopped.

**Cause:** the adb server (running since 12:33, before this phase) was started **without `ADB_LIBUSB=1`**, the H1 mitigation established in 10S.59. The relay's pacing (16 KB / 1 ms) does not stop adb from coalescing a media stream into one large USB transfer.

**Monitored evidence up to the drop:**
- watcher destinations only `localhost:3010` (http/ws) and `jzlegcbotqfzevtczwhx.supabase.co` (https/wss); **0 STOP**;
- the probe and server log show **no `PUT /api/media-queue`, no playlist write and no view `PATCH`** in the monitored window. Only `POST /api/user-music-state` ×3, `POST /api/recently-played` ×1 and `POST …/playback` ×1 (the restored video; 200, no view update) were sent;
- Recently Played kept 7 mixed entries (4 songs, 2 videos, 1 podcast) through the reload, with a song play moved to the front.

**Consequence:**
- The user's queue additions and playlist were made after the drop, unmonitored, with the session server stopped, so they were **not saved to staging**.
- The persistence, playback and view-count steps were **not run**: monitoring had been lost.

**Results:**

| Item | Result |
|------|--------|
| D7 | **NOT TESTED** |
| D9 | **NOT TESTED** (reload retention of mixed Recently Played observed once) |
| D8 | **NOT TESTED** |

**Cleanup:**
- all units stopped; ports free;
- the worktree `.env.staging.local` copy was confirmed identical to its source, then shredded; main file untouched;
- `next-env.d.ts` restored to HEAD;
- the redacted session logs stay in `<scratch>` (mode 700/600, scanned: 0 signed URLs, tokens, JWTs, keys, serials, emails or storage paths);
- main checkout unchanged.
- The Play app could not be re-checked (adb offline).

**To resume:**
- restart the adb server with `ADB_LIBUSB=1` and stricter relay pacing;
- re-verify isolation, then redo the queue/playlist steps under monitoring.

### 15.7 Device run 2 — monitored, completed (DEVICE-CONFIRMED where stated)

**Session:**
- adb server restarted with `ADB_LIBUSB=1`; the phone reconnected without a prompt;
- relay pacing 16 KB / 4 ms; the probe also tracks playlist requests;
- the watcher attached **before** the device reverse was added, so the whole session was monitored.

**Isolation (held for the whole run):**
- preflight 18/18 PASS;
- page origin `http://localhost:3010`; auth ref `jzlegcbotqfzevtczwhx` only;
- watcher origins only `http(s)/ws(s)` on `localhost:3010` and `jzlegcbotqfzevtczwhx.supabase.co`; **0 STOP**, 0 visibility loss;
- liveness: 0 alerts; kernel USB errors: **0**;
- Play app never running.

**Setup (user, monitored):**
- **Queue:**
  - the user added `d515c819` and `d04872f4` (both URL-less private videos) via Add to Queue;
  - every save was `PUT /api/media-queue` 200 with the video item **`-url`** and **0 signed URLs**;
  - the user then pruned the queue; final queue: `[video d04872f4, song d8f4002a]`.
- **Playlists:** the user created two playlists: `5b686b04` (2 songs) and `66a412e0` (2 videos). No single playlist held both types.
- **Earlier attempt:** the first setup round registered playlist activity only, with no Add to Queue (confirmed from the console: `normalizeVideoToQueueItem` logs on every call).

**Reloads (DevTools `Page.reload`, ~60 s each; 3 reloads):**
- every `GET /api/media-queue` returned `[v:d04872f4 -url, s:d8f4002a]`: same order, 0 duplicates, 0 signed URLs;
- **no `PUT` after any reload** (9 PUTs in the session, all user-driven);
- `GET /api/playlists` returned `66a412e0 s0 v2` and `5b686b04 s2 v0` each time;
- Recently Played kept its 7 mixed entries (songs, videos, podcast) each time;
- **0 view `PATCH`es caused by a reload.** Each reload's only video request was the restored active video re-fetching its signed source (`POST …/playback` 200).

**Queued-video playback (D7):**
- the user played the video from the Queue page;
- native `playing` about 1 s after selection; played ~10 s, paused at 9 s, no media error;
- the element source (inspected in-page, returning booleans only) was a **signed URL on `jzlegcbotqfzevtczwhx.supabase.co`, bucket `videos`**;
- the only signed URLs requested this session came from `POST /api/videos/{id}/playback` for the selected videos, i.e. the existing deferred flow (here served from the per-video signed-URL cache filled at reload);
- one view `PATCH` 200 (12 → 13); the queue was saved with `activeIndex 0`, still URL-less.

**View updates (D8), 11 `playVideo` calls in total (`[video selected]` log) → 10 `PATCH`es:**
- **in-session re-selection suppressed:** `d04872f4` was re-selected at 18:21:42 while its play session was active, giving **0 PATCH**. The code before the fix would have sent one;
- **genuine replay after completion counted:** `d515c819` ended (18:20:30–18:20:49), then the user replayed it at 18:20:52, giving 1 PATCH (15 → 16);
- **auto-advance** to the other video after it ended: 1 PATCH (a new play);
- **switches A → B → A** (6 calls within ~95 s, alternating because Recently Played reorders on every play): 6 PATCHes, one per switch, **no play sent two**;
- rapid play/pause tapping on the player controls: 0 PATCH;
- server counts match the requests exactly: `d04872f4` 12 → 17 and `d515c819` 14 → 19 (5 PATCHes each). No lost increments were observed; there was no concurrent writer, so this says nothing about D1.
- **Not reproduced on device:** re-selecting the *same* video while its signed URL is still loading (the exact 10S.64 pattern). The first attempt's extra taps never reached `playVideo` (the player covered the card); in the second, Recently Played reordering made each "second entry" tap pick the other video. This case is covered by `lib/video-view-session.test.mjs` only. A future attempt should re-tap the same item on the **Queue** page, whose order does not change on play.

**Privacy:**
- 0 signed URLs, tokens, JWTs, keys, serials, emails or storage paths in any session log (run 1 and run 2);
- 0 sensitive request bodies or console messages.

**Results:**

| Item | Result |
|------|--------|
| D7 | **DEVICE-CONFIRMED**: URL-less private video queued, saved without a URL or signed URL, survived 3 reloads in order, played from the Queue through the signed flow |
| D9 | **DEVICE-CONFIRMED for the tested scope**: mixed queue, mixed Recently Played, and a song playlist plus a video playlist all intact across 3 reloads. A single playlist holding both types was **not tested** |
| D8 | **Partly device-confirmed**: one update per play across 11 calls, in-session re-selection suppressed, replay counted. The same-video re-selection during signed-URL loading was **not reproduced on device**. D1 (concurrent database increments) remains separate and not applied |

**Cleanup (verified):**
- all `mdb-10s65-*` units stopped; reverse and forward removed; ports 3010, 3011 and 9333 free;
- worktree `.env.staging.local` confirmed identical to its source, then shredded; main file untouched;
- `next-env.d.ts` restored to HEAD;
- session logs and tooling in `<scratch>` shredded after this record was written;
- Play app fingerprint unchanged (install/update 2026-12-09 10:19:12, `com.android.vending`, versionCode 1 / 1.0.0, same code path, not running); `stay_on_while_plugged_in=7`; the staging app was not reinstalled;
- main checkout HEAD `0f788aa`, 14 staged / 41 unstaged / 240 untracked, watcher/isolation hashes unchanged;
- the adb server stays running with `ADB_LIBUSB=1` (host-only).

### 15.8 Session 3 — "TypeError: Failed to fetch" on load (operational, not a code defect)

**Symptom:** after the session was reported ready, the phone showed a Next.js runtime error `TypeError: Failed to fetch` from `executeDesktopProtectedRequest` / `desktopProtectedActionFetch`.

**Request traced:** `lib/desktop-protected-action-pipeline.ts` (unchanged against HEAD) is the shared pipeline for authenticated API calls on every platform, including Android WebView. It is not a desktop-only code path. It fetches a relative same-origin `/api/...` path (here `http://localhost:3010`) with `mode: "same-origin"`, `redirect: "error"` and fresh auth headers, and rethrows the browser's network `TypeError`. The calls at startup are the protected bootstrap reads, such as notifications, founding access, queue and music state.

**Root cause:** the staging app process restarted at 18:54:09 (new process id). The watcher is bound to the old process's DevTools socket, so it lost visibility. As designed, liveness then paused the session at 18:54:24: it stopped the server and relay and removed the adb reverse. The new process's same-origin fetches were refused at the transport level, which surfaced as "Failed to fetch". URL, route and authentication were not involved: all 25 requests that reached the server returned 200.

**Fix:** session tooling only; no repository code changed.
- Liveness now records the staging process id and alerts on a change, because the watcher cannot follow a restart.
- Reloads are done over DevTools (`Page.reload`), which keeps the same process.
- Regression coverage for the safety behaviour already exists in the watcher tests ("losing the DevTools endpoint reports visibility lost", 21/21 PASS); the isolation tests also pass.

**Re-verification (session 3, same process):**
- preflight 18/18 PASS, resolver `jzlegcbotqfzevtczwhx`;
- one DevTools reload: 1 document load, 46 API OK, 0 API failures, 0 4xx/5xx, 0 exceptions, 0 "Failed to fetch";
- origins were `localhost:3010` and `jzlegcbotqfzevtczwhx.supabase.co` only, with 0 STOP events;
- 0 kernel USB errors.

The only console output was two warnings that are not part of this fix: multiple GoTrueClient instances, and the music-state bootstrap continuing after its 2000 ms boot timeout while its fetch finished in the background.

### 15.9 Session 3 — remaining D8/D9 checks and new defect D10

The session was the same as §15.8, with the same app process throughout, 0 liveness alerts, 0 STOP events and staging-only origins. Additional read-only DevTools listeners were used:
- the `[video selected]` console line (no arguments read);
- video view and playback request status;
- the `error` field of failed `POST /api/notifications` responses only (redacted).

**D9, a single playlist holding both types: DEVICE-CONFIRMED.** The user added the private video to a playlist that already held songs (`POST /api/playlist-items` 200). After a DevTools reload (44 API OK, 0 failures, 0 exceptions), the user confirmed the playlist still shows its songs and the video.

**D8, same-video re-tap from the Queue page: DEVICE-CONFIRMED.**
- The reload cleared the in-memory signed-URL cache, so the first selection fetched a fresh signed URL (`POST …/playback` 200 in 0.4 s).
- 9 `[video selected]` calls between 00:19:27 and 00:20:04 UTC produced 3 view PATCHes (all 200).
- Counted selections were at 00:19:27, about 00:19:45 and 00:20:00. Each is more than one video length apart (the video is 10 s), so no play counted twice. The other 6 selections, including re-taps 1.4–2.1 s apart, were suppressed.
- The server count moved 19 → 22 for `d04872f4`, matching the 3 updates.
- Not isolated: no second tap landed inside the 0.4 s signed-URL fetch. The fix does not depend on that window: `shouldCountPlay` is decided synchronously when the video is selected, before loading starts, and the unit tests cover it.
- Video `ended` events were not captured. Session boundaries between the counted selections are therefore inferred from timing, not observed.

**D10 — client notification creates fail (new, recorded only):**
- **Observed:** two `POST /api/notifications` returned 500 after the user's playlist adds, then a third during the D9 step. Authentication matched each time; the route logs nothing for these.
- **Cause (from the captured response):** `null value in column "event_key" of relation "notifications" violates not-null constraint`.
  - Migration `202607160005` adds `event_key text not null default ''`, with a unique index limited to `event_key <> ''`.
  - The `create` branch of `app/api/notifications/route.ts` always inserts `event_key: eventKey`. That value is `null` when the client sends no `eventKey`, and an explicit null overrides the column default.
  - No client `pushNotification` call sends an event key. Every client-created notification therefore fails: saved song, video or album; like; follow; playlist add; moderation report; copyright claim; support ticket.
- **Impact:** low. The call is fire-and-forget with `.catch(() => undefined)`. The notification appears in the in-app list until the next server reload, but it is never stored. This code is unchanged against HEAD and comes from shared migrations, so Production is expected to behave the same; Production was not tested.
- **Owner decision:** record only; no code change in this worktree.
- **Proposed fix (not applied):** in the `create` branch, insert `event_key: eventKey ?? ""`, or omit the column when there is no key. Add a regression test asserting that a create without `eventKey` never sends `null`. No migration is needed.

**Cleanup (verified):**
- all `mdb-10s65b-*` units stopped; reverse and forward removed; ports 3010, 3011 and 9333 free; no session processes left;
- worktree `.env.staging.local` confirmed identical to its source, then shredded; main file untouched;
- `next-env.d.ts` restored to HEAD;
- session logs and tooling in `<scratch>` shredded after this record was written;
- Play app fingerprint unchanged (install/update 2026-12-09 10:19:12, `com.android.vending`, versionCode 1 / 1.0.0, same code path, not running); `stay_on_while_plugged_in=7`;
- main checkout HEAD `0f788aa`, 14 staged / 41 unstaged / 240 untracked, watcher/isolation hashes unchanged;
- worktree HEAD `0f788aa`, 0 commits, nothing staged;
- the adb server stays running with `ADB_LIBUSB=1` (host-only).

---

## 16. Phase 10S.66 — D10 fix, watcher reconciliation review, release-readiness validation

This phase was code and offline tests only. There was no device session, no network access (every test ran under the offline network guard), and no Production, database or storage access. No migrations were run, and nothing was staged, committed or deployed.

### 16.1 D10 — client notification creates fail on `event_key` (fixed, CODE/TEST)

**Evidence for the root cause:**
- **Schema:** `supabase/migrations/202607160005_ringtone_phase4_processing_moderation.sql` adds `event_key text not null default ''`, plus `notifications_user_event_key_uidx` on `(user_id, event_key) where event_key <> ''`. No later migration changes the column.
- **Live staging error** captured in §15.9: `null value in column "event_key" of relation "notifications" violates not-null constraint`.
- **Code at HEAD:** in the `create` branch of `app/api/notifications/route.ts`, `const eventKey = body.eventKey ? String(body.eventKey).slice(0, 180) : null;` puts that value into the insert as `event_key`. An explicit `null` overrides the column default.
- **Callers:** no client `pushNotification` call in `app/page.tsx` sends `eventKey`, so every client-created notification failed.
- **Other code paths are not affected:**
  - `lib/ringtone-notifications.ts`, `lib/podcast-notifications.ts` and `lib/billing/subscription-service.ts` always send a non-empty key;
  - the ringtone legacy fallback omits the column, so the default applies.

**Fix (one line, no schema change):** `const eventKey = body.eventKey ? String(body.eventKey).slice(0, 180) : "";`, plus a one-line comment stating the column contract.
- The duplicate lookup still runs only when a key is supplied, because `''` is falsy.
- `''` is outside the unique index, so many keyless rows per user are allowed, as the schema intends.
- `mapRow` already returns `eventKey: null` for `''`, so the API response shape is unchanged.

**Regression test:** `lib/notifications-route-event-key.test.mjs`, run with `node --import ./scripts/register-producers-route-harness.mjs …`. It calls the real `POST` handler through the existing isolated route harness, which fakes the Supabase and auth modules and makes no network or database calls. It checks:
- the migration still declares `event_key text not null default ''`, so the test fails if the contract changes;
- `create` with no key, `eventKey: ""` or `eventKey: null` returns 200 and `ok: true`, inserts once with `event_key === ""`, and passes a NOT NULL plus default emulation of the column;
- a supplied key is preserved exactly, and a long key is trimmed to 180 characters;
- the pre-fix row shape (`event_key: null`) is rejected by the emulation;
- podcast notification creates are still refused (403, no insert).

**Result:** PASS on the worktree. **FAIL on a clean HEAD export** (`actual: null, expected: ''`), so the test catches D10.

**Not done:** device re-test. Production is expected to have the same defect (same route and migration) but was not accessed.

### 16.2 D7 / D8 / D9 status (unchanged code in 10S.66)

| Defect | Status | Remaining limit |
|--------|--------|-----------------|
| D7 URL-less private videos in the queue | **DEVICE-CONFIRMED** (§15.7) | None for the tested flow |
| D8 duplicate view updates | **DEVICE-CONFIRMED** (§15.7, §15.9) | No tap landed inside the 0.4 s signed-URL fetch; the count decision is made before loading starts. Play-session boundaries were inferred from timing, because `ended` events weren't captured. D1, concurrent increments, is separate and not applied |
| D9 stale-catalog pruning | **DEVICE-CONFIRMED** (§15.7, §15.9) | Tested on one account with small libraries; the partial-catalog path, where one catalog fails to load, is unit-tested only |

All their tests still pass (§16.4).

### 16.3 Watcher and staging-isolation reconciliation (review only; nothing copied)

| File | Main working tree | Main index | Worktree | Result |
|------|-------------------|------------|----------|--------|
| `lib/android-webview-network-watch.mjs` | `5c0d242c` | `dedeec39` | `a40378b1` | Worktree = main working tree + D4 patch |
| `lib/android-webview-network-watch.test.mjs` | `a12c8caf` | `edb91d62` | `4c4fd584` | Worktree = main working tree + D4 tests |
| `scripts/watch-android-webview-network.mjs` | `a9f4bed0` | `a9f4bed0` | `a9f4bed0` | Identical |
| `lib/android-staging-isolation.mjs` | `e03bc6af` | `e03bc6af` | `e03bc6af` | Identical |
| `lib/android-staging-isolation.test.mjs` | `13606fc7` | `13606fc7` | `13606fc7` | Identical |
| `scripts/run-staging-dev.mjs` | `8df4b291` | `c83d4e59` (= HEAD) | `8df4b291` | Identical to main working tree (main: unstaged change) |

None of these files exist at HEAD except `run-staging-dev.mjs`. In main, the first five are staged (`A`), and the two watcher files also carry unstaged edits (`AM`).

**The exact poster-scheme patch (D4)** is additions only: 82 added lines, 0 removed. In `lib/android-webview-network-watch.mjs`:
- new export `WEBVIEW_INTERNAL_OPAQUE_SCHEMES = new Set(["android-webview-video-poster:"])`;
- in `classifyRequestUrl`, after the `IGNORED_SCHEMES` check: `if (WEBVIEW_INTERNAL_OPAQUE_SCHEMES.has(url.protocol) && !url.host) return { verdict: "ignore", category: "webview-internal", origin: url.protocol };`.

The test file adds 4 tests:
- the opaque poster form is ignored and not counted as an allowed origin;
- 19 hosted or look-alike URLs still stop with the right category;
- a mid-session poster request does not stop the watch;
- a hosted poster URL to Production still stops and force-stops.

**Test counts:** worktree watcher 21/21 PASS; main watcher 17/17 PASS; isolation PASS in both.

**Patch file:** `diff -u` from main working tree to worktree for the two files, `git apply --check` clean against the main working tree (dry run only).

**Reconciliation plan (needs approval; not executed):**
1. Keep the main checkout as the owner of the watcher and isolation tooling. These files are already in main's release WIP, and `run-staging-dev.mjs` is a main WIP change.
2. With approval, apply only the D4 patch to the main working tree, as unstaged changes. Use `git apply` of the two-file diff; do not copy whole files, to avoid touching main's staged layer.
3. Verify that main's two files then hash to `a40378b1` / `4c4fd584`, that main's watcher test passes 21/21, and that the isolation test passes.
4. Exclude the worktree's copies from the worktree commit. These are `lib/android-staging-isolation{,.test}.mjs`, `lib/android-webview-network-watch{,.test}.mjs`, `scripts/watch-android-webview-network.mjs` and `scripts/run-staging-dev.mjs`. That avoids two commits adding the same files and creating merge conflicts. The worktree commit should then be the product fixes only (D2/D3/D6/D7/D8/D9/D10, signed playback, assets, tests, audit).
5. If the owner prefers that the worktree branch own the tooling, do the reverse: commit those files from the worktree, and unstage them in main before main's WIP commit. Either way, only one branch should add them.

### 16.4 Validation (10S.66) against a clean HEAD `0f788aa` export

Every run used the offline network guard. The HEAD export (`git archive`) used the same `node_modules` and the same flags.

| Check | Worktree | HEAD | Regression? |
|-------|----------|------|-------------|
| D10 regression test | PASS | FAIL (catches D10) | — (fix) |
| Full `lib` suite (`lib/*.test.mjs`, `lib/*/*.test.mjs`, harness per file header) | 56 / 63 PASS | 44 / 52 PASS | **None**: the 7 worktree failures fail identically at HEAD; HEAD's 8th is the D10 test |
| Focused D7/D8/D9/D10, queue, logging, signed playback, private media | All PASS: `notifications-route-event-key`, `media-queue-deferred-video`, `media-queue-catalog-prune`, `media-queue-timestamp`, `catalog-pruning-stale-snapshot`, `video-view-session`, `video-deferred-signed-playback`, `video-update-read`, `video-view-increment-proposal`, `media-log-diagnostics`, `private-media-delivery`, `producer-beat-private-delivery`, `sales-download-entitlement`, `license-pdf-entitlement{,-static}` | (new tests absent) | None |
| Payment/beta locks: `public-beta-payment-freeze`, `verify-public-beta-subscription-lock`, `verify-public-beta-ringtone-lock`, `public-beta-ringtone-owner-lock`, `public-beta-authenticated-lock-routes` | 5 / 5 PASS (sales 403 LOCKED, sponsor 503 LOCKED, payouts, subscriptions and ringtone purchase/download locked) | 5 / 5 PASS | None |
| 24 `verify:*` scripts (notifications, dashboard, podcasts, queue, playlist, playback, layout, private media, media download, staging video gate, beta support) | 12 PASS / 12 FAIL | 12 PASS / 12 FAIL | **None**: identical pass/fail set |
| TypeScript `tsc --noEmit` | 0 errors | 0 errors | None |
| ESLint, 27 changed code files | 25 clean; `app/page.tsx` 23 errors / 77 warnings (HEAD 24 / 77); `lib/use-desktop-media-queue.ts` 6 / 0 (HEAD 6 / 0) | — | **No new findings** (rule-by-rule comparison) |

**Pre-existing failures (identical at HEAD, not caused by this change set):**
- **`lib` tests:**
  - `moderation-status` (assertion);
  - `producers-route-privilege` (its harness mock lacks `PREVIEW_STAGING_SUPABASE_PROJECT_REF`);
  - `signup-account-activation` (expects `isCreatorSelfSignupEnabled`, which is in main WIP);
  - `supabase-auth-client-surface` (needs the anon key env);
  - the three beta-lock tests below, under the default runner.
- **Verifiers:** `notifications-nav`, `queue`, `queue-controls`, `queue-scroll`, `queue-boundaries`, `mobile-layout`, `library-album-save`, `playback`, `layout`, `public-beta-support` (platform-errors redaction), `notification-dropdown-layout`, and `staging-video-security-gate`. The gate needs `.env.staging.local`, which was removed in cleanup, as intended.

**Test-environment findings (not product defects):**
- **Missing harness:** `public-beta-payment-freeze` and `public-beta-ringtone-owner-lock` need `scripts/register-cleanup-protection-test.mjs` (plus `register-ts-test-loader.mjs` and `ts-test-import-loader.mjs`). These exist only as untracked files in the main checkout, so the tests cannot run from HEAD or from the worktree alone. For the table above they ran in `/tmp` scratch copies with those three harness files and main's WIP version of the freeze test.
- **Symlinked `node_modules`:** `public-beta-authenticated-lock-routes` fails whenever `node_modules` is a symlink, as it is in this worktree; main's own code fails the same way in a symlinked copy. `NextResponse` resolves as undefined. It passes with `node --preserve-symlinks`, or in the main checkout, which has a real `node_modules`.
- Both points must be addressed before CI relies on these tests: commit the harness files with main's WIP, and run CI on a real `node_modules`.

### 16.5 Worktree status (end of 10S.66)

- Branch `fix/phase-10s60-deferred-signed-video-playback`, HEAD `0f788aa`, 0 commits ahead, **nothing staged**.
- `git diff --stat HEAD`: 9 tracked files, 379 insertions, 187 deletions.
- `next-env.d.ts` is not in the change set (equal to HEAD after `tsc`).

| Status | Files |
|--------|-------|
| Modified (9) | `app/api/notifications/route.ts` (D10), `app/api/videos/[id]/route.ts`, `app/page.tsx`, `components/public-beta/mdb-public-entry.css`, `lib/desktop-media-queue.ts`, `lib/media-queue-store.ts`, `lib/orphan-media-refs.ts`, `lib/use-desktop-media-queue.ts`, `scripts/run-staging-dev.mjs` (main WIP copy, see §16.3) |
| New code | `lib/video-deferred-signed-playback.ts`, `lib/video-update-read.ts`, `lib/media-log-diagnostics.ts`, `lib/video-view-session.ts` |
| New tests | `lib/notifications-route-event-key.test.mjs` (D10), `lib/media-queue-deferred-video.test.mjs`, `lib/catalog-pruning-stale-snapshot.test.mjs`, `lib/video-view-session.test.mjs`, `lib/media-queue-catalog-prune.test.mjs`, `lib/media-queue-timestamp.test.mjs`, `lib/media-log-diagnostics.test.mjs`, `lib/video-deferred-signed-playback.test.mjs`, `lib/video-update-read.test.mjs`, `lib/video-view-increment-proposal.test.mjs` |
| Tooling copies from main WIP (§16.3) | `lib/android-staging-isolation{,.test}.mjs`, `lib/android-webview-network-watch{,.test}.mjs` (+ D4), `scripts/watch-android-webview-network.mjs` |
| Assets / docs | `public/images/` (2 images), this audit, `docs/audits/proposals/` |
| Must not be committed | `node_modules` (symlink) |

The main checkout was used read-only (hashes, diffs, `git apply --check`, test runs). It is unchanged: HEAD `0f788aa`, 14 staged / 41 unstaged / 240 untracked, watcher/isolation hashes `5c0d242c` / `a12c8caf` / `a9f4bed0` / `e03bc6af`.

### 16.6 Remaining blockers after 10S.66

1. **Owner approvals:**
   - Git author identity;
   - the commit split: worktree product fixes, versus main release WIP plus tooling (§16.3);
   - applying the D4 patch to main.
2. **CI prerequisites:**
   - commit the beta-lock test harness files (main WIP);
   - CI must use a real `node_modules`;
   - the 12 pre-existing verifier failures and 4 pre-existing `lib` failures need triage or owner acceptance before they can gate CI.
3. Then push, PR, CI, merge, Production deploy and Production verification, per the Production-first workflow (§13). This includes D10 on Production: a notification create should return 200.
4. Unchanged: Play Console (P0-5), video B5 plus `videos.public=false`, D1 (optional), owner marketplace probes.

## 17. Phase 10S.67A — release split, CI dependency install, release manifests (preparation only)

Nothing was staged, committed, applied or pushed. The main checkout was used read-only and is unchanged: 14 staged, 41 unstaged, 240 untracked (291 paths with all untracked files listed), watcher and isolation hashes `5c0d242c` / `a12c8caf` / `a9f4bed0` / `e03bc6af`. All test runs used scratch trees in `/tmp` under the offline network guard. The exact file lists are in [10S.67A release split manifest](./phase-10s67a-release-split-manifest.md).

### 17.1 Release split

| Release | Source | Base | Files | Contents |
|---------|--------|------|-------|----------|
| Product fix | Fix worktree | `0f788aa` | 25 (24 + the manifest document) | D2/D3/D6/D7/D8/D9/D10, 10S.60–62 signed video playback and the video read retry, local entry and banner images, their tests, this audit |
| Main release and tooling | Main checkout | `0f788aa` | 281 (plus 2 migrations if approved, §17.3) | Main WIP, the watcher and staging-isolation tooling with the D4 patch, beta-lock test harnesses, Android build and signing scaffolding, audit docs |
| Excluded | Both | — | 23 | Tooling copies in the worktree, D1 proposal, superseded patch, `node_modules`, main files the product release owns, `next-env.d.ts`, `supabase/.temp/*`, 2 migrations pending approval |

**Worktree review:** all 9 modified tracked files were inspected. Eight belong to the product fix. The ninth, `scripts/run-staging-dev.mjs`, is byte-identical to main's working tree (`8df4b291`), imports `lib/android-staging-isolation.mjs`, and is excluded from the product release with the other tooling copies. No hunk outside D2/D3/D6/D7/D8/D9/D10, signed playback, the video read retry or the image swap was found. A secret scan of both change sets found placeholders and a short test fixture only; no credential, signed URL or device serial.

**Ownership of shared files:** the product release owns `app/page.tsx`, `components/public-beta/mdb-public-entry.css`, both images and this audit. Main's `app/page.tsx` (`d4d5014e`) differs from HEAD only by the two image lines, which the worktree version contains. Main's edition of this audit (`03ba946e`, 10S.43) is superseded. The main release owns the tooling and the helpers (§16.3).

**D4 patch:** a 118-line patch with 82 added lines and 0 removed lines, covering the two watcher files only. `git apply --check` against main's working tree is clean. Applied in a scratch copy, the two files hash to `a40378b1` / `4c4fd584` and the watcher test passes 21/21. The patch has not been applied to main.

**Test helpers (main, untracked):**
- `scripts/register-cleanup-protection-test.mjs` imports `scripts/register-ts-test-loader.mjs`;
- that file registers `scripts/ts-test-import-loader.mjs`, which resolves `@/` and relative TypeScript paths using Node built-ins only;
- they are used by `verify:public-beta-locks` and by four committed tests (`public-beta-payment-freeze`, `public-beta-ringtone-owner-lock`, `public-beta-ringtone-download-entitlement`, `public-beta-subscription-visibility`).

These committed tests cannot run from any commit until the helpers are committed.

### 17.2 CI dependency install

- **Symlink root cause:** the route harness resolve hook returns `<root>/node_modules/next/server.js` without resolving the real path. Node's CommonJS loader caches the module under its real path, while the ES module wrapper reads it under the symlinked path, so `NextResponse` is `undefined`. This only affects symlinked `node_modules`; no harness change is needed for CI.
- **Install command:**
  - existing package manager npm;
  - `package-lock.json` v3;
  - Node 22.x (Next 16.2.6 requires `>=20.9.0`);
  - `npm ci --no-audit --no-fund` into a real `node_modules`.

  A clean install succeeded with network access. An offline install failed because the package `zod-validation-error` was not cached. The `ffmpeg-static` postinstall downloads its binary, so CI needs npm registry and GitHub release access. `package.json` and the lockfile were not changed. `npm ls` lists 5 `@emnapi`/wasm packages as extraneous although they are in the lockfile; this is an npm reporting issue and does not affect tests.
- **Checkout:** CI needs full git history, including `origin/main`. The test `verify-production-deploy-sha-ancestry` resolves `e541e7e` (the Production merge commit, which is not an ancestor of `0f788aa`) and `6535636`.
- **Generated Android config:** the last block of `lib/android-bundle-build-runner.test.mjs` reads the real `android/app/src/main/assets/capacitor.config.json`. That file is gitignored (`android/.gitignore:99`) and produced by Capacitor sync, so the test fails on every fresh checkout. It needs a decision: run sync before tests in CI, or skip that block when the file is absent.
- **No CI exists yet:** the repo has no `.github/workflows`, `.nvmrc` or `engines` field. Creating a workflow is a new decision.

### 17.3 Test evidence on the release trees

Each tree is a `git archive 0f788aa` export, overlaid with exactly the manifest files, and uses a real `node_modules` from the clean `npm ci`.

| Check | Product tree | Main tree | Combined tree |
|-------|--------------|-----------|---------------|
| `lib` suite | 54 / 60 | 61 / 68 | 70 / 77 |
| Beta locks (5) | 3 / 5 (two need the main helpers) | 5 / 5 | 5 / 5 |
| 24 verifiers | 12 / 24 (same set as HEAD) | 12 / 24 | 12 / 24 |
| `tsc --noEmit` | 0 errors | 0 errors | 0 errors |
| ESLint | 27 changed files: no new findings (§16.4) | 80 code files: 7 errors, 8 warnings, all in 7 files. At HEAD, the 5 of those files that exist have 8 errors and 6 warnings; the only new findings are 2 unused-variable warnings in 2 new files | — |
| Watcher test | — | 21 / 21 with the D4 patch | 21 / 21 |

**Failures, classified:**
- **Same at HEAD:** `moderation-status`, `producers-route-privilege`, `supabase-auth-client-surface` (needs the anon key environment variable).
- **Fixed by main WIP:** `signup-account-activation` fails in the product tree only.
- **Product tree only, needs main helpers:** `public-beta-payment-freeze`, `public-beta-ringtone-owner-lock`.
- **Main and combined trees, caused by the split itself:**
  - `songs-bucket-storage-guard-migration`, `support-tickets-db-contract` and `verify:private-media-delivery` read the two migration files held back for approval: `202612171030_songs_bucket_storage_select_guard.sql` and `202612152030_reconcile_support_tickets_authenticated_access.sql`. With the files restored in scratch, all three pass. The main release therefore needs those files committed (repository record only, no apply), or those tests removed from the release.
  - `android-bundle-build-runner` fails because the generated Capacitor config is gitignored (§17.2).
  - `verify-production-deploy-sha-ancestry` fails because a tree export has no git history; it passes in the main checkout.
- **Verifiers:** the failing set matches HEAD apart from two swaps:
  - `public-beta-support` passes with main WIP;
  - `private-media-delivery` fails without the songs migration file.

All four main-tree-only test failures pass when run in the main checkout itself.

### 17.4 Unresolved risks

1. **Local refs are stale:** they were last fetched on 2026-12-17. `origin/main` (`e541e7e`) has the same tree as `0f788aa`, but newer remote commits are unknown until a fetch, which needs approval.
2. **Image provenance:** both images match earlier Unsplash URLs, but their licence was not recorded in the repo.
3. **Migrations:** `202612171030` was recorded on Production in 10S.13. `202612152030` is in staging history, but its Production status is not verified. Committing either file must not be read as approval to apply it.
4. **`supabase/.temp/` is not gitignored:** `cli-latest` and `linked-project.json` are untracked and must never be committed. Adding them to `.gitignore` is a main-checkout change that needs approval.
5. **Production evidence in the main release:** `docs/audits/phase-10p-pre-apply-policy-backup-production.json`, `docs/audits/phase-8w69-production-privilege-evidence-results.json` and the ESLint output text files contain no secrets in the scan, but the owner should confirm they belong in the repo.
6. **Dangling references:** after the split, this audit links to D1 proposal files that are not committed, and to phase-10s44–59 documents that only the main release adds. The links resolve only once both releases are merged.
7. **CI gate:** 3 `lib` failures and 12 verifier failures already fail at HEAD. They need triage or owner acceptance before CI can be required to pass.
8. **Independent releases:** the product release on its own cannot run the two helper-based lock tests, and the main release on its own does not include the product fixes. Merge main's release first, or both together.

### 17.5 Approvals required for the next phase

1. Git author identity.
2. Apply the D4 patch to main's working tree as unstaged changes, then check the hashes `a40378b1` / `4c4fd584` and that the watcher test passes 21/21.
3. Commit the product release (manifest §1) on `fix/phase-10s60-deferred-signed-video-playback`.
4. Commit the main release (manifest §2) on `fix/phase-10r-private-media-delivery`. This leaves out the excluded files and includes the 3 helpers.
5. Include the 2 migration files in the main commit, as a repository record only.
6. Add `supabase/.temp/` to `.gitignore`.
7. The D1 proposal documents: commit separately, keep untracked, or drop.
8. Review the Production evidence JSON and ESLint output files.
9. The generated Android config test: sync in CI, or guard the test.
10. `git fetch` of `origin`, then push and PR for each branch.
11. Create a CI workflow: Node 22, `npm ci`, full-history checkout, network for the npm registry and the `ffmpeg-static` binary, and a policy for the pre-existing failures.

## 18. Phase 10S.68 — final release review and approval preparation (review only)

Nothing was staged, committed, applied, pushed or deployed. No database, Production or Play Console access. Both checkouts are unchanged except for this audit, the manifest and the CI proposal files in the worktree (§18.5). All runs used `/tmp` scratch trees under the offline network guard.

### 18.1 Migrations (repository review only)

| | `202612152030_reconcile_support_tickets_authenticated_access.sql` | `202612171030_songs_bucket_storage_select_guard.sql` |
|---|---|---|
| SHA-256 | `be90fc59…`, the same as recorded at staging apply (8W.28) | `240fd815…`, the same as recorded at staging (10S.6) and Production (10S.12) apply |
| What it does | Revokes `anon` / `public` access; grants `authenticated` select, insert and update, and `service_role` all; enables RLS; drops 8 old or current policy names and creates 4 (`platform_admin_full_access`, `owners_insert`, `owners_read`, `owners_update`); sequence grants only if `support_ticket_number_seq` exists. No explicit transaction. | Inside `begin`/`commit`. Aborts unless `storage.objects`, `storage_policy_is_platform_admin()` and `videos_bucket_select_guard` exist. Adds restrictive `songs_bucket_select_guard` and owner/admin `app_authenticated_songs_bucket_read_v2`, and removes `songs` from `app_public_bucket_read_v2` and the boundary whitelist. Compared with the last definitions (`202612141200`), only `songs` changes; every other bucket is identical. |
| Ordering | Version and date order both follow `202612141200`, the last committed migration; no duplicate version | Follows `202612152030`; no duplicate version |
| Dependencies | `support_tickets` (`202606090002`), `is_platform_admin()` (`202606080006`), sequence (`202609131400`) | `storage_policy_is_platform_admin()` and `videos_bucket_select_guard` (`202612141200`) |
| Staging | Applied in 8W.27; history repaired in 8W.31 | Applied in 10S.6; history repaired in 10S.6 §7.2 |
| Production (repo evidence; not re-checked) | Live policies **match** the file (10B §3, 10C); **no history row** | Applied in 10S.12; history repaired in 10S.13; songs private and accepted (10S.15–10S.17) |
| Rollback | No rollback file. Re-running is idempotent. If it is ever run without a transaction, the brief window between dropping and recreating policies denies everything, so it fails closed. | Documented in 10S.12 §2.4: drop the two new policies and restore the two `202612141200` definitions. No rollback file. |
| Needed by main-release tests | `lib/support-tickets-db-contract.test.mjs` | `lib/songs-bucket-storage-guard-migration.test.mjs`, `verify:private-media-delivery` |
| **Recommendation** | **Include** in repository history. It records SQL that is already live in both environments. | **Include**. Production and staging already record it, so leaving it out keeps the repo behind both. |

**Related database-history risks:**
- Production history also lacks `202612141200`, which is committed (§12), and holds a Production-only version, `20261210022218` (10B §4).
- Until history is reconciled under separate approval (for example a history-only `migration repair 202612152030` on Production), **no `supabase db push` should target Production**.
- Committing a migration file is not approval to apply it.

### 18.2 Production evidence and ESLint output files (main checkout, untracked)

| File | Contents | Sensitive? | Current? | Recommendation |
|------|----------|-----------|--------|----------------|
| `docs/audits/phase-10p-pre-apply-policy-backup-production.json` (3.2 KB) | Production RLS policy snapshot for `videos` plus two storage policies, taken before 10P | No credentials or user data. Contains the project ref, which is already in 6 committed docs, plus the query tool's random boundary marker and warning text. **Not valid JSON**: it starts with a CLI banner line. | Pre-apply snapshot by design; superseded by 10P and 10S.12 | **Include unchanged** as the rollback reference cited by 10P and 10S.11. Do not rename, because two docs link to it. |
| `docs/audits/phase-8w69-production-privilege-evidence-results.json` (5.3 KB) | Production profile and role privilege booleans, functions and triggers, 2026-12-15 | No credentials or user data, but `queries.4.1_ref_gate.rows[0].host_hint` is the **Production database host IPv6 address**, found in no other file | Stale: shows the state before `202610272000`, approved release `fe26aa8` | **Include only after redacting `host_hint`** (an edit that needs approval); otherwise exclude. Cited by 8W.69 and 8W.70. |
| `docs/audits/phase-10s21-eslint-full-output.txt` (232 KB) | Raw `npm run lint` output | No secrets (`access_token` appears only as a code identifier). **Machine-specific**: 173 lines contain absolute paths on this host. | Stale: 75 errors then, 62 now on the combined tree | **Exclude** (keep local). It's regenerable; the 10S.21 doc and summary would then point to an uncommitted artifact. |
| `docs/audits/phase-10s21-eslint-full-output-after.txt` (231 KB) | Same, after the 10S.21 fixes | Same, with 168 absolute-path lines | Stale | **Exclude** (keep local) |
| `docs/audits/phase-10s21-eslint-summary.json` (1.2 KB) | Counts, buckets, fixes | None; repo-relative paths only | Historical record | **Include** |

### 18.3 Image licensing (no clearance claimed)

| Asset | Source (evidence) | Content | Finding |
|-------|-------------------|---------|---------|
| `public/images/mdb-entry-background.jpg` | `images.unsplash.com/photo-1516280440614-37939bbacd81?…w=1600&q=80`: the URL in HEAD `app/page.tsx`, `mdb-public-entry.css` and `founding-member-gate.tsx`; the 10S.59 §7.6 download record | A microphone; no people, logos or artwork | Low risk under the Unsplash License |
| `public/images/mdb-default-artist-banner.jpg` | `images.unsplash.com/photo-1501386761578-eac5c94b800a?…w=1600&q=80`: HEAD `DEFAULT_ARTIST_BANNER`; 10S.59 §7.6 | A concert crowd with **several recognizable faces** and a **visible Nike logo** on a T-shirt | **Owner decision required** |

- **Licence terms** (Unsplash Terms §5, read this phase):
  - irrevocable, worldwide, free commercial use, with no attribution required;
  - but the licence **does not cover trademarks or logos, recognizable people, or depicted works of art**;
  - prints and products may not be sold unaltered.

  The banner is the default for every artist profile, so the people in it could appear to be associated with an artist. The same image has been served in Production from the Unsplash URL since before this branch; self-hosting copies it into the repo and the app bundle.
- **Not verified:**
  - the photographer and photo page;
  - that each photo is still listed under the standard licence;
  - byte identity with a fresh download (`images.unsplash.com` did not resolve from this host).
- **Recommendation:** keep the entry background. For the banner, either accept it with recorded owner sign-off, or replace it with an image that has no people or logos. Replacing it is a UI asset change for a separate phase.
- **10S.69 outcome:** the owner chose replacement. The banner is now an MDB-owned generated image at the same path (§19.2).

### 18.4 Security findings

- **`supabase/.temp/`** holds `linked-project.json` (mode 600: the **staging** ref, project name, organization ID and slug) and `cli-latest` (the CLI version). There are no credentials, but this is local CLI state and is **not ignored**.
- **`node_modules` symlink:** the rule `node_modules/` matches only directories, so the worktree's `node_modules` symlink is untracked and not ignored. A broad `git add` would commit it.
- **Proposed `.gitignore` additions**, tested with `git check-ignore` against the real files:
  - `supabase/.temp/`: main's untracked count drops from 240 to 238 (exactly the two files);
  - `node_modules`: matches the symlink as well as the directory;
  - `ci-test-results.json`: the CI artifact.

  Migrations stay visible.
- **Environment files:** main's `.gitignore` WIP adds `.env*`. No env template is tracked, so nothing becomes hidden.
- **No credentials** were found in either release (10S.67A scan; this phase's evidence file review).

### 18.5 Proposed CI (files in `docs/audits/proposals/phase-10s68-ci/`; not installed)

| File | Purpose |
|------|---------|
| `ci.yml` | GitHub Actions workflow, which would go in `.github/workflows/ci.yml`; detail below |
| `ci-test-matrix.mjs` | Would go in `scripts/`. Runs every `lib` test (with each file's declared loader), 28 verifiers, `verify-notification-dropdown-layout`, and full-repo ESLint, then compares with the baseline. |
| `ci-network-guard.mjs` | Would go in `scripts/`. Blocks every outbound socket and `fetch` for all Node steps after `npm ci`. |
| `test-baseline.json` | Would go in `ci/`. 15 known failures, each with a reason, plus an ESLint ceiling of 62 errors. |
| `gitignore-additions.txt` | The 3 `.gitignore` lines from §18.4 |

**Workflow (`ci.yml`) details:**
- Node 22 and `npm ci --no-audit --no-fund`, with no lockfile change, enforced by `git diff --exit-code`.
- Full git history (`fetch-depth: 0`, `persist-credentials: false`).
- **Capacitor sync before Android validation**, with network blocked, followed by a check for a clean `git status`.
- `tsc`, then the test matrix, then a results artifact.
- `contents: read` permissions only; **no secrets**; no deploy, database or Production access; no paid providers. Only `npm ci` has network.
- **Not in CI:** `next build`, which needs env (Vercel builds it), and the Gradle AAB build, which needs the Android SDK and JDK.

**Failure policy (no silent skips):**
- every known failure is printed on every run;
- CI fails on any **new** failure;
- CI also fails on a known failure that **now passes**, or a baseline entry no longer run, so the baseline must be tightened;
- CI fails on any ESLint error increase, and asks for the ceiling to be lowered when errors fall.

**Verification on the combined candidate tree** (both releases, plus the two migrations, after sync, with full history):
- Capacitor sync exits 0 offline and generates the Production `capacitor.config.json`.
- With a real `node_modules` the tracked Gradle files are unchanged. With a symlinked one, `capacitor.settings.gradle` paths drift, and CI would catch that.
- `android-bundle-build-runner` and `verify:android-release-pipeline` pass after sync (`FAILS=0`).
- The ancestry test passes with full history; a depth-1 checkout lacks `6535636`.
- `tsc`: 0 errors.
- Matrix: 91/106 pass, 15 known failures, exit 0.
- **Negative check:** a tree without the migrations or git history, and with a symlinked `node_modules`, exits 1 with 7 named NEW failures.
- The workflow YAML parses, and the two scripts lint clean.

**Correction to §16.4 and §17.3 `lib` counts:**
- Those runs used a scratch alias hook for `@/` imports. With committed tooling only, `lib/video-playback-access.test.mjs` fails at HEAD as well: its header says plain `node`, but it imports `@/lib`. It is listed as a known failure.
- `lib/sidekick/sidekick-openai-responses.test.mjs` names `npx tsx`, which is not a dependency. The matrix maps that header to the repo's `register-ts-test-loader.mjs`, and the test passes with its own mocked `fetch`; it makes no provider call.
- No product-fix result changes.

**Landing:** the baseline was computed on the combined tree, so CI should be a **third change, after both releases merge**.

### 18.6 Release split (reconfirmed)

- **Hashes:** all 24 product entries from 10S.67A, plus the manifest, still match, except this audit, which changes with every edition. All 281 main entries and all 23 excluded entries match their 10S.67A hashes and Git status. Both HEADs are `0f788aa`; nothing is staged in the worktree; main is still 14 staged, 41 unstaged, 240 untracked.
- **Cross-release dependency (new finding):** main's unstaged `components/founding-member-gate.tsx` contains the 10S.59 one-line change to `url("/images/mdb-entry-background.jpg")`, but the image belongs to the product release. Main released alone would show a missing background on the founding gate. Options, which need approval:
  - **A (recommended):** move this one-line change into the product release, with the same edit in the worktree, and exclude main's copy. The whole Unsplash-to-local change then ships together.
  - **B:** also add `mdb-entry-background.jpg` to the main release, as an identical file in both branches.
- **No other cross-release references:** none found from main-release files to product-only files or modules. `private-media-delivery.test.mjs` reads `lib/desktop-media-queue.ts`, which exists at HEAD and passes with both versions.
- **D1 stays separate:** its five files are excluded, and no code or test in either release imports or reads them; only this audit refers to them as text. The CI proposal files are a separate set as well.
- Proposed final counts are in the [10S.68 manifest update](./phase-10s67a-release-split-manifest.md#5-phase-10s68-recommended-changes-to-the-manifests).

### 18.7 Approvals requested (none executed)

1. **Git author identity** (name and email) for both commits.
2. **Migrations:** include both files in the main release (repository record only).
3. **Evidence files:**
   - include `phase-10p-pre-apply-policy-backup-production.json` unchanged;
   - redact `host_hint` in `phase-8w69-…results.json` and include it, or exclude it;
   - exclude the two ESLint text files;
   - include the ESLint summary.
4. **Images:** keep the entry background; for the artist banner, accept with owner sign-off, or replace it in a separate phase.
5. **`.gitignore`:** add `supabase/.temp/` (minimum), plus `node_modules` and `ci-test-results.json`, to main's `.gitignore`.
6. **`founding-member-gate.tsx`:** option A or B (§18.6).
7. **D4 patch:** apply it to main's working tree (unstaged), then verify `a40378b1` / `4c4fd584` and 21/21.
8. **Staging:** add only the exact manifest paths, by explicit path, in each checkout; no `git add -A`.
9. **Commits:**
   - product release on `fix/phase-10s60-deferred-signed-video-playback`;
   - main release on `fix/phase-10r-private-media-delivery`.
10. **Later:** `git fetch origin`, then push and PR for each branch (main release first, or both together); then CI as a third change; then the Production-first deploy and verification (§13).

## 19. Phase 10S.69 — exact-path staging and local release commits

The owner approved the §18.7 items. Both releases were committed locally on their existing branches, from base `0f788aa`, with a command-scoped author identity; no global or repository Git identity was set. There was no fetch, pull, push, PR, CI installation, migration apply, database access, Production request, deployment or Play Console action.

### 19.1 Approved content changes

| Item | Change | Checkout |
|------|--------|----------|
| Artist banner | Replaced with an MDB-owned generated image at the same path (§19.2) | worktree |
| `components/founding-member-gate.tsx` | Option A: main's one-line change to `url("/images/mdb-entry-background.jpg")` applied in the worktree and released with the product; main's copy is excluded | worktree |
| Policy backup | Renamed `phase-10p-pre-apply-policy-backup-production.json` to `.txt` (content unchanged, `7c6c7501`), because the file is not valid JSON. Both links were updated (10P ×4, 10S.11 ×1). The 10S.67A and 10S.68 records above keep the old name as history. | main |
| `phase-8w69-…results.json` | `host_hint` (the Production database host address) removed; the file still parses; no IPv6 address remains | main |
| ESLint evidence | `phase-10s21-eslint-summary.json` included; both full-output text files excluded and kept locally | main |
| `.gitignore` | Added `supabase/.temp/`, `node_modules` and `ci-test-results.json`. `supabase/.temp/*`, `node_modules` and `.env.local` are ignored; migrations stay visible. | main |
| D4 watcher patch | Applied: `android-webview-network-watch.mjs` `a40378b1`, test `4c4fd584`; 21/21 pass | main |
| Migrations | Both included as repository records only (`be90fc59`, `240fd815`); **not applied** | main |
| Machine paths | Documentation only, text replacement: repo path to `<repo>`, workspace to `<workspace>`, SDK to `$ANDROID_HOME`, scratch paths to `<scratch>`. 88 replacements in 39 main-release docs, plus 5 scratch paths in this audit. No code file contained such paths. | both |

### 19.2 Artist banner (no licence claim needed)

- `public/images/mdb-default-artist-banner.jpg` is now an image MDB generated itself, rendered with `sharp` from SVG. It has no people, logos, photographs or third-party artwork.
  - MDB palette: dark green background with a gold glow and seven gold wave lines.
  - 1600×1067 JPEG, the same size as before; 23,931 B; `18a5dfe6`.
- The path is unchanged, so no code changed. Every fallback uses `DEFAULT_ARTIST_BANNER`:
  - **artist profiles:** `buildArtistProfiles` and `saveArtistProfile`;
  - **producer profiles:** `mapProducerProfileRow` and producers derived from video rows, which the producer page renders as `.artist-banner`.
- The file decodes, and it is the copy that ran in the combined test tree. It was not rendered on a device in this phase.
- The Unsplash crowd photo (§18.3) is no longer shipped. The entry background stays as recommended in §18.3.

### 19.3 Release pair and merge order

Final manifests are in the [10S.69 manifest record](./phase-10s67a-release-split-manifest.md#6-phase-10s69-final-committed-manifests): 26 product files, 280 main files, 29 excluded entries, no overlap. The two commits are a **coordinated pair**:

1. **Main release merges first.**
2. **Product release follows immediately.**
3. **CI gates the combined tree only.**

Neither release passes the combined baseline on its own (§19.4).

### 19.4 Test evidence (offline, from fresh scratch trees of the final content)

Each tree was `0f788aa` plus the release files, with:
- a lockfile-exact `npm ci` (`package-lock.json` unchanged);
- full Git history;
- an offline Capacitor sync (exit 0; tracked Android files unchanged);
- the §18.5 test matrix and network guard.

| Tree | `tsc` | Matrix | ESLint errors (ceiling 62) | Verdict |
|------|-------|--------|----------------------------|---------|
| **Combined (main + product)** | 0 errors | **91/106 passed; 15 failures, all known** | **62** | **PASS** (exit 0) |
| Main only | 0 errors | 82/97 passed; 15 failures, all known | 63 | FAIL (exit 1): one ESLint error above the ceiling, fixed by the product release |
| Product only | 0 errors | 63/89 passed; 26 failures, 11 of them new | 74 | FAIL (exit 1): the product release depends on main-release helpers |

**Product-only new failures:** these need main-release files:
- `public-beta-payment-freeze`: needs `lib/supabase-config`;
- `public-beta-ringtone-owner-lock`, `upload-metadata-idempotency` and `sidekick-openai-responses`: need the TypeScript test loader;
- `signup-account-activation`: needs main-release code;
- the verifiers `android-backup-policy`, `android-release-pipeline`, `android-staging-isolation`, `android-webview-network-watch`, `public-beta-locks` and `public-beta-support`: need main-release verifier scripts.

**The 15 known combined failures:**
- tests that already fail at `0f788aa`: `moderation-status`, `producers-route-privilege` and `video-playback-access` in `lib`, plus `scripts/verify-notification-dropdown-layout`;
- tests that need the staging environment file: `supabase-auth-client-surface` and `verify:staging-video-security-gate`;
- verifiers whose failures are listed with reasons in the CI baseline: `layout`, `library-album-save`, `mobile-layout`, `notifications-nav`, `playback`, `queue`, `queue-boundaries`, `queue-controls` and `queue-scroll`.

**Run notes:**
- A first attempt ran three trees in parallel. It triggered host out-of-memory kills, and a later orderly restart cleared the scratch area.
- A Wi-Fi dropout interrupted one `npm ci`, and the retry succeeded.
- The trees were then rebuilt and run one at a time. These results are from that sequential run.

### 19.5 Staging and commit checks

- **Staging:** exact paths only (`--literal-pathspecs --pathspec-from-file`) in each checkout.
  - The product index equals the 26-path manifest.
  - Main's index equals the 280-path manifest, which includes main's 14 previously staged paths.
  - Staged blobs equal the tested content.
- **Security scan** of each staged diff: no credentials, tokens, signed URLs, private keys, database addresses, device serials or machine paths. The remaining matches are known placeholders (`placeholder…` keys), short JWT-shaped test fixtures, synthetic signed-URL fixtures and elided staging URLs.
- **Not committed:** `next-env.d.ts`, `supabase/.temp/*`, the D1 proposal, the superseded patch, the CI proposal, the ESLint text files, main's `founding-member-gate.tsx`, and main's copies of the files the product release owns.
- **Unrelated work:** preserved in both checkouts, with nothing reset, discarded, amended or rebased.

### 19.6 Next (each needs explicit approval)

1. `git fetch origin`, then confirm both branches still sit on `0f788aa` / `e541e7e` lineage.
2. Push and open PRs: **main release first, product release immediately after.**
3. Add CI (§18.5) as a third change, gating the combined tree.
4. Production-first deploy and verification (§13). Migrations need a separate, explicit history-reconciliation decision before any `supabase db push` (§18.1).

---

## 12. Production-readiness inventory (evidence-backed)

| Area | Status | Evidence | Remaining before Production / Play |
|------|--------|----------|------------------------------------|
| DB migrations | **Approval required** | §10.4, §11.4; staging vs Production migration tail **DIFFERENT** (§7) | The 10S.60–63 code needs **no** migration. Optional: atomic views (§11.4), `202612141200` history repair. Separate: `videos.public=false` after B5 |
| Production env config | **NOT_VERIFIED** (no env access this phase) | Code: Production build identity guard rejects non-Production refs; signed video playback is enabled by locked project ref, not by an env flag | Owner confirms Vercel Production env unchanged (URL/anon/service-role for `aehuszoadgqtbkxsliyy`, preview flags **unset**) |
| Auth / authz | **PASS** (code); Production E2E **NOT_VERIFIED** | §1, §6; `verify:profile-privilege-negative` PASS; view PATCH requires verified user; queue PUT `requireMatchingUserId` + `queueHydrated` | Production signup/reset E2E; `producers-route-privilege` on deployed SHA |
| Media storage + signed playback | Songs **PASS**; video **BLOCKED** (B5) | §2, §3; staging device §9 | Deploy, then B5 on Production, then (approval) `videos.public=false` |
| Audio / video playback | Staging **PASS** (device); Production **NOT_VERIFIED** for this change | §9.2 | Production smoke on desktop, iPhone Safari, Android Chrome + Capacitor |
| View-count integrity | **PARTIAL** | PATCH 200 + persisted (§9.2); concurrency loss observed (D1); duplicate per-play PATCH (D8) fixed in worktree, DEVICE-CONFIRMED (§15.3, §15.7, §15.9) | Accept D1 as known low-severity, or approve §11.4 sequence |
| Queue + Recently Played persistence | Staging device **PASS**: song queue (§14.2); mixed song + private-video queue, Recently Played and song/video playlists across 3 reloads (§15.7); one playlist holding both types (§15.9) | §9.2, §11.1, §14.2, §15.7, §15.9 | Production smoke after deploy |
| Stripe / paid-feature locks | **PASS** (Production 8W.86, 9E); unchanged by this branch | §4, §5, §7; no billing/checkout file touched | Keep beta locks; `verify:public-beta-locks` lives in main WIP — run before release |
| Android release signing / upload key | **BLOCKED** (owner) | §8: env-only signing Gradle (main WIP, uncommitted), no keystore in repo | Owner upload key; commit signing/backup WIP |
| Signed AAB validation | **NOT STARTED** | Only unsigned validation AAB exists | Build signed AAB from the release commit; verify signature, versionCode, `applicationId` `com.digitalmusicdatabase.app`, backup opt-out, no debug flags |
| Play Console listing, Data Safety, release | **BLOCKED** (owner) | P0-5; worksheet [10S.29](./phase-10s29-play-console-owner-worksheet.md) | Listing, Data Safety (the D1 proposal adds no personal data), content rating, target audience, internal testing track first |
| Production smoke tests | **NOT RUN** for this change | — | After deploy: launch probe, songs `/api/audio`, video playback, view PATCH 200, queue PUT 200, Recently Played, beta locks, B5 |
| Rollback | **Ready** (plan) | Prior Production SHA `e541e7eb…616c0` | Redeploy prior SHA; this branch has no DB dependency, so rollback is code-only |

---

## 13. Shortest safe sequence to Production and Play

Each step is an approval stop. No dates are estimated.

1. **Staging fixes and device re-test (authorized class of work):**
   - ~~D2/D3 device re-test~~: done in 10S.64 (§14);
   - ~~fix D7, D9, D8~~: done in code in 10S.65 (§15, CODE/TEST);
   - ~~staging device test~~: done in 10S.65 (§15.7), with the D8 Queue re-tap and D9 single mixed playlist follow-ups done in session 3 (§15.9);
   - ~~D10 (client notification creates fail)~~: fixed in 10S.66 (§16.1, CODE/TEST);
   - validation against HEAD: done in 10S.66 (§16.4), no regressions.
   - Applying the watcher patch to the main checkout still needs approval.
2. **Owner approvals:**
   - Git author identity;
   - commit of the worktree product fixes (§16.5, excluding `node_modules` and the tooling copies);
   - D4 patch applied to main, then a separate commit of the main-checkout release WIP with the tooling and test harnesses (§10.4, §16.3).
3. **Push, PR, CI, merge** per the Production-first workflow, then **deploy to Production**.
4. **Production verification:**
   - SHA parity;
   - launch probe, songs, video playback, view PATCH, queue PUT, Recently Played;
   - beta payment locks;
   - desktop / iPhone Safari / Android Chrome.
   
   Roll back to `e541e7eb…616c0` on failure.
5. **B5** Production signed video playback (runbook 10S.36), then, with separate approval, `videos.public=false`.
6. **Optional D1:** staging apply and test of §11.4, route change with fallback, then Production apply (separate approval).
7. **Play:**
   - owner upload key;
   - signed AAB from the released commit, verified;
   - Play Console listing, Data Safety, content rating;
   - internal testing track, device install check;
   - production track rollout.

---

## Blocker summary (ordered)

1. **Open staging defects and commit/deploy approvals.**
   - Defects: D7, D8 and D9 device-confirmed (§10.5, §15.7, §15.9); D10 fixed, CODE/TEST (§16.1); no regressions against HEAD (§16.4).
   - **Commit/deploy approvals** — 10S.60–10S.64 worktree changes and main-checkout release WIP are uncommitted (§10.4). Watcher/isolation/launcher files must be reconciled between the worktree (patched) and main WIP; the review and plan are in §16.3 (only the D4 patch differs). The release split, manifests, CI install approach and approvals list are in §17 and the [10S.67A manifest](./phase-10s67a-release-split-manifest.md). The 10S.68 review (migrations, evidence files, images, security, proposed CI, the `founding-member-gate.tsx` dependency) and the current approval list are in §18. **10S.69:** both releases are committed locally as a coordinated pair (§19). Next: push and PRs (main first, product immediately after), CI on the combined tree, then deploy.
2. **Play Console** (P0-5) — **BLOCKED** — upload key, signed AAB, listing, Data Safety [10S.36](./phase-10s36-google-play-execution-package.md).
3. **Video** B5 + `videos.public=false` — **BLOCKED** (explicit Production authorization + fixture).
4. Owner marketplace/entitlement probes — **NOT_VERIFIED**.
5. D1 atomic views — **proposal awaiting approval** (low severity; not a release prerequisite unless the owner requires exact counts).
6. Migration history `202612141200` — **optional** ops hygiene.

---

## Master verdict

| Question | Answer |
|----------|--------|
| Ready for Android **public** release? | **No** |
| Ready for Production deploy of 10S.60–10S.66? | **Not yet** — staging fixes are device-confirmed (D2/D3/D6/D7/D8/D9), D10 is CODE/TEST, and validation shows no regressions (§16.4), and the release split is prepared and reviewed (§17, §18), and both releases are committed locally (§19); next: push and PRs (main release first, product release immediately after), CI on the combined tree, deploy, Production verification |
| Primary gates (open) | **P0-5** — P0-1–4 **PASS** ([9D iPhone](./phase-10s41-iphone-9d-hardware-acceptance-record.md), [P0-4 SHA](./phase-10s39-p0-4-vercel-production-sha-evidence.md)) |
| Android 9D (P0-2) | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| iPhone 9D (P0-3) | **PASS** [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md) |
| Songs private storage | **PASS** ([10S.17](./phase-10s17-production-private-media-acceptance-consolidation.md)) |
| Video private storage | **BLOCKED** (Production); staging deferred signed playback **PASS** (§9) |

**Owner evidence:** P0-4 SHA [10S.39](./phase-10s39-p0-4-vercel-production-sha-evidence.md); iPhone 9D [10S.41](./phase-10s41-iphone-9d-hardware-acceptance-record.md); 10S.62 device screenshots (Recently Played: Videos 2 at 0:10/0:10, Songs 4, Podcasts 1 "MDB Staging Video Episode" 0:08). Play **B** still open — [intake](./phase-10s30-owner-evidence-intake.md).

**Release evidence:** [10S.39](./phase-10s39-release-evidence-execution.md); Linux host **PASS** [10S.44](./phase-10s44-android-host-qualification-audit.md); unsigned validation AAB [10S.46](./phase-10s46-capacitor-java21-validation.md)/[10S.55](./phase-10s55-validation-bundle-refresh.md); signed AAB not produced.

---

*Maintained by Phase 10S.69 (fix worktree). Update only with direct evidence; never upgrade NOT_VERIFIED to PASS without proof.*
