# Phase 8W.20 — Commit A push and deployment verification

**Audit window (UTC):** 2026-12-15 (~01:48–01:51Z)  
**Commit pushed:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`)  
**Method:** `git push` + GitHub commit statuses / deployments API + public HTTP headers (read-only). **No** manual Vercel deploy, promote, migrations, or Production mutations.

---

## 1. Pre-push verification

| Check | Result |
|-------|--------|
| Branch | `main` |
| Local `HEAD` | `5bee84ed56f3c9046e948325a63b6cd17653fe57` |
| `origin/main` (before push) | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| Commits ahead of `origin/main` | **1** — `5bee84e fix: align Supabase runtime URLs for preview staging` |
| Files in `5bee84e` | **14** (matches Phase 8W.18 manifest, including `app/api/platform/storage-cleanup/route.ts`) |
| Unrelated WIP | **Preserved** — `lib/founding-access.ts`, `lib/legal-acceptance-service.ts` modified unstaged; research/scripts untracked |

---

## 2. Git push

| Item | Result |
|------|--------|
| Command | `git push origin main` (non-force) |
| Exit code | **0** |
| Remote update | `eccc4fa..5bee84e  main -> main` |
| `origin/main` (after fetch) | `5bee84ed56f3c9046e948325a63b6cd17653fe57` |

**Git push success:** **Yes.**

---

## 3. Vercel / deployment (primary: `music-data-base`)

Trigger: push to `main` at **2026-12-15T01:48:07Z** (GitHub status `created_at` on `5bee84e`).

### GitHub commit statuses @ `5bee84e` (last poll ~01:51Z)

| Context | State | Notes |
|---------|--------|--------|
| **Vercel – music-data-base** (primary) | **pending** | “Vercel is deploying your app”; dashboard slug `Bdy2VQWug7WGqJHiqEKkCZDRjQwM` |
| Vercel – music-data-base-ludd | **pending** → later deployment row **success** | **Not** primary per workflow |
| Vercel – music-data-base-pwa-clean-git-baseline-recovered | **failure** | Experimental project; out of scope |
| App \| Default | **pending** | App Store Connect — not Vercel |

**Aggregate commit `state`:** **failure** (driven by PWA baseline failure + pending primary).

### GitHub deployments API @ `5bee84e`

| Observation | Detail |
|---------------|--------|
| **Production – music-data-base** for `5bee84e` | **No** completed deployment row registered during audit window; primary check still **pending** |
| **Production – music-data-base-ludd** | Deployment `8554594608`, **success** `2026-12-15T01:50:45Z`, URL `music-data-base-ludd-8f4pv0jmi-…vercel.app` |
| Latest **Production – music-data-base** in history (any SHA) at audit | Still **`eccc4fa`** (`8553652087`, `2026-12-15T00:56:45Z`) until primary build completes |

**Primary Vercel Production build @ `5bee84e`:** **INCOMPLETE / pending** at end of audit (not claimed as Ready).

**Vercel CLI:** Not used; no tokens recorded.

---

## 4. Canonical domain runtime (read-only)

| URL | HTTP | `ETag` | Interpretation @ audit |
|-----|------|--------|-------------------------|
| `https://www.digitalmusicdatabase.com/` | 200 | `"c7d367bbdee884eea5f0d8eccb491988"` | **Unchanged** vs Phase 8W.10 (`eccc4fa` era) |
| `https://music-data-base.vercel.app/` | 200 | **Same ETag** | Aligned with `www` |

**`age` header:** ~3000s — cached prerender; **does not** by itself prove `5bee84e` is live.

**Canonical domain verified serving `5bee84e`:** **No** — no evidence of new deployment artifact; ETag parity with pre-push Production (`eccc4fa`) strongly suggests **prior** build still served until primary Vercel job completes and aliases update.

**Commit A code on `www`:** **Not verified** at audit time (deployment pending).

---

## 5. Distinct outcomes (summary)

| Layer | Status |
|-------|--------|
| **Git push** | **PASS** — `origin/main` = `5bee84e` |
| **Vercel build (primary `music-data-base`)** | **PENDING** at audit end |
| **Production deployment record (primary)** | **Still `eccc4fa`** until new success row |
| **Canonical `www` runtime @ `5bee84e`** | **NOT VERIFIED** — ETag unchanged |

**Staging promoted to Production:** **Not claimed** — normal `main` push triggers Production-linked Vercel builds; no manual promote performed; primary build not green at audit end.

---

## 6. WIP after push

Unchanged from pre-push: founding/legal modified unstaged; untracked docs (including 8W.19, this file once written) and staging scripts.

---

## 7. Recommended next steps (not executed)

1. **Owner:** Poll Vercel dashboard → **music-data-base** → confirm build for `5bee84e` → **Ready**.
2. Re-check GitHub **Vercel – music-data-base** status → **success** and new deployment id for SHA `5bee84e`.
3. **Production acceptance:** Compare `www` ETag or `/_next/static` chunk hashes vs prior `eccc4fa`; smoke `npm run verify:supabase-runtime-urls` logic indirectly via Preview if needed (read-only HTTP).
4. **Do not** treat **music-data-base-ludd** success as primary `www` acceptance.

---

## 8. Result

| Overall | **CONDITIONAL** |
|---------|------------------|

Push **succeeded**; **primary Production deployment and canonical domain verification for `5bee84e` remain incomplete** at audit cutoff (~01:51Z UTC).