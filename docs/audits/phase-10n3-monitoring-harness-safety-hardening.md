# Phase 10N.3 — Monitoring harness safety hardening

**Completed (UTC):** 2026-12-17T02:00:00Z  
**Prior:** [10N.2 preflight review](./phase-10n2-production-verification-preflight-review.md)

**Boundary:** Code + static/unit tests only. **No** live Production/staging harness execution, commits, or DB mutations in this phase.

**Production runtime verification:** **NOT_VERIFIED** (unchanged).

**Follow-on:** [10N.4](./phase-10n4-identity-and-monitoring-evidence-integrity.md) — identity HTTP gate before mutations; Production anon JWT fail-closed; profile/cleanup integrity.

---

## 1. Objectives delivered

| # | Requirement | Implementation |
|---|-------------|----------------|
| 1 | Opt-in live; default static | `VERIFY_MONITORING_LIVE=1` required; else `SKIP live monitoring` |
| 2 | Production mutation confirm | `VERIFY_MONITORING_PRODUCTION_OK=1` when ref = `aehuszoadgqtbkxsliyy` |
| 3 | Project ref verify | `extractSupabaseProjectRefFromUrl` + optional anon JWT ref match |
| 4 | Split-brain fail-closed | Production host vs staging ref; localhost + Production ref; `VERIFY_BASE_URL` vs `NEXT_PUBLIC_SITE_URL` hosts |
| 5 | Redacted diagnostics | `buildRedactedMonitoringDiagnostics()` — hosts/refs only |
| 6 | Cleanup honesty | `runMonitoringProbeCleanup()` + `CLEANUP_OK` / `CLEANUP_FAIL` per step |
| 7 | T2/T5 evidence | Separate persist / row-count lines vs `setupRequired` |
| 8 | Preserve coverage | All static checks retained; live HTTP path unchanged when gate allows |
| 9 | Unit tests | `lib/verify-public-beta-monitoring-safety.test.mjs` |
| 10 | Docs | Runbook + master audit updated |

---

## 2. Files changed (10N.3)

| Path | Role |
|------|------|
| `lib/verify-public-beta-monitoring-safety.ts` | Gate, diagnostics, cleanup |
| `lib/verify-public-beta-monitoring-safety.test.mjs` | Unit tests |
| `scripts/verify-public-beta-monitoring.mjs` | Opt-in live; no direct DB insert fallback |
| `docs/audits/phase-10n1-platform-errors-production-verification-runbook.md` | Owner procedure |
| `docs/audits/phase-10n3-monitoring-harness-safety-hardening.md` | This audit |

---

## 3. Live gate rules (summary)

- **`VERIFY_MONITORING_LIVE` unset** → never mutate Supabase.
- **Production ref** → require `VERIFY_MONITORING_PRODUCTION_OK=1`, explicit `VERIFY_BASE_URL` on `www.digitalmusicdatabase.com` or `digitalmusicdatabase.com`.
- **Anon key ref ≠ URL ref** → block.
- **Removed:** service-role `platform_errors` insert when app unreachable (redaction bypass risk).

---

## 4. Verification (10N.3)

| Test | Result |
|------|--------|
| `node lib/verify-public-beta-monitoring-safety.test.mjs` | **PASS** |
| `node lib/platform-error-reporting.redaction.test.mjs` | **PASS** |
| `node scripts/verify-public-beta-monitoring.mjs` (no live flags) | **PASS** — static + SKIP live |
| `npx tsc --noEmit` | **PASS** |
| Full live harness on Production | **Not run** (phase boundary) |

---

## 5. Limitations

- Live gate does **not** HTTP-fetch `supabase-server-identity` (would be network I/O); owner must still curl identity per runbook before opt-in.
- Anon JWT ref parse failure skips URL/key cross-check (single ref from URL still enforced for Production pairing).
- Profile upsert errors remain non-fatal; probe users may lack profiles.
- `verify-public-beta-support.mjs` not wired to new safety module (unchanged scope).

---

## Safety attestation

Harness hardened and documented. **Production E2E still NOT_VERIFIED** until owner runs live opt-in per runbook.