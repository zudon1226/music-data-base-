# Phase 10S.36 — Acceptance closure matrix

**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Classes:** 1=Verified · 2=Incomplete impl · 3=Owner action · 4=Console/provider · 5=Authz blocked · 6=Missing evidence

| ID | Impl | Automated tests | Live evidence | Class | Next action | Who |
|----|------|-----------------|---------------|-------|-------------|-----|
| **P0-1** | Yes | 9C historical | PASS | **1** | — | — |
| **P0-2** | Yes | Hardware record | PASS | **1** | — | — |
| **P0-3** | Yes | N/A (device) | None | **6** | [iPhone card](./phase-10s36-release-progress.md#p0-3--p0-4-owner-cards) | Owner |
| **P0-4** | Yes | `verify-production-deploy-sha-ancestry.test.mjs` | None | **6** | Vercel Commit SHA → verifier exit **0** | Owner |
| **P0-5 repo** | Yes | play + trust scripts | Partial | **1** + **4** | [Play package](./phase-10s36-google-play-execution-package.md) | Owner Console |
| **B6** | Yes | video readonly test | PASS Prod | **1** | — | — |
| **B5** | Yes | assess + BLOCKED gate | None | **5** | [B5 runbook](./phase-10s36-video-b5-execution-runbook.md) F1–F2 | Owner (auth) |
| **M1** | Yes | `assessM1EntitledSalesDownloadProbe`, sales-download tests | None | **6** | Owner token + completed purchase; `verify:production-owner-readonly` | Owner |
| **M2** | Yes | `assessM2NonEntitledSalesDownloadProbe` | None | **6** | Same harness | Owner |
| **R1** | Yes | `assessR1RefundInventoryProbe`, refund unit tests | None | **6** | Refunded inventory + license correlation run | Owner |
| **Producer-beat** | Yes | `producer-beat-private-delivery.test.mjs` | 0 beats Prod | **6** | Publish beat or accept NOT_VERIFIED | Owner |
| **Songs private** | Yes | private-media suite | PASS | **1** | — | — |
| **Ringtone 9D Android** | Yes | 10S.24 | PASS | **1** | — | — |
| **Beta payment locks** | Yes | 8W.86 + scripts | PASS | **1** | — | — |
| **Capacitor Android** | Yes | 26/26 | Static | **1** | Device Capacitor smoke optional | Owner |
| **ESLint** | — | — | FAIL hygiene | **2** | Non-P0 | Agent optional |

### Verification tooling added (10S.36)

- `assessM1EntitledSalesDownloadProbe`, `assessR1RefundInventoryProbe` + unit tests.  
- `scripts/verify-release-acceptance-preflight.mjs` — lists missing env for P0-4 / M1–R1 / B5 (exit **0**, informational).

---

*End acceptance closure matrix (10S.36).*