# Phase 8W.23 — Production environment confirmation and support verifier investigation

**Audit time (UTC):** 2026-12-15 (~02:15Z)  
**Baseline commit:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`)  
**Primary Vercel project:** `music-data-base` (team linked for read-only CLI)  
**Expected Production Supabase ref:** `aehuszoadgqtbkxsliyy`  
**Expected staging ref:** `jzlegcbotqfzevtczwhx`  
**Method:** Read-only Vercel inspection + verifier forensics. **No** application edits, remote env changes, migrations, Production DB/storage mutations, commit, push, or deploy.

---

## 1. Side effects (local only)

| Action | Result |
|--------|--------|
| `npx vercel link --yes --project music-data-base` | Created local `.vercel/` link + `.env.local` containing **`VERCEL_OIDC_TOKEN` only** (CLI auth). Did **not** run `vercel env pull` against Production secrets. |
| WIP | **Preserved** — `lib/founding-access.ts`, `lib/legal-acceptance-service.ts` still modified unstaged |

---

## 2. Task A — Production environment confirmation

### 2.1 Vercel Production variables (names only)

Read via `npx vercel env ls --environment production` on linked **music-data-base**:

| Variable | Listed on Production? | Notes |
|----------|----------------------|--------|
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Type **Secret** (value not shown by CLI list) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Secret |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Secret |
| `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED` | **No** | — |
| `MDB_PREVIEW_SUPABASE_ENABLED` | **No** | — |
| `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY` | **No** | — |

Beta lock vars present on Production (config entries, values not decoded here):  
`NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED`, `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED`, `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED`, `NEXT_PUBLIC_FOUNDING_BETA_LOCKED`.

### 2.2 Preview separation (names only)

`npx vercel env ls --environment preview` includes staging control plane vars:

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED`, `MDB_PREVIEW_SUPABASE_ENABLED`
- `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY`

**Interpretation:** Preview is configured for explicit staging identity; Production does **not** list preview-staging enablement flags. This supports **environment separation at configuration-name level**.

### 2.3 Supabase ref confirmation (`aehuszoadgqtbkxsliyy`)

| Method | Result |
|--------|--------|
| Vercel CLI `env get` | **Unavailable** (CLI 68.x: no `vercel env get` command) |
| `vercel env pull` + parse ref | **Not performed** — blocked as pulling full decrypted Production secrets to disk exceeds read-only ref confirmation scope |
| Bundled Production JS | **Not used** (per phase boundary) |

**Conclusion for Task A:** Production has the expected **Supabase variable names** and **lacks preview-staging flags**, but the **hosted `NEXT_PUBLIC_SUPABASE_URL` project reference is not independently verified in this phase** without owner dashboard review or an approved one-field ref probe that never persists secrets.

### 2.4 Production deployment snapshot (non-secret)

Latest Production deployment inspected (~24m before audit):

- **Target:** production  
- **Status:** Ready  
- **Aliases include:** `https://www.digitalmusicdatabase.com`, `https://digitalmusicdatabase.com`  
- Deployment id: `dpl_Bdy2VQWug7WGqJHiqEKkCZDRjQwM` (metadata JSON did not expose `githubCommitSha` in CLI output)

Align commit SHA with `5bee84e` via owner/Vercel UI or `vercel inspect` build source if needed.

---

## 3. Task B — Support verifier investigation

### 3.1 Scripts under review

| Script | Role |
|--------|------|
| `scripts/verify-public-beta-support.mjs` | Support tickets: static grep checks + optional live Supabase RLS/storage probes |
| `scripts/verify-public-beta-monitoring.mjs` | **Related, stricter** platform_errors checks (redaction in `lib/platform-error-reporting.ts`) |

`package.json`: `verify:public-beta-support` → support script only.

### 3.2 Static failure: `platform errors redaction`

**Verifier expectation (line 47):**

```text
errorsRoute.includes("redactSupportText")
```

where `errorsRoute` is `app/api/platform/errors/route.ts`.

**Actual implementation:**

| Layer | Redaction |
|-------|-----------|
| `app/api/platform/errors/route.ts` | Calls `sanitizePlatformErrorDetails(body.details)` on POST; no inline `redactSupportText` string |
| `lib/platform-error-reporting.ts` | `sanitizePlatformErrorDetails` → `redactSupportText` + `BLOCKED_DETAIL_KEYS` (tokens, cookies, Stripe, service_role, etc.) |
| `app/api/support/tickets/route.ts` | Direct `redactSupportText` on subject/description |

**Assessment:** **Outdated verifier expectation**, not evidence of a disclosure gap.  
`verify-public-beta-monitoring.mjs` already asserts:

- `shared redaction lib` → `reportingLib.includes("redactSupportText") && reportingLib.includes("BLOCKED_DETAIL_KEYS")`  
- Pattern probe for secret stripping  

That monitoring script **passes** the static redaction bar.

### 3.3 Node 20 WebSocket interruption

**Symptom:** After static checks, `createClient()` in `liveChecks()` throws:

```text
Error: Node.js 20 detected without native WebSocket support.
Suggested solution: For Node < 22, install "ws" package ...
```

**Assessment:**

- **Environmental** for Node **v20.20.2** in this workspace (`@supabase/realtime-js` realtime client bootstrap).
- Repo does **not** depend on `ws`; no Node `engines` pin to 22 in `package.json`.
- **NVM has v22.23.5** — usable test path without weakening checks.

### 3.4 Node 22 live path (staging only)

Live checks were run with credentials merged from **`.env.staging.local`** only after ref guard `jzlegcbotqfzevtczwhx` (no Production mutations).

Staging URL shape (no secrets): `https://` + staging ref + `.supabase.co` + **trailing slash**; length 49.

| Runtime | Exit | Outcome |
|---------|------|---------|
| Node 20 + staging env | **1** | Static FAIL (redaction grep); **crash** before live assertions complete |
| Node 22 + staging env | **1** | Static FAIL (same); **WebSocket OK**; `PASS DB support_tickets.ticket_number`; **FAIL** `create temp user — Invalid path specified in request URL`; cleanup ran |
| Node 20 static-only (Supabase env cleared) | **1** | Only static redaction FAIL; `SKIP live checks` |
| Node 22 static-only (Supabase env cleared) | **1** | Same as Node 20 static-only |

**Live assessment:** Node 22 **unblocks** the Supabase client initializer; remaining failure is **staging Auth Admin API URL/path** (likely trailing-slash or key/project pairing), not a support-feature regression in app code. **Not re-run against Production.**

### 3.5 Exact exit codes (focused runs)

| Command | Exit |
|---------|------|
| `NEXT_PUBLIC_SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_ANON_KEY= node scripts/verify-public-beta-support.mjs` | **1** |
| Same with Node **22.23.5** | **1** |
| `NEXT_PUBLIC_SUPABASE_URL= … node scripts/verify-public-beta-monitoring.mjs` | **0** |
| Node 20 + `.env.staging.local` merged env → `verify-public-beta-support.mjs` | **1** (WebSocket crash) |
| Node 22 + staging merged env → `verify-public-beta-support.mjs` | **1** (static + `create temp user`) |

### 3.6 Security posture

- **Do not** drop the redaction static check without retargeting it to `lib/platform-error-reporting.ts` (as monitoring verifier does).
- **Do not** weaken live RLS/storage tests; fix runtime (Node 22 and/or `ws` transport) and staging URL/auth config instead.

---

## 4. Verdict

### **CONDITIONAL**

| Area | Status |
|------|--------|
| **A — Production Supabase ref** | **Outstanding** — variable names and anti-staging flags look correct; **ref `aehuszoadgqtbkxsliyy` not decrypted/confirmed** in this audit |
| **B — Disclosure risk from static FAIL** | **None identified** — grep targets wrong file |
| **B — Node 20 WebSocket** | **Environmental**; Node **22** path available locally |
| **B — Full support verifier green** | **Blocked** by outdated static grep + staging live auth URL error |

---

## 5. Owner actions (recommended)

1. **Vercel Production dashboard:** Confirm `NEXT_PUBLIC_SUPABASE_URL` host ref is **`aehuszoadgqtbkxsliyy`** (view only; do not paste values into tickets).  
2. **Optional CLI ref probe:** If policy allows, run a one-shot ref extraction in a controlled session (no committed `.env` files) or use Vercel’s UI decrypted view for that single variable.  
3. **Verifier hygiene (future commit, not this phase):** Change `verify-public-beta-support.mjs` static redaction assert to match `verify-public-beta-monitoring.mjs` (`lib/platform-error-reporting.ts`).  
4. **Live verifier runs:** Use **Node ≥ 22** (or add `ws` + Realtime transport for Node 20); fix **staging** Supabase URL for Auth Admin (try **no trailing slash**) before expecting live support checks to pass.  
5. **Do not** run support live checks against **Production** (creates/deletes users and tickets).

---

## 6. Explicit non-actions

No application code edits, no Vercel Production/Preview env mutations, no migrations, no Production DB or storage changes, no commit, push, or deploy. No credentials, tokens, or keys recorded in this document.