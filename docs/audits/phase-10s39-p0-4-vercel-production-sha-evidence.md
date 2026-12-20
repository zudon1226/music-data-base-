# P0-4 — Vercel Production deploy SHA evidence

**Recorded:** 2026-12-17  
**Source:** Owner — full Git Commit SHA from **Vercel Production** deployment details (not inferred from `origin/main` timing).

**SHA:** `e541e7eb5f447c53bd8a9de50484bb807ae616c0`  
**Commit subject (local):** `Merge pull request #27 from zudon1226/fix/phase-10r-private-media-delivery`

---

## Command

```bash
VERIFY_PRODUCTION_DEPLOY_SHA=e541e7eb5f447c53bd8a9de50484bb807ae616c0 \
  node scripts/verify-production-deploy-sha-ancestry.mjs
```

| Result | Value |
|--------|-------|
| **Exit code** | **0** |
| `PRODUCTION_DEPLOY_PARITY` | **PASS** |

---

## Local Git

| Check | Result |
|-------|--------|
| SHA in object database | **Yes** (`git cat-file` OK) |
| Ancestor `af5309e` (private-media remediation) | **Contained** |
| Ancestor `0f788aa` (owner verifier) | **Contained** |
| Ancestor `e541e7e` (main merge PR #27) | **Contained** (same commit as full SHA) |
| `lib/song-private-bucket-policy.ts` at deploy | **Present** |
| `lib/verify-production-owner-readonly.mjs` at deploy | **Present** |

**Missing objects / fetch required:** **None** — full SHA resolved locally without network.

---

## P0-4 verdict

**PASS** — owner-supplied Production deploy SHA + ancestry verifier exit **0**.

*(Git parity only; does not replace separate HTTP/runtime acceptance probes.)*

---

*End P0-4 evidence record.*