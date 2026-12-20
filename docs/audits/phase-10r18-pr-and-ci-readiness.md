# Phase 10R.18 — Pull request and CI readiness

**Audited (UTC):** 2026-12-17  
**Head branch:** `fix/phase-10r-private-media-delivery` @ `10faf290887d334dd7df8e7a18973fd51d2188f1`  
**Base branch:** `main` @ `32c1a6ea34ad80754d411454f86e30e5748933af`  
**Merge-base (`origin/main` … `HEAD`):** `32c1a6e` (`origin/main` is **ancestor** of head — includes [10R.16](./phase-10r16-main-merge-and-wip-restoration.md) merge)

**Attestation:** No PR created, no push, no deploy, no WIP mutation. Recovery stash `stash@{0}` (**10R.16**) untouched.

---

## 1. Pull request status

| Item | Result |
|------|--------|
| Existing PR (`head` → `main`) | **None** (`gh pr list` empty) |
| **PR URL** | *Not applicable until created* |

**Authorization:** Owner must explicitly approve **`gh pr create`** before opening a PR.

---

## 2. Prepared PR metadata (use when authorized)

### Title

```text
fix(media): private media delivery, sales entitlements, and license PDF gating
```

### Description (draft)

```markdown
## Summary

- Enforce purchase-bound marketplace audio delivery (`GET /api/sales/download`), vault URL remapping, and client authenticated downloads (Phase 10R.3–10R.5).
- Private catalog/producer beat playback surfaces and shared storage download helpers (10R.2–10R.3, `bd95912` + integrated commit `af5309e`).
- Full-refund marketplace sync: purchase status, vault removal, license row delete by `transaction_id` (10R.6–10R.10).
- License PDF: server GET filters on `purchase_history`; client blocks paid synthetic PDFs; paid PDF re-checks API (10R.10).
- Merges current `main` (launch probes + beta Stripe customer checkout guard) via merge commit `10faf290` (10R.16).

## Merge / SHAs

| Role | SHA |
|------|-----|
| PR head | `10faf290887d334dd7df8e7a18973fd51d2188f1` |
| PR base (`main`) | `32c1a6ea34ad80754d411454f86e30e5748933af` |
| Integrated 10R commit | `af5309edc74b1ab672e0d54e7f3a9f3572fed9fe` |

## Test plan

- [ ] `npm run verify:private-media-delivery`
- [ ] `npm run verify:media-download`
- [ ] `node scripts/verify-marketplace-payment-webhook.mjs`
- [ ] `node scripts/verify-sales-license-auth.mjs`
- [ ] `npx tsc --noEmit`
- [ ] Post-merge Production: vault download, refunded buyer license list, beat playback (owner acceptance — not CI-only)

## Known limitations (documented)

- Offline PDFs already downloaded cannot be revoked remotely.
- Partial refunds do not revoke licenses.
- Ambiguous/non-UUID paid `transaction_id` on license rows fail closed on GET.
- `GET /api/audio` playback entitlement ≠ sales download entitlement.
- Production runtime sign-off outstanding until deploy + owner probes.
- Storage bucket **public** flags unchanged by this PR — **10S** after app deploy ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)).

## Audits

10R.11–10R.17 execution trail in repo `docs/audits/phase-10r*.md` (local/untracked copies may differ from PR diff doc set).
```

### Suggested create command (not run)

```bash
gh pr create --base main --head fix/phase-10r-private-media-delivery \
  --title "fix(media): private media delivery, sales entitlements, and license PDF gating" \
  --body-file docs/audits/phase-10r18-pr-body-snippet.md
```

*(Owner may paste body from §2 above.)*

---

## 3. Diff vs `origin/main` (PR would show)

**Commits on branch not in `main`:**

| SHA | Subject |
|-----|---------|
| `3b28842` | Transpile route handlers in producers privilege harness on Node 20. |
| `bd95912` | fix(media): prepare private bucket delivery |
| `af5309e` | fix(media): enforce private media and sales entitlements |
| `10faf29` | Merge origin/main into fix/phase-10r-private-media-delivery (10R.16) |

**Stats:** **38 files**, +2621 / −187 lines (`git diff --stat origin/main...HEAD`).

### Changed files (inventory)

| Area | Paths |
|------|--------|
| **API** | `app/api/audio/route.ts`, `app/api/licenses/route.ts`, `app/api/producers/route.ts`, `app/api/sales/route.ts`, `app/api/sales/download/route.ts` *(new)*, `app/api/upload-audio/route.ts`, `app/api/videos/route.ts` |
| **Client** | `app/page.tsx` |
| **Entitlement / delivery libs** | `lib/catalog-audio-delivery-url.ts`, `lib/catalog-audio-download-client.ts`, `lib/producer-beat-audio-metadata.ts`, `lib/song-audio-storage-download.ts`, `lib/sales-download-entitlement.ts`, `lib/sales-download-url.ts`, `lib/sales-vault-download-url.ts`, `lib/license-pdf-entitlement.ts`, `lib/sales-refund-entitlement-sync.ts`, `lib/sales-catalog.ts`, `lib/sales-payment-fulfillment.ts`, `lib/marketplace-stripe-webhook.ts`, `lib/song-private-bucket-policy.ts`, `lib/song-storage-path.ts`, `lib/canonical-video.ts`, `lib/desktop-media-queue.ts` |
| **Tests** | `lib/private-media-delivery.test.mjs`, `lib/producer-beat-private-delivery.test.mjs`, `lib/sales-download-entitlement.test.mjs`, `lib/sales-vault-download-url.test.mjs`, `lib/sales-refund-entitlement-sync.test.mjs`, `lib/license-pdf-entitlement*.test.mjs`, `lib/video-private-bucket-policy.test.mjs`, `lib/supabase-runtime-public-urls.test.mjs` |
| **Tooling** | `package.json` (**committed:** `verify:private-media-delivery` chain only), `scripts/verify-marketplace-payment-webhook.mjs`, `scripts/verify-sales-license-auth.mjs`, `scripts/producers-route-harness-loader.mjs` |
| **Docs in diff** | `docs/audits/phase-10r-private-media-delivery-remediation.md` |

**Includes intended `main` merge:** Yes — `10faf290` parent is `32c1a6e`; branch already contains launch + billing guard from `main`.

**Unrelated local WIP in PR:** **No** — only **committed** tree is on remote. Local unstaged files (`.gitignore`, founding, legal, signup, 10N `package.json` hunk, monitoring/support scripts) are **not** on `origin/fix/phase-10r-private-media-delivery`.

---

## 4. CI / checks

| Source | Status (audit time) |
|--------|---------------------|
| GitHub Actions workflows | **None** in repository (no `.github/workflows` present) |
| `gh run list --branch fix/phase-10r-private-media-delivery` | **Empty** |
| Commit status API (`10faf290`) | **Pending** — 3× **Vercel** contexts (`music-data-base`, `music-data-base-ludd`, `music-data-base-pwa-clean-git-baseline-recovered`) — “Vercel is deploying your app” |

**Required checks:** Depend on repo branch protection (not visible here). Treat **Vercel Preview builds** as primary automated gate until green.

**Failing checks:** None completed yet at audit time (all pending).

---

## 5. Review / blockers

| Item | State |
|------|--------|
| Open review comments | **N/A** (no PR) |
| Merge conflicts with `main` | **None expected** (branch already merged `origin/main`) |
| Outstanding Production verification | **Yes** — deploy acceptance not done |
| Bucket privacy (10S) | **Blocked** until app SHA on Production + owner bucket policy |
| Recovery stash | `stash@{0}` retained locally — **not** part of PR |

---

## 6. Production deployment acceptance checklist (do not deploy)

After PR merge and Production deploy of resulting `main` SHA:

1. **SHA** — Record Vercel Production deployment SHA; match merged commit.
2. **Launch probe** — `GET /api/launch/status` (or documented probe) returns expected readiness (post-#25 behavior).
3. **Beat playback** — Published beat uses `/api/audio` (no raw storage URL in catalog).
4. **Vault download** — Paid/completed purchase: `GET /api/sales/download` returns bytes; refunded purchase **denied**.
5. **Refund probe (TEST)** — Full refund webhook: `purchase_history.refunded`, vault row gone, `license_records` removed for matching `transaction_id` (if test data available).
6. **License list** — `GET /api/licenses` hides refunded/pending paid rows; free `free-*` rows visible.
7. **License PDF** — Vault/catalog cannot mint paid PDF without API entitlement; paid PDF path re-fetches licenses.
8. **Beta checkout** — Paid sales/sponsor checkout still blocked per env (no accidental live customer charges).
9. **Devices** — Desktop + iPhone Safari + Android Chrome smoke on **Production URL** (workflow rule).
10. **10S buckets** — Execute bucket privacy only after §1–9 pass ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)).

---

## 7. Recommended next action

1. **Authorize** `gh pr create` with §2 title/body → `main` ← `fix/phase-10r-private-media-delivery`.
2. Wait for **Vercel** statuses on `10faf290` (or PR) to complete; re-run local verifiers if Preview build fails.
3. Owner code review focusing on entitlement fail-closed paths and refund/license coupling.
4. Merge PR → Production deploy → §6 checklist → **10S**.

---

*End of 10R.18 audit.*