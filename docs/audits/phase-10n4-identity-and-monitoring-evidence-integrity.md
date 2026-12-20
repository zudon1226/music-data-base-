# Phase 10N.4 — Identity verification and monitoring evidence integrity

**Completed (UTC):** 2026-12-17T03:00:00Z  
**Prior:** [10N.3](./phase-10n3-monitoring-harness-safety-hardening.md)

**Boundary:** Code + unit/static tests only. **No** live harness execution, Production/staging HTTP in verification, or DB mutations.

**Production runtime verification:** **NOT_VERIFIED** (unchanged).

---

## 1. Mandatory pre-mutation gate

| Gate | When | Mandatory? |
|------|------|------------|
| Static source checks | Always | Yes (no network) |
| Env `assessLiveMonitoringGate` | Before live block | Yes — includes `VERIFY_MONITORING_LIVE` + `VERIFY_MONITORING_PRODUCTION_OK` when Production URL ref |
| **`GET {VERIFY_BASE_URL}/api/launch/supabase-server-identity`** | **After** live gate, **before** `createUser` / DB writes | **Yes in live mode** — new in 10N.4 |
| `probeLiveApi` / platform_errors HTTP | After probe setup ready | Live only |

**Static mode** prints redacted preflight JSON and **does not** call identity, checklist, or Supabase.

---

## 2. Changes (10N.4)

| Area | Change |
|------|--------|
| Identity | `verifyMonitoringServerIdentityBeforeMutation` — HTTP 200 + `serverProjectRef` must match `expectedMonitoringSupabaseRef(env)` |
| Anon JWT | Production URL ref (`aehuszoadgqtbkxsliyy`) requires parseable anon ref **match** — fail-closed if missing/invalid |
| Profiles | `upsertMonitoringProbeProfiles` — explicit PASS/FAIL; **`probe setup ready`** false if upsert or sign-in fails |
| Cleanup | Delete `profiles` by `id` per probe user; report `CLEANUP_OK`/`CLEANUP_FAIL` per step |
| Orphan SQL | Includes `profiles` probe rows |

**Preserved:** `VERIFY_MONITORING_LIVE=1` and `VERIFY_MONITORING_PRODUCTION_OK=1` unchanged in role.

---

## 3. Files touched

- `lib/verify-public-beta-monitoring-safety.ts`
- `lib/verify-public-beta-monitoring-safety.test.mjs`
- `scripts/verify-public-beta-monitoring.mjs`
- `docs/audits/phase-10n1-platform-errors-production-verification-runbook.md`
- This audit

---

## 4. Verification (10N.4)

| Command | Result |
|---------|--------|
| `node lib/verify-public-beta-monitoring-safety.test.mjs` | **PASS** — opt-in, invalid anon Production fail-closed, identity mismatch/failure, profile upsert fail, partial cleanup |
| `node scripts/verify-public-beta-monitoring.mjs` (default env) | **PASS** — static only, **no** identity HTTP |
| `npx tsc --noEmit` | **PASS** |

**Not run:** Live monitoring with `VERIFY_MONITORING_LIVE=1` on Production.

---

## 5. Limitations

- Identity check trusts **deployed app** env wiring (same as manual owner curl); does not independently attest Supabase dashboard keys.
- Service-role key ref is not cross-checked to URL (only anon for Production fail-closed).
- Profile upsert failure aborts HTTP tests but runs cleanup for any created auth users.

---

## Safety attestation

No live Production/staging harness execution in 10N.4. **Production platform_errors E2E remains NOT_VERIFIED** until owner runs opt-in live procedure with evidence.