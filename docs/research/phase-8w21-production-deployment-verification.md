# Phase 8W.21 — Commit A Production deployment verification

**Audit time (UTC):** 2026-12-15T01:54:16Z (status captured; HTTP probes immediately after)  
**Expected commit:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`)  
**Primary project:** `music-data-base`  
**Canonical domain:** `https://www.digitalmusicdatabase.com`  
**Method:** GitHub commit statuses + deployments API + public HTTP (read-only). No Vercel CLI, deploy, promote, or env changes.

---

## 1. GitHub — Vercel status @ `5bee84e`

| Context | State | Updated (UTC) | Role |
|---------|--------|---------------|------|
| **Vercel – music-data-base** | **success** | 2026-12-15T01:51:59Z | **Primary** |
| Vercel – music-data-base-ludd | success | 01:50:45Z | Out of scope |
| Vercel – music-data-base-pwa-clean-git-baseline-recovered | failure | 01:49:24Z | Out of scope |
| App \| Default | failure | 01:51:13Z | Out of scope |

**Aggregate commit `state`:** `failure` (non-primary checks only).

**Primary build:** **Completed successfully** — description “Deployment has completed”.

---

## 2. Primary Production deployment record

| Field | Value |
|-------|--------|
| GitHub deployment ID | `8554615746` |
| Environment | `Production – music-data-base` |
| **SHA** | `5bee84ed56f3c9046e948325a63b6cd17653fe57` |
| Status | **success** |
| Completed (UTC) | 2026-12-15T01:52:00Z |
| Dashboard deployment slug | `Bdy2VQWug7WGqJHiqEKkCZDRjQwM` |
| Deployment URL | `https://music-data-base-ez48i2zyz-zudon1226-5137s-projects.vercel.app` |

**Prior Production – music-data-base:** `8553652087` @ `eccc4fa` (2026-12-15T00:56:45Z).

---

## 3. Canonical and alias HTTP verification

### ETag and chunk fingerprints

| URL | HTTP | `ETag` | First chunk scripts (sample) |
|-----|------|--------|------------------------------|
| **www.digitalmusicdatabase.com** | 200 | `"793ec87e6744595af1dc3c17bcbc32ca"` | `0dl8aclac.otw.js`, `0i.9v0246zggd.js`, `0ttyudwm_uvkx.js`, … |
| **music-data-base.vercel.app** | 200 | **Same** | **Same list** |
| **5bee84e deployment URL** (`…ez48i2zyz…`) | 200 | **Same** | **Same list** |
| **eccc4fa deployment URL** (`…1zb49ll3o…`, immutable) | 200 | `"c7d367bbdee884eea5f0d8eccb491988"` | Overlapping chunk names but **different ETag** (prior deployment artifact) |

**Phase 8W.10 baseline (`www` @ `eccc4fa`):** `ETag` `"c7d367bbdee884eea5f0d8eccb491988"`.

**Change after `5bee84e` Production:** `www` / default Vercel hostname / new deployment URL share **`793ec87e…`** and identical `/_next/static/chunks/*` references — **not** the old `c7d367…` fingerprint.

**Interpretation:** Production aliases for **`www`** and **`music-data-base.vercel.app`** route to the **same built artifact** as the GitHub-registered **`5bee84e`** deployment URL. The canonical domain is **not** stuck on the `eccc4fa` ETag observed in 8W.10.

### Serving vs merely deployed

| Check | Result |
|-------|--------|
| Deployment exists @ `5bee84e` | **Yes** (GitHub API) |
| **`www` serves that artifact** | **Yes** — ETag/chunk parity with `…ez48i2zyz…` deployment host |
| **`music-data-base.vercel.app` independent** | **Yes** — matches `www` |

---

## 4. Secondary projects (not primary)

| Project | @ `5bee84e` | Notes |
|---------|-------------|--------|
| music-data-base-ludd | Deployment `8554594608`, success | Separate hostname; not used for canonical verdict |
| PWA baseline | Failed | Irrelevant to Production web |

---

## 5. Access limitations

- **Vercel dashboard / CLI:** Not used; no build logs or env inspection.
- Evidence: **GitHub API** + **HTTP** only; no secrets recorded.

---

## 6. Layered outcomes

| Layer | Result |
|-------|--------|
| Git `origin/main` @ `5bee84e` | Assumed from 8W.20 push (not re-pushed here) |
| **Primary Vercel build** | **Success** |
| **Primary Production deployment SHA** | **`5bee84e`** |
| **Canonical `www` runtime** | **Verified** — new ETag vs `eccc4fa`; matches primary deployment URL |

---

## 7. Final verdict

### **PASS**

Primary **music-data-base** Production deployment for **`5bee84ed56f3c9046e948325a63b6cd17653fe57`** completed successfully, and **`https://www.digitalmusicdatabase.com`** (and **`music-data-base.vercel.app`**) serve the same deployment artifact as the registered Production deployment URL for that commit.

---

## 8. Recommended follow-up (not in scope)

- Owner Production smoke (login, playback, preview-staging env on Preview only if testing URL resolver in deployed app).
- Optional HTTP probes for staging Preview deployments — separate from this Production PASS.
- No further commit required for deployment completion.