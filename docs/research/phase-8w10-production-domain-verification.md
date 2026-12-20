# Phase 8W.10 — Primary Production deployment and domain verification

**Audit time (UTC):** 2026-12-15T00:58:49Z (`hostname`: `Icon-MacBookPro`)  
**Target commit:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d` (`eccc4fa`)  
**Method:** Git + GitHub API (commit statuses, deployments, deployment statuses) + public HTTP/HTML/JS probes — **no** Vercel CLI, **no** deploy/promote/DNS/domain changes, **no** secrets recorded

**Overall result:** **PASS** — `music-data-base` Production for `eccc4fa` is **Ready/Success**; canonical domains serve the same artifact as that deployment; A1 biometric symbols are present in public JS bundles on `www`.

---

## 1. Git integrity

| Check | Value |
|-------|--------|
| Branch | `main` |
| Local `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| Match expected `eccc4fa`? | **Yes** |

**Working tree:** `git status --short` → **32** lines at audit time.

- **8** modified paths (unchanged unrelated WIP from prior phases): `app/api/upload-audio/route.ts`, `lib/desktop-media-queue.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/server-supabase.ts`, `lib/song-storage-path.ts`, `lib/upload-lock-server.ts`, `scripts/verify-desktop-regression-lock.mjs`
- **24** untracked paths (research docs, staging verify scripts, tests) including `phase-8w9-vercel-deployment-audit.md` and this file once written

**Note on “31 WIP lines”:** Phase 8W.9 closed with **31** status lines; **+1** is the untracked `phase-8w9-vercel-deployment-audit.md` from that audit. No staging, commit, stash, reset, or clean was performed in 8W.10.

---

## 2. Primary Vercel project — `music-data-base` @ `eccc4fa`

Evidence source: GitHub **Deployments API** + **deployment statuses** (not commit-check aggregation alone).

| Field | Value |
|-------|--------|
| **GitHub deployment ID** | `8553652087` |
| **GitHub deployment status ID** | `24831369212` |
| **Deployment SHA** | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| **Environment (GitHub label)** | `Production – music-data-base` |
| **State** | **Ready / Success** — `state: success`, description “Deployment has completed” |
| **Completion time (UTC)** | `2026-12-15T00:56:45Z` |
| **Vercel dashboard deployment slug** (from GitHub status `target_url`) | `EGK576hb6MCmAv4QfMpsHcVFVTjk` |
| **Production / deployment URL (public)** | `https://music-data-base-1zb49ll3o-zudon1226-5137s-projects.vercel.app` |
| **Latest Production deployment for this project?** | **Yes** — newest row in `deployments?environment=Production – music-data-base` is `8553652087` @ `eccc4fa`; prior row is `8548747921` @ `12f8ed4` |

**Prior Production note (`12f8ed4`):** GitHub deployment status for `8548747921` reports **`failure`** (`2026-12-14T21:05:25Z`). Public `www` did not rely on a successful `12f8ed4` Production build for the bytes audited here (see §3).

**Commit-level GitHub aggregate state:** `failure` on the commit because **non-primary** checks failed (`App | Default`, `Vercel – music-data-base-pwa-clean-git-baseline-recovered`). Primary **`Vercel – music-data-base`** check is **`success`** (`2026-12-15T00:56:45Z`), consistent with the deployment status API above.

| Vercel GitHub check @ `eccc4fa` | State |
|---------------------------------|--------|
| **Vercel – music-data-base** | **success** |
| **Vercel – music-data-base-ludd** | **success** |
| **Vercel – music-data-base-pwa-clean-git-baseline-recovered** | **failure** |
| **App | Default** (App Store Connect) | **failure** |

---

## 3. Domain ownership, aliases, and traffic

### Domain → project (ownership / assignment)

| Domain | Assigned Vercel project (evidence) | Confidence |
|--------|-----------------------------------|------------|
| **`www.digitalmusicdatabase.com`** | **`music-data-base`** | **High** — same HTML ETag and identical `/_next/static/chunks/*` hashes vs `music-data-base` Production deployment URL and `music-data-base.vercel.app` |
| **`digitalmusicdatabase.com`** | **`music-data-base`** (via apex → www) | **High** — `HTTP 308` → `https://www.digitalmusicdatabase.com/`; `server: Vercel` |
| **`music-data-base.vercel.app`** | **`music-data-base`** | **Definitional** (default project hostname) |

**Not canonical Production web for MDB:**

| Project | Role @ audit |
|---------|----------------|
| **`music-data-base-ludd`** | Separate Production deployment @ `eccc4fa` (`8553625083`, completed `2026-12-15T00:55:11Z`). Deployment hostname returns **Vercel SSO / login** (302 to `vercel.com/sso-api`). Different app shell (`x-matched-path: /login`, SvelteKit-style `immutable/chunks`). **Does not match** `www` chunk graph or ETag. |
| **`music-data-base-pwa-clean-git-baseline-recovered`** | GitHub check **failure** on `eccc4fa`; **no** GitHub `deployments` row for this SHA. **No evidence** of serving `www`. |

### Assigned domain vs bytes receiving traffic

For **`www`** and **`digitalmusicdatabase.com`**, **traffic matches** the **`eccc4fa`** **`music-data-base`** Production deployment artifact:

| URL | `ETag` on `/` | `/_next/static/chunks/0i.9v0246zggd.js` host |
|-----|----------------|-----------------------------------------------|
| `https://www.digitalmusicdatabase.com/` | `"c7d367bbdee884eea5f0d8eccb491988"` | `www.digitalmusicdatabase.com` |
| `https://music-data-base.vercel.app/` | **same** | `music-data-base.vercel.app` |
| `https://music-data-base-1zb49ll3o-zudon1226-5137s-projects.vercel.app/` | **same** | that deployment host |

Historical Phase 4Y audit (2026-12-05) already correlated `www`, apex, and `music-data-base.vercel.app` chunk paths; this audit **re-confirms** alignment after the 8W.8 push using ETag + chunk identity at `eccc4fa`.

**SHA currently serving domains:** **Deployment identity = `eccc4fa`** (via alias to latest successful **Production – music-data-base** deployment). HTTP probes cannot print a git SHA from Vercel headers; coupling is **ETag + chunk parity** with the GitHub-registered Production deployment URL for `8553652087`.

---

## 4. A1 biometric deployment verification (artifact only)

**Scope:** Confirm biometric **implementation symbols** ship in the **same** built JS served on `www` as on the `eccc4fa` Production deployment URL. **Not** device/hardware QA.

| Check | Result |
|-------|--------|
| Primary Production @ `eccc4fa` build succeeded? | **Yes** (§2) |
| `www` serves that build? | **Yes** (§3 ETag/chunks) |
| Biometric strings in public chunks on `www`? | **Yes** — e.g. `BiometricSession`, `lockBiometricSession`, `enrollBiometric`, user-facing copy `enabling biometric unlock` in `/_next/static/chunks/0cdct5pkhv5wd.js` (and related chunks); **same hits** on deployment hostname |
| Native-only packages (`aparajita`, etc.) in homepage chunk sample? | **Not required in initial HTML**; server bundles may tree-shake; enrollment copy and session helpers **are present** in scanned chunks |

**Conclusion:** **A1 biometric code is deployed** on the artifact behind **`www.digitalmusicdatabase.com`** as of this audit, consistent with commit **`eccc4fa`**.

---

## 5. Access limitations

| Tool | Status |
|------|--------|
| **Vercel CLI** | Not installed / not used — no dashboard domain list, no `dpl_*` from API, no build logs |
| **GitHub API** | Available (read-only); no tokens in this document |
| **Vercel dashboard** | Owner-only for formal domain assignment UI and env **names** |

Limitations do **not** block this audit’s primary conclusions because **deployment status API** reported success and **public HTTP** matched deployment URLs.

---

## 6. Explicit prohibitions (honored)

No `vercel deploy`, redeploy, promotion, domain/DNS/project changes, `cap sync`, `capacitor.config.*` / native edits, git commit/push, or Production database access.

---

## 7. Result summary

| Criterion | Result |
|-----------|--------|
| Git @ `eccc4fa` | **PASS** |
| **music-data-base** Production deployment complete @ `eccc4fa` | **PASS** |
| **`www` / apex** served by **`music-data-base`** @ `eccc4fa` artifact | **PASS** |
| A1 symbols in live JS bundles | **PASS** (deployment identity) |
| Secondary projects / ASC / PWA baseline | **INCOMPLETE** / **out of scope** for primary acceptance (failures noted) |

**Classification:** **PASS** for primary Production web + domain alignment.

---

## 8. Recommended safe next step

Under production-first workflow: run **owner Production acceptance** for `eccc4fa` (password login, creator/listener smoke, confirm beta payment locks unchanged) on **`https://www.digitalmusicdatabase.com`**. **Authorize separately** before `npx cap sync` or native store biometric hardware QA. Optionally triage **PWA baseline** and **App Store Connect** failures on `eccc4fa` without redeploying unless owner directs.

This audit does **not** execute those steps.