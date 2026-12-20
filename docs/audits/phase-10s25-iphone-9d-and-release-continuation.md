# Phase 10S.25 — iPhone 9D and release continuation (prep shell)

**Superseded by:** [phase-10s25-production-parity-and-release-continuation.md](./phase-10s25-production-parity-and-release-continuation.md) (executed 10S.25 audit).  
**As of:** 2026-12-17

---

## Context

| Item | State |
|------|--------|
| Android 9D (P0-2) | **PASS** [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md) |
| iPhone 9D (P0-3) | **NOT_VERIFIED** |
| Play Console / signing (P0-5) | **BLOCKED** |
| Production deploy SHA (P0-4) | **NOT_VERIFIED** |
| Android **public** release | **No** — [master audit](./android-public-release-readiness-master-audit.md) |

---

## Suggested workstreams

### A — iPhone 9D (P0)

Mirror Android evidence using [9D §4.2](./phase-9d-physical-device-ringtone-acceptance.md): Safari on Production, **Roll Call**, save to Files, play outside MDB, persistence attestation.

### B — Deploy parity (P0-4, read-only)

Capture `VERCEL_GIT_COMMIT_SHA` for live Production deployment; update master audit P0-4 without deploy.

### C — Play / Capacitor (P0-5)

Continue [10S.20](./phase-10s20-android-hardware-acceptance-and-release-preparation.md) §4 + [android-capacitor-wrapper.md](../android-capacitor-wrapper.md) — assets, signing, Data Safety (manual).

### D — Lint hygiene

Single-component remediation per [10S.22](./phase-10s22-android-9d-and-react-lint.md) (71 errors remain).

---

## Cursor prompt (10S.25 execution)

```text
Phase 10S.25 — Execute Path A (iPhone 9D owner run) OR Path B (deploy SHA read-only)

Path A: Owner completes 9D §4.2 on iPhone Safari; record in phase-9d + 10S.25 audit; update master P0-3.

Path B: Document VERCEL_GIT_COMMIT_SHA from Vercel UI for dpl_DDvysZUFY2MoeJMRYxVPp7MeMo7t; update P0-4.

Boundaries: no Production writes; preserve WIP; no merge/deploy.
```

---

*Prep shell for Phase 10S.25.*