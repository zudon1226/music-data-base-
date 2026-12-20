# Phase 10S.25 — Production deployment parity and Android release continuation

**As of:** 2026-12-17  
**Branch (local doc work):** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Boundaries:** Read-only probes; no Production writes, deploy, Play submit, or credentials.

---

## 1. Production deployment parity (read-only)

### 1.1 Evidence sources used

| Source | What it provides | Limitation |
|--------|------------------|------------|
| `npx vercel ls music-data-base --environment=production` | Latest **Ready** Production deployment URL + age | **No** git SHA |
| `npx vercel inspect dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t --json` | Deployment id, `readyState`, `createdAt`, aliases | **No** `meta.gitCommitSha` in CLI JSON |
| `GET https://www.digitalmusicdatabase.com/api/launch/status` | Runtime healthy (`ok: true`) | **No** commit SHA exposed |
| GitHub `deployments?environment=production` | Records `sha` | **Stale** — latest **2026-06-11** (`6535636`) — **not** live Vercel |
| `origin/main` + `git log` | Intended integration tip on Git | **Not** proof of live alias without Vercel SHA |

**Not used:** Vercel REST API with auth token (blocked in agent session). Owner may read **Deployments → Git commit** in Vercel UI for definitive SHA.

### 1.2 Current Production deployment (Vercel — verified)

| Field | Value | Evidence |
|-------|-------|----------|
| Deployment id | `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` | `vercel inspect --json` |
| Status | **READY** | same |
| Environment | **production** | `target: production` |
| Deployment URL | `music-data-base-okyjqpkhc-zudon1226-5137s-projects.vercel.app` | `vercel ls` (~**9h** before 10S.25 session) |
| Production aliases | `www.digitalmusicdatabase.com`, `digitalmusicdatabase.com`, `music-data-base-git-main-…` | `inspect` aliases |
| Deploy timestamp (UTC) | **2026-12-17T06:43:23.524Z** | `createdAt` in inspect JSON |
| Deploy timestamp (EST) | **2026-12-17 01:43:23** | human `vercel ls` (10S.20/10S.25 consistent) |

### 1.3 Git commit SHA on live Production

| Question | Verdict | Evidence |
|----------|---------|----------|
| **Exact deployed git SHA** | **NOT_VERIFIED** | Vercel CLI JSON lacks commit; GitHub Production env **stale**; no public API field |
| Git branch label on alias | `music-data-base-git-main-…` | Alias string only — **not** SHA proof |
| Circumstantial timing | **Indicator only** | `origin/main` merge `e541e7e` authored **2026-12-17 01:43:20 -0500** (~3s before Vercel `createdAt`) — **do not** treat as parity **PASS** without UI/API SHA |

### 1.4 Repository comparison (git — not live proof)

| Ref | SHA | Role |
|-----|-----|------|
| `origin/main` (intended integration tip) | `e541e7eb5f447c53bd8a9de50484bb807ae616c0` | Merge PR **#27** `fix/phase-10r-private-media-delivery` |
| Local `HEAD` | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` | Owner verifier commit; **ancestor** of `e541e7e` |
| GitHub Production deployment API | `653563680d6f79911bd55e6174e109395c3d42e6` | **Obsolete** vs current Vercel deploy |

### 1.5 Feature containment **if** live SHA were `e541e7e` (git object check only)

Verified **in git at `e541e7e`** (not verified on live without SHA):

| Capability | Present at `e541e7e`? | Git evidence |
|------------|----------------------|--------------|
| Private-media remediation lineage | **Yes** | `af5309e` `fix(media): enforce private media…` is ancestor of `e541e7e` |
| `lib/song-private-bucket-policy.ts` (songs private delivery code) | **Yes** | `git show e541e7e:lib/song-private-bucket-policy.ts` |
| GET-only owner verifier | **Yes** | `0f788aa` + `lib/verify-production-owner-readonly.mjs` on `e541e7e` |

| Question | Verdict |
|----------|---------|
| **P0-4 — Live deploy includes private-media + owner verifier** | **NOT_VERIFIED** (SHA unknown) |
| **Mismatch: live = `6535636`** | **Rejected** — Vercel deploy **2026-12-17** vs GitHub record **2026-06-11** |
| **Mismatch: live = local `0f788aa` only** | **NOT_VERIFIED** — local tip is **behind** merge commit `e541e7e` |

**Operator action (safe):** Vercel dashboard → deployment `dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t` → copy **Commit** → paste into next audit (no deploy).

---

## 2. iPhone 9D preparation (P0-3)

**Verdict:** **NOT_VERIFIED** — Android [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) **does not** satisfy iPhone.

### Owner checklist (Safari, Production)

| # | Step | Pass criterion |
|---|------|----------------|
| 1 | Settings → General → About | Record **iPhone model** + **iOS version** |
| 2 | **Safari** → `https://www.digitalmusicdatabase.com` | Production HTTPS |
| 3 | Sign in — **same entitled account** as Android 9C/9D | Session active |
| 4 | Open **Roll Call** (Purchased / marketplace) | Download affordance (no paid checkout) |
| 5 | **Download for iPhone** (M4A path per product UI) | Save sheet / Files |
| 6 | **Files** app | `Roll Call.m4a` (order-of-magnitude ~787 KB per 9C server stream) |
| 7 | Play in **non-MDB** app | OS playback works |
| 8 | Leave Safari / reopen | File persists + download still available |
| 9 | Complete [9D §4.2](./phase-9d-physical-device-ringtone-acceptance.md); photos outside git | Evidence recorded |

---

## 3. Play Console and signing (read-only inventory)

### 3.1 Repo-verified

| Item | Value | Source |
|------|-------|--------|
| Application ID | `com.digitalmusicdatabase.app` | `android/app/build.gradle`, `capacitor.config.ts` |
| Version name / code | **1.0.0** / **1** | `android/app/build.gradle` |
| min / target SDK | **24** / **36** | `android/variables.gradle` |
| Release `signingConfigs` | **None** in Gradle | `android/app/build.gradle` — release block minify only |
| Release AAB script in repo | **None** automated | [android-capacitor-wrapper.md](../android-capacitor-wrapper.md) |
| Privacy policy URL | `https://www.digitalmusicdatabase.com/legal/privacy` | `lib/legal-policies.ts` |
| Terms | `/legal/terms` | same |
| Account deletion | Profile + `/api/account/delete` | wrapper doc |
| Launcher icons | `mipmap-*` | wrapper doc |
| Capacitor static verify | **26/26 PASS** | `npm run verify:capacitor-android` (10S.25 run) |

### 3.2 Owner / Play Console — not verified in this session

| Item | Status |
|------|--------|
| Upload keystore / Play App Signing enrollment | **NOT_VERIFIED** — no keystore paths in repo; secrets not inspected |
| Play package registered & app id match | **NOT_VERIFIED** — no Play API/console access |
| Internal / closed / open testing track | **NOT_VERIFIED** |
| Store listing (short/full description, graphics) | **Missing** — feature graphic 1024×500, screenshots not in repo |
| Data Safety form | **Owner action** — manual questionnaire |
| Content rating (IARC) | **Owner action** |
| App access / login credentials for reviewers | **Owner action** if required |
| Data collection declarations vs privacy policy | **Review required** |

**P0-5 verdict:** **BLOCKED** (external ship prerequisites).

---

## 4. Remaining technical blockers (evidence refresh)

| Blocker | Verdict | Notes |
|---------|---------|-------|
| **ESLint** | **FAIL** | **71** errors, **188** warnings — `npm run lint` exit **1** (10S.25); [10S.21](./phase-10s21-eslint-release-hygiene.md) |
| **Video B5 + `videos.public=false`** | **BLOCKED** | No Production fixture; explicit authorization — **not** app FAIL |
| **Owner M1/M2/R1** (`verify:production-owner-readonly`) | **NOT_VERIFIED** | Missing `VERIFY_OWNER_ACCESS_TOKEN` / handoff — **not** entitlement **FAIL** |
| **Producer-beat Production fixture** | **NOT_VERIFIED** | 0 beats in catalog audits — **missing fixture**, not code FAIL |
| **Refund/license R1** | **NOT_VERIFIED** | No inventory run |
| **iPhone 9D** | **NOT_VERIFIED** | §2 |
| **P0-4 deploy SHA** | **NOT_VERIFIED** | §1.3 |
| **Android 9D** | **PASS** | [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |

### Safe checks (10S.25)

| Command | Result |
|---------|--------|
| `npm run lint` | Exit **1** — 259 problems (71 errors, 188 warnings) |
| `npm run verify:capacitor-android` | **26/26 PASS** |
| `npm run verify:private-media-delivery` | **PASS** (all bundled tests) |
| `GET /api/launch/status` (Production) | `ok: true` |

---

## 5. Android public release posture

| P0 | Item | Verdict |
|----|------|---------|
| P0-1 | Server ringtone bytes (9C) | **PASS** |
| P0-2 | Android 9D | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| P0-3 | iPhone 9D | **NOT_VERIFIED** |
| P0-4 | Deploy parity (SHA + features on live) | **NOT_VERIFIED** |
| P0-5 | Play Console / signing | **BLOCKED** |

**Ready for Android public release?** **No**.

---

## 6. Phase 10S.25 verdict

| Workstream | Verdict |
|------------|---------|
| Deploy parity documentation | **PARTIAL PASS** (deployment **verified**; SHA **NOT_VERIFIED**) |
| iPhone prep | **PASS** |
| Play inventory | **PASS** (repo); Console **NOT_VERIFIED** |
| Blocker refresh | **PASS** |
| **Phase 10S.25** | **PARTIAL PASS** |

---

## Next phase: **10S.26** — executed → [phase-10s26-deployment-sha-reconciliation.md](./phase-10s26-deployment-sha-reconciliation.md)

<!-- legacy prompt retained for history -->
## Next phase (original **10S.26** prompt)

```text
Phase 10S.26 — Close P0-4 with owner-supplied Vercel commit SHA OR iPhone 9D evidence

Path A (P0-4 — one field):
  Owner pastes git SHA from Vercel deployment dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t.
  Agent: git cat-file / merge-base vs e541e7e and 0f788aa; update P0-4 PASS/FAIL; no deploy.

Path B (P0-3):
  Owner completes iPhone 9D §4.2; record like 10S.24; update master audit.

Path C (P0-5 prep):
  Checklist Play Console assets/signing with owner; still no upload/submit.

Boundaries: read-only Production; preserve WIP.
```

---

*Supersedes prep-only [phase-10s25-iphone-9d-and-release-continuation.md](./phase-10s25-iphone-9d-and-release-continuation.md) for parity/release content.*

*End of Phase 10S.25.*