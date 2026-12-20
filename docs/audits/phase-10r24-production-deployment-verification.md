# Phase 10R.24 — Post-merge Production deployment verification

**Verified (UTC):** 2026-12-17  
**Expected SHA:** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0` (PR [#26](https://github.com/zudon1226/music-data-base-/pull/26) merge)  
**Prior documented Production SHA:** `32c1a6ea34ad80754d411454f86e30e5748933af`  
**Method:** Read-only GitHub Status/Check Runs, Vercel CLI `inspect` / `ls` / build logs. **No** deploy, promote, rollback, or mutations.

---

## Executive summary

| Item | Result |
|------|--------|
| **Current Production deployed SHA** | **`6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`** (short `6c4ce27` in build logs) |
| **Deployment status** | **Ready** (`● Ready`) |
| **Production URL(s)** | https://www.digitalmusicdatabase.com · https://digitalmusicdatabase.com (aliases on current Production deployment) |
| **Deployment identity via launch probe** | **Not used** for acceptance (endpoint does not expose commit SHA) |
| **Production runtime acceptance (10R.23 §4)** | **May begin** — deployment gates **PASS** |

---

## 1. GitHub commit statuses (`6c4ce27`)

**Aggregate commit status:** `failure` (driven by **non–primary-project** checks; see §3).

| Context | State | Updated (UTC) | Dashboard |
|---------|-------|---------------|-----------|
| **Vercel – music-data-base** | **success** | 2026-12-17T01:58:29Z | [J3Q8Ak6xBLyH66S37ckAm8Y9aZX7](https://vercel.com/zudon1226-5137s-projects/music-data-base/J3Q8Ak6xBLyH66S37ckAm8Y9aZX7) |
| Vercel – music-data-base-ludd | success | 2026-12-17T01:56:50Z | [9XgrHhu6Dqa9STsqzh35o8tDvyJb](https://vercel.com/zudon1226-5137s-projects/music-data-base-ludd/9XgrHhu6Dqa9STsqzh35o8tDvyJb) |
| Vercel – music-data-base-pwa-clean-git-baseline-recovered | **failure** | 2026-12-17T01:55:31Z | [dpl_32xVhmox2Z57sEQ5yXgPVQLi8DKd](https://vercel.com/zudon1226-5137s-projects/music-data-base-pwa-clean-git-baseline-recovered/32xVhmox2Z57sEQ5yXgPVQLi8DKd) |
| App \| Default | **failure** | 2026-12-17T01:57:02Z | App Store Connect CI |

**Check runs:** 1 — `App | Default | Archive - iOS` → conclusion **`action_required`** (Xcode Cloud / App Store Connect; not Vercel).

**`origin/main` tip:** still **`6c4ce27`** — no newer commit promoted.

---

## 2. Primary Vercel Production deployment (`music-data-base`)

| Field | Value |
|-------|--------|
| **Project** | `music-data-base` |
| **Deployment ID** | `dpl_J3Q8Ak6xBLyH66S37ckAm8Y9aZX7` |
| **Environment** | **`production`** (`target: production`) |
| **Status** | **Ready** (not Building / Error / Canceled) |
| **Deployment URL** | https://music-data-base-m46msk94v-zudon1226-5137s-projects.vercel.app |
| **Git commit** | **`6c4ce27`** — build log: `Cloning github.com/zudon1226/music-data-base- (Branch: main, Commit: 6c4ce27)` |
| **Created** | 2026-12-16 20:54:04 EST (~4m after merge) |
| **Build duration** | ~1m 38s build + deploy; completed **2026-12-17T01:58:29Z** |
| **Production aliases** | `www.digitalmusicdatabase.com`, `digitalmusicdatabase.com`, `music-data-base.vercel.app`, `music-data-base-git-main-…` |

**Previous Production deployment (superseded):**

| Field | Value |
|-------|--------|
| ID | `dpl_ZXpG6a5Tviwd5RzFbFkeTNNcMWuY` |
| URL | `music-data-base-fljk5dvst-…` |
| Git commit (build log) | **`32c1a6e`** |

`vercel ls music-data-base` shows the **newest Production** row as **Ready**, ~26m before audit — matches `dpl_J3Q8Ak6x…`.

**Build/runtime errors (primary):** **None** — log ends with `Deployment completed` / `status ● Ready`.

**Live launch probe (informational only):** `GET https://www.digitalmusicdatabase.com/api/launch/status` → **200**, `ok: true`, tables ready. Does **not** prove SHA; identity established via Vercel logs + aliases above.

---

## 3. Check classification — what gates Production?

| Check | Gates **www.digitalmusicdatabase.com** on `6c4ce27`? | Role |
|-------|------------------------------------------------------|------|
| **Vercel – music-data-base** | **YES** | Canonical app project; **Production** deploy with custom domains |
| music-data-base-ludd | **NO** | Separate Vercel project (`music-data-base-ludd`); own Production target and URL (`music-data-base-ludd-…`); same commit, different host |
| music-data-base-pwa-clean-git-baseline-recovered | **NO** | Separate PWA baseline project; **failed build** — env misconfiguration on **that** project |
| App \| Default / Archive - iOS | **NO** | Apple/Xcode Cloud pipeline for native app |
| Vercel Preview Comments (PR bot) | **NO** | Encoded deployment feedback for Preview matrices; not a Production promotion gate |

**GitHub “red” overall status:** Expected when auxiliary projects or iOS CI fail; **does not** imply Production web deploy failed once **`Vercel – music-data-base`** is **success**.

### 3.1 Auxiliary failure detail (PWA project)

**Project:** `music-data-base-pwa-clean-git-baseline-recovered`  
**Deployment:** `dpl_32xVhmox2Z57sEQ5yXgPVQLi8DKd`  
**Status:** **Error**

**Log evidence (root cause):**

```
Error occurred prerendering page "/"
Error: NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.
Export encountered an error on /page: /
Command "npm run build" exited with 1
```

**Interpretation:** Missing **env var name** on the **PWA-clean** Vercel project (not a leak of values). **Not a blocker** for Production acceptance on **`music-data-base`** unless org policy requires all linked Vercel projects green.

### 3.2 Auxiliary success (ludd)

**Project:** `music-data-base-ludd` · **Ready** · `target: production` on **ludd** hostname only — parallel matrix, not the Digital Music Database custom domain.

### 3.3 App \| Default

iOS archive check **`action_required`** / status **failure** — native release track; **not** web Production.

---

## 4. Deployment acceptance criteria (10R.24)

| Criterion | Met? |
|-----------|------|
| `music-data-base` Production deployment **Ready** | **Yes** |
| Deployed Git SHA **exactly** `6c4ce27…` | **Yes** (Vercel build clone line) |
| Production domain on this deployment | **Yes** (`www` / apex aliases) |
| No newer/unintended commit promoted | **Yes** (`main` tip = merge commit) |
| Launch health alone sufficient | **No** (not used) |

**Verdict:** **PASS** — automatic Production deployment for PR #26 is **complete and correct**.

---

## 5. Production runtime acceptance

Per [10R.23](./phase-10r23-production-deployment-preflight.md) §4 (**RUNTIME** matrix): **authorized to start** now that deployment identity is confirmed.

**Still out of scope for 10R.24:** Phase **10S** bucket privacy (`songs` / `videos` still public per [10Q](./phase-10q-production-bucket-privacy-final-preflight.md)); execute only after runtime §4 pass.

---

## 6. Workspace boundaries

- Phase **10R.16** recovery stash: **preserved**
- Unrelated local WIP: **unchanged**
- No deploy/rollback/bucket/DB actions in this phase

---

*End of 10R.24 verification.*