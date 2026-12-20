# Phase 10R.15 — Pre-merge WIP protection audit

**Audited (UTC):** 2026-12-17  
**Feature branch:** `fix/phase-10r-private-media-delivery`  
**HEAD / upstream / `origin/fix/phase-10r-private-media-delivery`:** `af5309edc74b1ab672e0d54e7f3a9f3572fed9fe` (**aligned**)  
**Merge target:** `origin/main` @ `32c1a6ea34ad80754d411454f86e30e5748933af` (post–[10R.14](./phase-10r14-remote-branch-reconciliation.md) fetch)  
**Merge-base:** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a`

**Attestation:** Read-only — **no** merge, stash, or working-tree mutation (except this deliverable).

---

## 1. Branch and working tree

| Check | Value |
|-------|--------|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `af5309e…` |
| Upstream | `origin/fix/phase-10r-private-media-delivery` @ `af5309e` |
| Staged | **0** |
| Modified (tracked) | **15** |
| Untracked | **122** (`git ls-files --others --exclude-standard`) |

**Note on untracked count:** Prior reports used **120**; current **122** includes `docs/audits/phase-10r14-remote-branch-reconciliation.md`, `supabase/.temp/cli-latest`, and `supabase/.temp/linked-project.json` in addition to the earlier set. This audit file (**10R.15**) is created during this phase and will add one more until committed.

---

## 2. Modified inventory (15)

| Path | WIP theme |
|------|-----------|
| `.gitignore` | Local ignore rules |
| `app/api/launch/status/route.ts` | Launch / table probe (**overlaps main**) |
| `lib/billing/providers/stripe-provider.ts` | Billing (**overlaps main**) |
| `lib/billing/stripe-safety.ts` | Live Stripe guard (**overlaps main**) |
| `lib/billing/subscription-service.ts` | Billing (**overlaps main**) |
| `lib/founding-access.ts` | Founding |
| `lib/legal-acceptance-service.ts` | Legal |
| `lib/ringtone-purchase.ts` | Ringtone (**overlaps main**) |
| `lib/ringtone-stripe-checkout.ts` | Ringtone (**overlaps main**) |
| `lib/sales-stripe-checkout.ts` | Sales checkout + beta lock (**overlaps main**) |
| `lib/signup-account-activation.test.mjs` | Signup |
| `lib/sponsor-stripe-checkout.ts` | Sponsor checkout (**overlaps main**) |
| `package.json` | **10N** `verify:public-beta-support` prefix only (see §5) |
| `scripts/verify-public-beta-monitoring.mjs` | 10N monitoring |
| `scripts/verify-public-beta-support.mjs` | 10N support |

---

## 3. Untracked inventory (122)

Grouped for review (full paths on disk; `git ls-files --others --exclude-standard` is authoritative).

| Group | Count (approx.) | Examples |
|-------|-----------------|----------|
| Phase 10 audits / SQL / JSON | ~35 | `phase-10a` … `phase-10q`, production upload SQL |
| Phase 10R audits | 11 | `phase-10r2` … `phase-10r14`, `10r10` |
| Phase 8w / 9 audits | ~20 | `phase-8w67` … `phase-8w78`, privilege evidence |
| Production / staging ops docs | ~10 | `production-creator-upload-*`, `staging-production-parity-audit.md` |
| Research (`docs/research/`) | ~45 | `phase-8w*` research trail |
| 10N / platform libs (untracked) | 5 | `lib/platform-error-reporting.redaction.test.mjs`, `lib/verify-public-beta-monitoring-safety.*` |
| Launch / billing tests (untracked) | 3 | `lib/launch-table-readiness.*`, `lib/billing/stripe-checkout-safety.test.mjs` (**overlap main §4**) |
| Auth / staging scripts | 5 | `verify-staging-*`, `compare-staging-direct-auth.mjs` |
| Supabase | 3 | `migrations/202612152030_*.sql`, `.temp/*` |
| Other lib tests | 2 | `auth-password-recovery-flow.test.mjs`, `support-tickets-db-contract.test.mjs` |

---

## 4. Four commits on `origin/main` (since merge-base)

| SHA | Subject |
|-----|---------|
| `f2244cd` | fix(billing): block live Stripe customer checkout during beta |
| `b1fcb06` | fix(launch): fail closed when required tables are missing from PostgREST |
| `0a4df8b` | fix(launch): probe missing tables with row select instead of HEAD |
| `32c1a6e` | fix(launch): probe missing tables with limit(1) select (#25) |

**Paths touched by `fe26aa8..origin/main` only (13):**

`app/api/launch/status/route.ts`  
`docs/audits/phase-8w77-checkout-defense-in-depth-webhook-safety.md`  
`docs/audits/phase-8w78-checkout-hardening-release-candidate-review.md`  
`lib/billing/providers/stripe-provider.ts`  
`lib/billing/stripe-checkout-safety.test.mjs` *(new on main)*  
`lib/billing/stripe-safety.ts`  
`lib/billing/subscription-service.ts`  
`lib/launch-table-readiness.test.mjs` *(new on main)*  
`lib/launch-table-readiness.ts` *(new on main)*  
`lib/ringtone-purchase.ts`  
`lib/ringtone-stripe-checkout.ts`  
`lib/sales-stripe-checkout.ts`  
`lib/sponsor-stripe-checkout.ts`  

**Not touched on main in this range:** `package.json`, 10R committed delivery paths, `scripts/verify-public-beta-*` (modified WIP only locally).

---

## 5. `package.json` — 10N hunk

**Committed on feature (`af5309e`):** only `verify:private-media-delivery` expansion.

**Working tree diff vs index/HEAD (`6e97777`):** **single hunk** — `verify:public-beta-support` gains `lib/platform-error-reporting.redaction.test.mjs &&` prefix.

**Incoming `origin/main` (`fe26aa8..32c1a6e`):** **zero** `package.json` changes.

**Hunk overlap risk:** **None** with mainline merge content. **Risk** is only if a future manual resolution touches scripts; merge itself should **leave** dirty `package.json` as local modifications atop merged HEAD (Git does not apply main changes to that file).

**Preservation:** Do **not** `git checkout -- package.json` during merge recovery; use stash that includes `package.json` or resolve conflicts without discarding the 10N line.

---

## 6. Path collisions

### 6.1 Modified ∩ incoming main (8) — **high**

| Path |
|------|
| `app/api/launch/status/route.ts` |
| `lib/billing/providers/stripe-provider.ts` |
| `lib/billing/stripe-safety.ts` |
| `lib/billing/subscription-service.ts` |
| `lib/ringtone-purchase.ts` |
| `lib/ringtone-stripe-checkout.ts` |
| `lib/sales-stripe-checkout.ts` |
| `lib/sponsor-stripe-checkout.ts` |

Git often **blocks** merge: *“Your local changes to the following files would be overwritten by merge”* unless those paths are stashed or committed elsewhere first.

### 6.2 Untracked ∩ incoming main (5) — **high**

| Path |
|------|
| `docs/audits/phase-8w77-checkout-defense-in-depth-webhook-safety.md` |
| `docs/audits/phase-8w78-checkout-hardening-release-candidate-review.md` |
| `lib/billing/stripe-checkout-safety.test.mjs` |
| `lib/launch-table-readiness.test.mjs` |
| `lib/launch-table-readiness.ts` |

Git often **blocks** merge: *“The following untracked working tree files would be overwritten by merge”*.

### 6.3 Semantic / behavioral (no extra path collision)

| Area | Assessment |
|------|------------|
| 10R private delivery / sales / license (`af5309e`) | **No** edits in main’s 4 commits — committed merge is **additive** ([10R.14](./phase-10r14-remote-branch-reconciliation.md)). |
| `git merge-tree` (committed trees) | **No** `CONFLICT` lines in simulation. |
| Main live-checkout guard | Adds `stripeCustomerCheckoutLiveBlockedResult` usage on **sales/sponsor** checkout — aligns with beta policy; may **duplicate** experiments already present in **local unstaged** billing WIP → resolve at **stash pop**, not at commit-`af5309e` layer. |
| 10N monitoring/support scripts | Local-only modifications; **not** on incoming main diff — preserved if merge proceeds. |

---

## 7. Merge safety assessment

| Question | Answer |
|----------|--------|
| Safe to run `git merge origin/main` **right now** with dirty tree? | **Likely NO** — **8** modified + **5** untracked path collisions with incoming changes. |
| Will merge **overwrite** committed `af5309e` 10R work? | **No** (committed merge-tree clean). |
| Will merge **disturb** WIP without precaution? | **Yes** — refuse or conflict unless WIP is protected first. |
| Is **10N `package.json` hunk** threatened by main merge? | **Low** (main does not change `package.json`); threatened only by careless `checkout`/`reset` during recovery. |

**Unrelated WIP can be preserved** via stash (including `-u` for untracked collide set) or ancillary branch/commit — **nothing in this audit requires deleting 10N or billing/launch experiments.**

---

## 8. Recommended merge procedure (not executed)

**Preferred: targeted protection, then merge**

1. **Confirm** on `fix/phase-10r-private-media-delivery`, HEAD `af5309e`, no staged files.
2. **Stash all collision surface** (preserves 10N `package.json` and billing/launch WIP):
   ```bash
   git stash push -u -m "pre-main-merge 10R.15 WIP" -- \
     app/api/launch/status/route.ts \
     lib/billing/providers/stripe-provider.ts \
     lib/billing/stripe-safety.ts \
     lib/billing/subscription-service.ts \
     lib/ringtone-purchase.ts \
     lib/ringtone-stripe-checkout.ts \
     lib/sales-stripe-checkout.ts \
     lib/sponsor-stripe-checkout.ts \
     package.json \
     scripts/verify-public-beta-monitoring.mjs \
     scripts/verify-public-beta-support.mjs \
     .gitignore \
     lib/founding-access.ts \
     lib/legal-acceptance-service.ts \
     lib/signup-account-activation.test.mjs \
     docs/audits/phase-8w77-checkout-defense-in-depth-webhook-safety.md \
     docs/audits/phase-8w78-checkout-hardening-release-candidate-review.md \
     lib/billing/stripe-checkout-safety.test.mjs \
     lib/launch-table-readiness.test.mjs \
     lib/launch-table-readiness.ts
   ```
   *(Owner may widen `-u` stash to entire working tree if Git still complains about other untracked paths.)*
3. **`git merge origin/main`** — expect merge commit, no 10R path conflicts on committed trees.
4. **`git stash pop`** — resolve overlaps in the **8** billing/launch/sales/sponsor files; **re-apply** 10N `package.json` line if conflict markers appear.
5. Run `npm run verify:private-media-delivery`, marketplace webhook verifier, `npx tsc --noEmit`.
6. Push merge commit (**separate authorization**).

**Alternative:** Second clone/worktree with clean tree at `af5309e`, merge there, push — keeps this working tree **entirely** untouched (no stash on primary machine).

**Not recommended:** Rebase + force-push ([10R.14](./phase-10r14-remote-branch-reconciliation.md)).

---

## 9. Recovery if Git refuses merge

| Symptom | Action |
|---------|--------|
| Local changes would be overwritten | Stash or commit WIP (§8 step 2); **never** `git checkout --` on `package.json` if preserving 10N. |
| Untracked would be overwritten | Stash `-u` listed paths, or temporarily `mv` files aside, merge, then diff/restore. |
| `stash pop` conflicts | Resolve in billing/launch files; keep **both** main’s `stripeCustomerCheckoutLiveBlockedResult` and any intentional local beta experiments per owner review. |
| Abort | `git merge --abort` (if merge started); `git stash list` / `git stash pop` restores WIP. |

---

## 10. Summary

| Item | Result |
|------|--------|
| Upstream @ `af5309e` | **Confirmed** |
| Direct merge with current dirty tree | **Unsafe / likely blocked** |
| Committed 10R integration | **Safe** once WIP protected |
| 10N `verify:public-beta-support` hunk | **Preservable** via stash-first workflow |
| Next authorized step | Stash-protect (or clean worktree) → **`git merge origin/main`** → verify → push |

---

*End of 10R.15 audit.*