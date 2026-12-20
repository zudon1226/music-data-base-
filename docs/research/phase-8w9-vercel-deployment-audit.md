# Phase 8W.9 — Read-only Vercel deployment audit

**Audit time (UTC):** 2026-12-15 (~00:55Z GitHub deployment timestamps; status re-checked during audit)  
**Git SHA under audit:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**Method:** GitHub API (`gh api`) commit statuses + deployments — **no** `vercel` CLI (not installed), **no** deploy/promote/redeploy

---

## 1. Git baseline

| Check | Value |
|-------|--------|
| Branch | `main` |
| Local `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| WIP `git status` lines | **31** (8 unchanged modified paths + research docs including this report; **no** WIP committed) |

Phase 8W.8 push triggered automation for this SHA on `main`.

---

## 2. Linked Vercel projects (from GitHub commit statuses)

Three Vercel GitHub checks fired on `eccc4fa` (2026-12-15T00:53:36Z):

| Status context | Audit snapshot | Environment label (GitHub deployments API) |
|----------------|----------------|---------------------------------------------|
| **Vercel – music-data-base** | **Pending** — “Vercel is deploying your app” | Latest registered deployment for this SHA: **none yet** in deployments list; prior Production deploy = `12f8ed4` (2025-12-14T21:05:24Z) |
| **Vercel – music-data-base-ludd** | **Success** — “Deployment has completed” | **Production – music-data-base-ludd** @ `eccc4fa` (deployment id `8553625083`, 2026-12-15T00:55:11Z) |
| **Vercel – music-data-base-pwa-clean-git-baseline-recovered** | **Pending** | No `eccc4fa` row in GitHub deployments sample |

**Non-Vercel check on same commit:** `App | Default` (App Store Connect) — **pending** / in progress (out of scope for Vercel classification).

**Repo ↔ Vercel:** Git integration via `vercel[bot]` on `zudon1226/music-data-base-`. No `.vercel/` directory in this checkout (local project link not present).

**Production branch behavior (inferred):** Pushes to **`main`** enqueue deployments labeled **Production – music-data-base** and **Production – music-data-base-ludd** (consistent with prior 8W.3/8W.8 notes). **Preview** deployments in history use non-`main` refs (`Preview – music-data-base*`).

**Uncertainty (read-only limit):** Which Vercel project serves `https://www.digitalmusicdatabase.com` is **not** confirmed without Vercel dashboard or CLI. Capacitor `server.url` points at that hostname.

---

## 3. Was Phase 8W.8 push the trigger?

**Yes.** Status entries created **2026-12-15T00:53:36Z** on commit `eccc4fa`, immediately after the 8W.8 push window.  
**Deployment SHA:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d` (short `eccc4fa`) on **music-data-base-ludd** Production.

---

## 4. A1 biometric code on deployed artifacts

Commit `eccc4fa` **includes** Phase A1 biometric implementation (commit C in 8W.6). Any **successful** Vercel build from this SHA **bundles** biometric JS/UI in the web app.

| Target | SHA | Biometric in build? | Live at audit time |
|--------|-----|---------------------|-------------------|
| **music-data-base-ludd** Production | `eccc4fa` | **Yes** (if build green) | **Likely yes** — GitHub check **success**; deployment URL host: `music-data-base-ludd-…vercel.app` (Preview-style deployment URL, not custom domain) |
| **music-data-base** Production | *pending* | Will be **yes** when complete | **No** — still deploying; Production still on **`12f8ed4`** per last GitHub deployment record |
| **www.digitalmusicdatabase.com** | Unknown | **Not verified** | Treat as **still `12f8ed4` or in-flight** until owner confirms primary project build |

Native Capacitor apps load remote `server.url`; they receive A1 JS only after the **primary** Production deployment that backs that URL serves `eccc4fa`.

---

## 5. Authentication / access blockers

| Tool | Availability |
|------|----------------|
| **Vercel CLI** | **Not installed** (`vercel: command not found`) — no `vercel ls`, env inspection, or project settings |
| **GitHub CLI** | **Authenticated** (read-only API used) — no tokens recorded in this report |
| **Vercel dashboard** | Owner access required for build logs, env names (not values), custom-domain mapping |

---

## 6. Actions not performed

- `vercel deploy` / redeploy / promote  
- Production or env configuration changes  
- `cap sync`, git commit/push  
- Exposure of env var **values** or secrets  

---

## 7. Recommended safe next steps

1. **Owner:** Open Vercel dashboard → **music-data-base** project → confirm build for `eccc4fa` completes (GitHub still **pending** at audit).  
2. **Owner:** Confirm which project owns **www.digitalmusicdatabase.com** and that its Production alias points to the successful `eccc4fa` deployment.  
3. **After primary Production is green:** HTTP smoke on web (password login; biometric UI only on native) — **not** a substitute for device QA.  
4. **Optional:** Install/auth `vercel` CLI read-only for future audits (`vercel ls`, `vercel inspect`).  
5. **Capacitor:** Proceed with `npx cap sync` only after intentional Production acceptance of `eccc4fa` (8W.7).

---

## 8. Summary

| Item | Result |
|------|--------|
| Push triggered Vercel? | **Yes** |
| Overall GitHub state for `eccc4fa` | **pending** (4 checks; 1 Vercel success, 2 Vercel pending, 1 ASC pending) |
| **music-data-base-ludd** | **Production**, **success**, SHA **eccc4fa** |
| **music-data-base** (primary) | **Production build in progress** at audit; prior deploy **12f8ed4** |
| A1 on primary www | **Not yet** until primary Production completes and aliases update |