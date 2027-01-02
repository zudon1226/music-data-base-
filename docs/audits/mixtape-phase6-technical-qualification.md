# Mixtape Phase 6 — Supabase integration qualification

**Branch:** `feature/mixtape-dj-sound-system`  
**Draft PR:** [#31](https://github.com/zudon1226/music-data-base-/pull/31) (base: `phase-10s82-mobile-admin-signup` / PR #30)  
**Prior:** Phase 5 disposable PostgreSQL qualification **PASS** (`eb83224`).

## Isolated Supabase environment

| Property | Value |
|----------|--------|
| Project id | `mdb-mixtape-phase6` |
| API (PostgREST + Auth + Storage) | `http://127.0.0.1:55421` |
| Postgres | `127.0.0.1:55422` |
| Studio | `55423` |
| Workdir | `local/mdb-mixtape-phase6-supabase/` |

**Isolation:** Does not bind ports `54321–54324` / `54327` (ALL-IN-ONE stack). No Staging or Production DB connections.

**Schema apply:** CLI migrations disabled (`db.migrations.enabled: false`). Mixtape-qualified SQL bundle only (bootstrap + phase 1/2/4 migrations + API grants + storage boundary). Full repo migration chain is **not** applied on fresh DB (known `playlists` gap).

**Runtime flag:** `MIXTAPE_PHASE6=1` + `NODE_ENV=development` selects `mixtape-phase6-isolated` Supabase targeting (`lib/supabase-config.ts`, `lib/supabase-runtime-target.ts`).

**Commands:**

```bash
npm run verify:mixtape:phase6        # start stack + HTTP + browser (browser may need existing Next)
npm run verify:mixtape:phase6:http   # HTTP/API only (stack must be running)
```

Browser against an already-running app:

```bash
# Terminal A: source local/mdb-mixtape-phase6-supabase/.env.phase6.generated && npx next dev -p 3106
# Terminal B:
PHASE6_USE_EXISTING_SERVER=1 PORT=3106 node scripts/verify-mixtape-phase6-browser.mjs
```

## Evidence (this qualification run)

| Layer | Artifact | Result |
|-------|----------|--------|
| Stack bootstrap | `scripts/run-mixtape-phase6-supabase.mjs` | PASS |
| HTTP/Auth/Storage/RLS | `docs/audits/mixtape-phase6-http-evidence.json` | **34/34 PASS** |
| Browser (emulation) | `docs/audits/mixtape-phase6-browser-evidence.json` + `docs/audits/mixtape-phase6-browser/*.png` | **3/3 PASS** (Playwright; not physical devices) |
| Static mixtape regression | `npm run verify:mixtape` | PASS |

### HTTP coverage summary

- Creator gates: artist, producer, artist_pro, podcaster, DJ, sound_system, administrator; listener denied.
- Artist multitrack: signed upload, storage PUT, producer credits, publish, listener playback signed URL.
- DJ continuous: prepare/save continuous, tracklist, owner private playback, publish gate, mock fingerprint (does not auto-clear), synthetic fixture publish, public continuous playback.
- Copyright: claim + formal DMCA notice; admin `apply_takedown`; unauthorized admin denied; profile `is_admin` escalation blocked.
- Enforcement note: after takedown, **new** playback URLs return 404; **prior** storage signed URLs may return HTTP 200 until TTL (see `enforcementNotes.priorSignedUrlHttpStatus` in HTTP evidence).

### Defect fixed during Phase 6

- `MIXTAPE_COLUMNS` omitted `continuous_storage_path` → DJ playback 409; fixed in `lib/mixtape-data.ts`.
- Phase 6 DB missing optional track offset columns → added `scripts/mixtape-phase6-supabase/mixtape-app-schema-align.sql`.
- Profile privilege lock for minimal bootstrap → `profile-privilege-lock-minimal.sql`.

## Release sequencing (PR #31 → Production)

1. **Merge order:** Merge PR **#30** (`phase-10s82-mobile-admin-signup`) to `main` first. Rebase #31 onto updated `main` (or merge base branch into #31).
2. **Migrations (when authorized, not in this phase):** Apply only mixtape SQL migrations reviewed in #31 (`202611181000_*`, `202612302200_*`, `202612304000_*`) plus any prerequisite migrations already on Production. **Do not** apply disposable-only bootstrap SQL to Production.
3. **Conflict plan:** If `main` advances on `supabase-config`, `profiles` RLS, or mixtape APIs, re-run `npm run verify:mixtape` and `npm run verify:mixtape:phase6:http` on rebased branch.
4. **Rollback:** Redeploy prior Production SHA; mixtape tables are additive—rollback is app deploy + optional migration compensating scripts (owner-reviewed).

**Explicit non-actions:** No PR #30 edits, no merge of #30/#31, no Staging/Production migration apply in this qualification.

## Remaining blockers (Phase 6 readiness)

| Area | Verdict |
|------|---------|
| Isolated Supabase + HTTP integration | **PASS** |
| Browser emulation (home layout) | **PASS** (limited surface) |
| Authenticated studio E2E in browser | **PARTIAL** — HTTP covers APIs; full Artist/DJ Studio UI flows need extended Playwright with login helpers |
| Physical iPhone / Android device matrix | **NOT RUN** (emulation only) |
| Full MDB migration chain on empty DB | **BLOCKED** (legacy schema gaps) |
| Production / Staging deploy | **OUT OF SCOPE** |
| Paid fingerprinting / legal agreement activation | **LOCKED** |

## Phase 6 readiness verdict

**CONDITIONAL PASS** for isolated Supabase qualification: Auth, Storage, PostgREST, RLS, signed upload/playback, copyright/DMCA HTTP, and security probes are **proven on disposable `mdb-mixtape-phase6`**. Safe to continue feature hardening on PR #31.

**Not ready** for Production release until: full migration path reviewed, physical-device acceptance, authenticated studio browser E2E, owner-approved legal/fingerprinting policy, and explicit Production migration deploy under the production-first workflow.