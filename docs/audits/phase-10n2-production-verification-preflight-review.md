# Phase 10N.2 — Production platform_errors verification preflight review (static only)

**Reviewed (UTC):** 2026-12-17T01:00:00Z  
**Inputs:** [10N.1 runbook](./phase-10n1-platform-errors-production-verification-runbook.md), [10N](./phase-10n-platform-errors-api-access-verification.md), `scripts/verify-public-beta-monitoring.mjs`, [master audit](./public-beta-readiness-master-audit.md)

**Boundary:** Static review and local non-network tests only. **No** Production/staging HTTP, Supabase mutations, or full monitoring script execution (would invoke live block when `.env.local` has Supabase keys).

**Production runtime verification:** **NOT_VERIFIED** (unchanged).

---

## 1. Runbook vs implementation — command / env / options

| Runbook claim | Implementation | Status |
|---------------|----------------|--------|
| Script path `node scripts/verify-public-beta-monitoring.mjs` | Matches file header usage | **OK** |
| Optional `VERIFY_BASE_URL` | Line 75: `VERIFY_BASE_URL \|\| NEXT_PUBLIC_SITE_URL \|\| http://127.0.0.1:3000` | **OK** |
| No CLI flags | No `process.argv` parsing | **OK** |
| Keys from `.env.local` + `process.env` | `loadEnv()`: spread `process.env`, then **each** `.env.local` line **overwrites** | **OK** (see §2) |
| Live when Supabase env complete | `liveChecks()` if url + service + anon all truthy | **OK** |
| Reachability probe | `GET ${baseUrl}/api/launch/checklist`, status &lt; 500 | **OK** |
| Preflight `curl …/api/launch/identity` | Repo has **`/api/launch/supabase-server-identity`** only — **no** `/api/launch/identity` route | **FIXED** in 10N.1 |
| Preflight §2.5 step 4 `node -e` on `process.env` only | Does **not** read `.env.local`; can pass while file still points at staging | **FIXED** (note added to runbook) |

**Risk:** On a dev machine with a populated `.env.local`, running the harness **will** enter the live block (create users, HTTP, deletes) unless keys are removed from the file or the operator uses an isolated env file workflow the script does **not** natively support.

---

## 2. `.env.local` precedence and mis-target risks

**Accurate:** `.env.local` wins over shell `export` for any key defined in the file.

| Scenario | Risk |
|----------|------|
| Staging Supabase in `.env.local` + Production `VERIFY_BASE_URL` in shell | App hits Production; DB writes go to **staging** (or vice versa) | **High** |
| Production Supabase + `NEXT_PUBLIC_SITE_URL` = Preview/staging URL, `VERIFY_BASE_URL` unset | HTTP hits wrong host; DB Production | **High** |
| Preflight grep + identity curl correct, but live keys still staging | Operator false confidence | **Medium** |
| `node -e` ref check without loading `.env.local` | False PASS | **Medium** — use grep of `.env.local` as authoritative |

**Mitigation (documented):** Align **both** Supabase trio and app base URL to Production; prefer grep step over shell-only `node -e`; confirm `supabase-server-identity` matches `aehuszoadgqtbkxsliyy` immediately before live run.

---

## 3. Harness mapping → 10N §5 (T1–T3, T5, T7, T9)

| ID | Plan expectation | Script live behavior | Match |
|----|------------------|----------------------|-------|
| **T1** | POST no auth → **401** | `unauthenticated error POST blocked` asserts status === 401 | **OK** |
| **T2** | POST auth → **200** `{ ok: true }`, row user A | `authenticated user error POST` passes on **200** or **`setupRequired`** (no table / degraded) — does **not** assert body `{ ok: true }` alone | **Partial** — Production with table should be 200; runbook should note setupRequired escape hatch |
| **T3** | Body `userId: B` → row owner A | Service-role select `user_id === listener` + `user spoofing blocked` | **OK** when row exists; **weak** if POST only returns setupRequired (passes without DB proof) |
| **T5** | GET `scope=mine` → **200**, own rows | `Listener own error GET` — ok or setupRequired; does not assert empty vs non-empty | **Partial** |
| **T7** | GET `scope=global` non-admin → **403** | Listener + Artist global → 403 | **OK** (superset of single-user T7) |
| **T9** | Secrets not stored raw | `secrets redacted before storage` on message/details after POST | **OK** on API path; **N/A** if only setupRequired |

Static route alignment (no live): POST uses `resolveStrictRequestUserId` only — no `body.userId` in insert path — supports T3 design.

---

## 4. Account creation, cleanup, residue risks

| Step | Behavior | Residue risk |
|------|----------|--------------|
| `createUser` ×2 | `@probe.local` emails; abort on failure with `finally` | Partial: first user cleaned if second fails |
| `profiles` upsert | `user_id` + `account_type` only; **errors not checked** | Upsert may fail without `id` (= auth uuid); **non-fatal** for harness |
| Unreachable app branch | Direct `platform_errors` insert **without** API redaction | **High** if mis-run on Production — runbook already warns |
| `finally` | Delete by `createdErrorIds`, delete all errors by `user_id`, `deleteUser` each | **Errors not checked**; `temp test data cleaned up` always **PASS** |
| FK `platform_errors.user_id` | `ON DELETE SET NULL` | If error deletes fail, `deleteUser` leaves orphan rows (null `user_id`) with probe content |
| `profiles` | `id` → `auth.users` **CASCADE** | Removed when `deleteUser` succeeds |

**Manual SQL** in runbook (`mdb-mon-%@probe.local`) remains valid for auth users; add orphan `platform_errors` by `action IN ('verify-upload','verify-direct')` if needed.

---

## 5. Manual probes T4, T6, T8, T10 vs route / RLS

| ID | Runbook expected | Source evidence | Status |
|----|------------------|-----------------|--------|
| **T4** | GET no auth → **401** | `route.ts` L27–29: 401 + `errors: []` | **OK** |
| **T6** | Auth A, `scope=mine&userId=B` → **403** | L38–39: cross-user non-admin → 403 + `errors: []` | **OK** (default `scope=mine` L24) |
| **T8** | Admin `scope=global` → **200** + `errors` | L42–44 admin; L77 `{ errors: data }` | **OK** on Production (table present). **503/200 setupRequired** only if table missing (unlikely post-10M) |
| **T10** | Anon REST → empty | RLS policies **authenticated** + `user_id = auth.uid()` only; anon `auth.uid()` null → no rows | **OK** for semantics; response may be **`[]` with 200** or permission error if table grants differ — runbook softened |

T8 note on service role: GET global uses `getPlatformErrorServiceClient()` server-side — accurate for admin global list.

---

## 6. Documentation changes (10N.2)

| File | Change |
|------|--------|
| [phase-10n1-platform-errors-production-verification-runbook.md](./phase-10n1-platform-errors-production-verification-runbook.md) | Identity URL; preflight step 4 caveat; T2/T5/setupRequired; cleanup honesty; success criteria; profile upsert note |
| [phase-10n-platform-errors-api-access-verification.md](./phase-10n-platform-errors-api-access-verification.md) | 10N.2 preflight pointer |
| [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md) | 10N.2 static preflight; runtime still **NOT_VERIFIED** |

---

## 7. Static test results (10N.2 — no live harness)

| Check | Result |
|-------|--------|
| `node lib/platform-error-reporting.redaction.test.mjs` | **PASS** (5/5) |
| Monitoring script static subset (route auth strings, identity route path) | **PASS** (4/4) |
| `node scripts/verify-public-beta-monitoring.mjs` (full, may hit live) | **Not run** per phase boundary |

---

## 8. Discrepancies summary

1. **Wrong identity URL** in runbook preflight (`/identity` → `supabase-server-identity`).  
2. **Preflight `node -e`** does not load `.env.local`.  
3. **T2/T5** harness accepts `setupRequired` — not strict 200 + row proof.  
4. **Cleanup** always logs PASS; DB deletes not verified.  
5. **Profiles upsert** unchecked; may omit `id` column.  
6. **No `SKIP_LIVE`** flag — full script run with local env is implicitly live.

---

## Safety attestation

Static documentation review and non-network tests only. **Production runtime verification remains NOT_VERIFIED.**