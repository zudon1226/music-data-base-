# Phase 10S.67A — Release split manifest

**Status:** prepared in 10S.67A, reviewed in 10S.68, and committed locally in 10S.69 using the §6 final lists. Nothing was pushed, applied or deployed. There was no database, Production or Play Console access.
**Base commit (both releases):** `0f788aa` ("Add GET-only Production owner verifier with admin-aware M2/L2 checks"). `origin/main` is `e541e7e`, the merge commit for PR #27. Its tree is identical to `0f788aa`, and `0f788aa` is its ancestor. Local refs were last fetched on 2026-12-17.
**Hashes:** each hash is the first 8 hex characters of the SHA-256 of the working-tree file, taken at the end of 10S.67A.
**Status codes:** `git status --porcelain` codes in the checkout the file comes from. `??` means untracked, ` M` modified and unstaged, `A ` staged as new, `AM` staged as new with further unstaged edits, `MM` modified both staged and unstaged, `M ` modified and staged.
**Context:** [master audit §17](./android-public-release-readiness-master-audit.md).

## 1. Product-fix release: fix worktree, branch `fix/phase-10s60-deferred-signed-video-playback`

25 files: 8 modified tracked files and 17 new files.

| Path | Status | Hash | Purpose |
|------|--------|------|---------|
| `app/api/notifications/route.ts` | ` M` | `07eeceea` | D10: store `""` when no event key is supplied |
| `app/api/videos/[id]/route.ts` | ` M` | `e7dab6a5` | Video row reads for update/delete with a retry when columns are missing (42703) |
| `app/page.tsx` | ` M` | `9d9233e2` | Signed video playback (10S.60–62), D3 log redaction, D8 view session, D9 partial-catalog pruning, local images |
| `components/public-beta/mdb-public-entry.css` | ` M` | `dcb068e0` | Entry background moved to a local image |
| `lib/desktop-media-queue.ts` | ` M` | `394af158` | D2 timestamps, D3 field-name logging, D7 deferred video queue items |
| `lib/media-queue-store.ts` | ` M` | `90762774` | D2 / D7 |
| `lib/orphan-media-refs.ts` | ` M` | `400177c0` | D9 partial catalog sets |
| `lib/use-desktop-media-queue.ts` | ` M` | `29f08e81` | D6, nullable catalog sets |
| `lib/media-log-diagnostics.ts` | `??` | `921eea93` | D3 |
| `lib/video-deferred-signed-playback.ts` | `??` | `8ce8e9d2` | Signed video playback |
| `lib/video-update-read.ts` | `??` | `9fd52db6` | Video read retry |
| `lib/video-view-session.ts` | `??` | `9d69d402` | D8 |
| `lib/catalog-pruning-stale-snapshot.test.mjs` | `??` | `271f6bac` | D9 test |
| `lib/media-log-diagnostics.test.mjs` | `??` | `82d0850e` | D3 test |
| `lib/media-queue-catalog-prune.test.mjs` | `??` | `e7b73e5a` | D9 test |
| `lib/media-queue-deferred-video.test.mjs` | `??` | `38ab256e` | D7 test |
| `lib/media-queue-timestamp.test.mjs` | `??` | `7ef6ddcd` | D2 test |
| `lib/notifications-route-event-key.test.mjs` | `??` | `203bb6e2` | D10 regression test |
| `lib/video-deferred-signed-playback.test.mjs` | `??` | `c16bd980` | Signed playback test |
| `lib/video-update-read.test.mjs` | `??` | `d7772f7f` | Video read retry test |
| `lib/video-view-session.test.mjs` | `??` | `c770b5f7` | D8 test |
| `public/images/mdb-default-artist-banner.jpg` | `??` | `c2e4516e` | 1600×1067 JPEG, identical to main's copy |
| `public/images/mdb-entry-background.jpg` | `??` | `b3fe3727` | 1600×1067 JPEG, identical to main's copy |
| `docs/audits/android-public-release-readiness-master-audit.md` | `??` | `97179ec5` | Master audit, 10S.68 edition |
| `docs/audits/phase-10s67a-release-split-manifest.md` | `??` | — | This document |

**Test evidence:** product tree = `0f788aa` export + the files above, with a real `node_modules`.
- `lib` suite 54/60. Every failure is either the same at HEAD, fixed by main WIP, or needs main's test helpers (master audit §17.3).
- Beta locks 3/5; the other two need main's helpers.
- Verifiers 12/24, the same set as HEAD.
- `tsc` 0 errors.
- ESLint: no new findings against HEAD (master audit §16.4).
- The D10 regression test passes here and fails at HEAD.

## 2. Main release and tooling: main checkout, branch `fix/phase-10r-private-media-delivery`

281 files, at their main working-tree versions. The exception is the two watcher files, which take the D4 patch first.

- **D4 patch:** 118 lines, 82 added lines and 0 removed, covering the two watcher files only. `git apply --check` is clean. Before the patch, the files hash to `5c0d242c` (`lib/android-webview-network-watch.mjs`) and `a12c8caf` (`lib/android-webview-network-watch.test.mjs`). After it, they hash to `a40378b1` and `4c4fd584`. Not applied.
- **Test helpers (included):** `scripts/register-cleanup-protection-test.mjs`, `scripts/register-ts-test-loader.mjs` and `scripts/ts-test-import-loader.mjs`. They depend only on Node built-ins, and they are required by `verify:public-beta-locks` and four committed tests.
- **Dependencies:** `package.json` changes are scripts only. `dependencies`, `devDependencies` and `package-lock.json` are unchanged.
- **Signing:** `android/app/mdb-release-signing.gradle` reads environment variables only. No keystore file is in the checkout.
- **Owner review requested:**
  - `docs/audits/phase-10p-pre-apply-policy-backup-production.json`;
  - `docs/audits/phase-8w69-production-privilege-evidence-results.json`;
  - `docs/audits/phase-10s21-eslint-*.txt`;
  - `docs/audits/phase-10s21-eslint-summary.json`.

  The secret scan found no secrets in them.
- **Migration dependency:** `lib/songs-bucket-storage-guard-migration.test.mjs`, `lib/support-tickets-db-contract.test.mjs` and `verify:private-media-delivery` need the two migration files listed in §3. Add them by approval, or drop those tests from this release.

**Test evidence:** main tree = `0f788aa` export + these 281 files, with the D4 patch.
- `lib` suite 61/68.
- Beta locks 5/5.
- Verifiers 12/24.
- `tsc` 0 errors.
- ESLint on 80 code files: no new errors, 2 new unused-variable warnings.
- Watcher test 21/21.

The 4 test failures seen only in this tree pass in the main checkout. Their causes are the 2 held-back migrations, the gitignored generated Capacitor config, and the missing git history in an export (master audit §17.3). Combined tree (both releases): `lib` 70/77, locks 5/5, verifiers 12/24, `tsc` 0 errors.

| Path | Status | Hash |
|------|--------|------|
| `android/app/build.gradle` | ` M` | `fa69d272` |
| `android/app/capacitor.build.gradle` | ` M` | `b20354e3` |
| `android/app/mdb-release-signing.gradle` | `??` | `b16b98c0` |
| `android/app/src/debug/res/values/strings.xml` | `??` | `e67f0189` |
| `android/app/src/main/AndroidManifest.xml` | ` M` | `40c42bc7` |
| `android/app/src/main/res/xml/backup_rules.xml` | `??` | `28eae028` |
| `android/app/src/main/res/xml/data_extraction_rules.xml` | `??` | `4235f6ca` |
| `android/capacitor.settings.gradle` | ` M` | `a71155c0` |
| `android/gradlew` | `M ` | `b187b4c5` |
| `app/api/albums/items/route.ts` | ` M` | `8520392a` |
| `app/api/ringtones/marketplace/route.ts` | ` M` | `1369550d` |
| `components/account/blocked-users-panel.tsx` | ` M` | `8e493d41` |
| `components/account/hidden-content-panel.tsx` | ` M` | `8db31868` |
| `components/biometric/biometric-session-settings-panel.tsx` | ` M` | `145e587f` |
| `components/biometric/biometric-unlock-gate.tsx` | ` M` | `d0b91863` |
| `components/dashboard/activity-feed-panel.tsx` | ` M` | `50f9abb5` |
| `components/dashboard/creator-insights-panel.tsx` | ` M` | `ab1ad4c4` |
| `components/dashboard/follow-button.tsx` | ` M` | `85c465af` |
| `components/founding-member-gate.tsx` | ` M` | `37504b48` |
| `components/podcasts/PodcastListeningControls.tsx` | ` M` | `2380cdf6` |
| `components/ringtone-marketplace/ringtone-marketplace-workspace.tsx` | ` M` | `9ea0ca08` |
| `docs/audits/phase-10a-production-code-staging-preview-alignment.md` | `??` | `0a3c4db3` |
| `docs/audits/phase-10b-deep-database-parity.md` | `??` | `488c1d67` |
| `docs/audits/phase-10c-production-database-remediation-plan.md` | `??` | `5f881922` |
| `docs/audits/phase-10d-launch-probe-deployment-review.md` | `??` | `12edb6bf` |
| `docs/audits/phase-10e-c-launch-probe-correction.md` | `??` | `bb1067d8` |
| `docs/audits/phase-10e-production-launch-probe-verification.md` | `??` | `23e41499` |
| `docs/audits/phase-10f-production-video-storage-readiness-preflight.md` | `??` | `b0fa19d6` |
| `docs/audits/phase-10g-production-video-security-migration-execution-plan.md` | `??` | `5cb2e007` |
| `docs/audits/phase-10h-production-execution-readiness.md` | `??` | `68d1755c` |
| `docs/audits/phase-10i-production-launch-integrity-gate.md` | `??` | `327f0613` |
| `docs/audits/phase-10j-platform-errors-migration-execution-plan.md` | `??` | `89b1bc42` |
| `docs/audits/phase-10k-post-pr25-production-verification.md` | `??` | `b47bb12e` |
| `docs/audits/phase-10l-pr25-production-launch-verification.md` | `??` | `7ff904da` |
| `docs/audits/phase-10m-platform-errors-final-production-preflight.md` | `??` | `5378ff1f` |
| `docs/audits/phase-10m-platform-errors-production-execution-result.md` | `??` | `9cd623b9` |
| `docs/audits/phase-10n1-platform-errors-production-verification-runbook.md` | `??` | `a041b6de` |
| `docs/audits/phase-10n2-production-verification-preflight-review.md` | `??` | `37dba331` |
| `docs/audits/phase-10n3-monitoring-harness-safety-hardening.md` | `??` | `fc1d0e39` |
| `docs/audits/phase-10n4-identity-and-monitoring-evidence-integrity.md` | `??` | `9f9131c4` |
| `docs/audits/phase-10n-platform-errors-api-access-verification.md` | `??` | `6d26760f` |
| `docs/audits/phase-10o-production-video-security-final-preflight.md` | `??` | `ce105985` |
| `docs/audits/phase-10p-pre-apply-policy-backup-production.json` | `??` | `7c6c7501` |
| `docs/audits/phase-10p-production-video-policy-migration-result.md` | `??` | `b42878f3` |
| `docs/audits/phase-10q-production-bucket-privacy-final-preflight.md` | `??` | `40d57f54` |
| `docs/audits/phase-10r10-license-pdf-entitlement-remediation.md` | `??` | `fe8ec3ce` |
| `docs/audits/phase-10r11-integrated-commit-readiness.md` | `??` | `939f475b` |
| `docs/audits/phase-10r12-post-commit-push-readiness.md` | `??` | `7373b11a` |
| `docs/audits/phase-10r14-remote-branch-reconciliation.md` | `??` | `fa31dfc6` |
| `docs/audits/phase-10r15-pre-merge-wip-protection.md` | `??` | `cc4e61a0` |
| `docs/audits/phase-10r16-main-merge-and-wip-restoration.md` | `??` | `f369c557` |
| `docs/audits/phase-10r18-pr-and-ci-readiness.md` | `??` | `f77cb043` |
| `docs/audits/phase-10r21-final-pr-review-readiness.md` | `??` | `ac7ff422` |
| `docs/audits/phase-10r22-pr-merge-verification.md` | `??` | `1e339d9c` |
| `docs/audits/phase-10r23-production-deployment-preflight.md` | `??` | `37699779` |
| `docs/audits/phase-10r24-production-deployment-verification.md` | `??` | `1a99c08b` |
| `docs/audits/phase-10r25-production-runtime-acceptance.md` | `??` | `1e14b4c5` |
| `docs/audits/phase-10r26-owner-authenticated-production-verification.md` | `??` | `71cf1395` |
| `docs/audits/phase-10r27-owner-authentication-and-runtime-verification.md` | `??` | `a6ecdb95` |
| `docs/audits/phase-10r2-producer-beat-and-legacy-song-audit.md` | `??` | `27bb80b8` |
| `docs/audits/phase-10r36-push-readiness-commit-ancestry.md` | `??` | `2e5d6bb4` |
| `docs/audits/phase-10r37-verifier-push-result.md` | `??` | `561d572a` |
| `docs/audits/phase-10r3-producer-beat-private-delivery-remediation.md` | `??` | `ac330304` |
| `docs/audits/phase-10r44-production-owner-acceptance-and-m2-investigation.md` | `??` | `24722e3d` |
| `docs/audits/phase-10r4-sales-download-entitlement.md` | `??` | `7bc1e454` |
| `docs/audits/phase-10r5-consolidated-private-media-release-review.md` | `??` | `3ca2df32` |
| `docs/audits/phase-10r6-marketplace-refund-entitlement-sync.md` | `??` | `4b4c8c0b` |
| `docs/audits/phase-10r7-verifier-and-commit-boundary-audit.md` | `??` | `a75eda89` |
| `docs/audits/phase-10r8-final-commit-preparation-audit.md` | `??` | `9f44fe1e` |
| `docs/audits/phase-10r9-license-pdf-entitlement-audit.md` | `??` | `6bf46cdc` |
| `docs/audits/phase-10s10-production-video-acceptance-preparation.md` | `??` | `2e26c6a6` |
| `docs/audits/phase-10s11-production-songs-private-storage-readiness.md` | `??` | `f030d300` |
| `docs/audits/phase-10s12-production-songs-storage-guard.md` | `??` | `a554cb81` |
| `docs/audits/phase-10s13-production-migration-history-reconciliation.md` | `??` | `8db9457c` |
| `docs/audits/phase-10s14-production-private-bucket-transition-preparation.md` | `??` | `85264e9b` |
| `docs/audits/phase-10s15-production-songs-private-bucket-transition.md` | `??` | `0d86d11e` |
| `docs/audits/phase-10s16-production-private-songs-acceptance.md` | `??` | `c1216489` |
| `docs/audits/phase-10s17-production-private-media-acceptance-consolidation.md` | `??` | `2381442f` |
| `docs/audits/phase-10s18-production-video-private-storage-transition-preparation.md` | `??` | `8d76de67` |
| `docs/audits/phase-10s19-production-video-acceptance-and-android-readiness.md` | `??` | `5e577864` |
| `docs/audits/phase-10s1-private-bucket-readiness.md` | `??` | `b1e99d8a` |
| `docs/audits/phase-10s20-android-hardware-acceptance-and-release-preparation.md` | `??` | `95ae5a3f` |
| `docs/audits/phase-10s21-eslint-full-output-after.txt` | `??` | `0c770a93` |
| `docs/audits/phase-10s21-eslint-full-output.txt` | `??` | `9c50b317` |
| `docs/audits/phase-10s21-eslint-release-hygiene.md` | `??` | `715e7084` |
| `docs/audits/phase-10s21-eslint-summary.json` | `??` | `85304f5e` |
| `docs/audits/phase-10s22-android-9d-and-react-lint.md` | `??` | `240888d2` |
| `docs/audits/phase-10s24-android-9d-hardware-acceptance-record.md` | `??` | `65c38274` |
| `docs/audits/phase-10s25-iphone-9d-and-release-continuation.md` | `??` | `7b82f1f8` |
| `docs/audits/phase-10s25-production-parity-and-release-continuation.md` | `??` | `d3422149` |
| `docs/audits/phase-10s26-deployment-sha-reconciliation.md` | `??` | `3308c670` |
| `docs/audits/phase-10s27-release-gate-closure.md` | `??` | `9c426c6f` |
| `docs/audits/phase-10s28-android-release-gate-progress.md` | `??` | `191b56b8` |
| `docs/audits/phase-10s29-play-console-owner-worksheet.md` | `??` | `1c2ec5a7` |
| `docs/audits/phase-10s29-release-gate-progress.md` | `??` | `aac3eb36` |
| `docs/audits/phase-10s2-staging-private-media-validation.md` | `??` | `6b9c445e` |
| `docs/audits/phase-10s30-owner-evidence-intake.md` | `??` | `43cb8294` |
| `docs/audits/phase-10s30-release-gate-progress.md` | `??` | `d5fdd64c` |
| `docs/audits/phase-10s31-lint-progress.md` | `??` | `7a444dee` |
| `docs/audits/phase-10s31-release-gate-progress.md` | `??` | `e213fada` |
| `docs/audits/phase-10s32-lint-progress.md` | `??` | `8a7f8ace` |
| `docs/audits/phase-10s32-release-gate-progress.md` | `??` | `f417c4f5` |
| `docs/audits/phase-10s33-lint-progress.md` | `??` | `c528f767` |
| `docs/audits/phase-10s33-release-gate-progress.md` | `??` | `29fb2ad9` |
| `docs/audits/phase-10s34-lint-progress.md` | `??` | `149d3518` |
| `docs/audits/phase-10s34-release-gate-progress.md` | `??` | `41829b2e` |
| `docs/audits/phase-10s35-blocker-resolution-matrix.md` | `??` | `a21e0d07` |
| `docs/audits/phase-10s35-production-readiness-closure.md` | `??` | `019a9797` |
| `docs/audits/phase-10s35-release-gate-progress.md` | `??` | `8c86765f` |
| `docs/audits/phase-10s36-acceptance-closure-matrix.md` | `??` | `0ef98999` |
| `docs/audits/phase-10s36-google-play-execution-package.md` | `??` | `49ab2099` |
| `docs/audits/phase-10s36-release-progress.md` | `??` | `bc5c457f` |
| `docs/audits/phase-10s36-video-b5-execution-runbook.md` | `??` | `0f011f17` |
| `docs/audits/phase-10s37-android-release-pipeline.md` | `??` | `8269203b` |
| `docs/audits/phase-10s38-android-build-validation.md` | `??` | `d6e8317e` |
| `docs/audits/phase-10s39-p0-4-vercel-production-sha-evidence.md` | `??` | `bd8186ce` |
| `docs/audits/phase-10s39-release-evidence-execution.md` | `??` | `5a9960a8` |
| `docs/audits/phase-10s3-staging-m1-entitlement-test.md` | `??` | `905ea3a3` |
| `docs/audits/phase-10s40-iphone-9d-evidence-reconciliation.md` | `??` | `3ab3cac0` |
| `docs/audits/phase-10s41-iphone-9d-hardware-acceptance-record.md` | `??` | `1bb8addf` |
| `docs/audits/phase-10s42-linux-android-build-host-qualification.md` | `??` | `010e9f1b` |
| `docs/audits/phase-10s43-linux-android-build-host-preparation.md` | `??` | `f724742e` |
| `docs/audits/phase-10s44-android-host-qualification-audit.md` | `??` | `6884b7d1` |
| `docs/audits/phase-10s45-unsigned-android-validation-aab.md` | `??` | `de15f83f` |
| `docs/audits/phase-10s46-capacitor-java21-validation.md` | `??` | `f19a3149` |
| `docs/audits/phase-10s47-reproducible-android-build.md` | `??` | `78abdd5d` |
| `docs/audits/phase-10s48-payment-freeze-test-repair.md` | `??` | `80de611c` |
| `docs/audits/phase-10s49-public-beta-lock-regression-coverage.md` | `??` | `c407ab96` |
| `docs/audits/phase-10s4-private-media-readiness-gaps.md` | `??` | `0190839d` |
| `docs/audits/phase-10s50-android-studio-device-readiness.md` | `??` | `6a672203` |
| `docs/audits/phase-10s51-android-staging-runtime-safety.md` | `??` | `27fce05d` |
| `docs/audits/phase-10s52-android-staging-isolation-hardening.md` | `??` | `6ce2f4ba` |
| `docs/audits/phase-10s53-biometric-mismatch-ux.md` | `??` | `4c407304` |
| `docs/audits/phase-10s54-android-backup-session-protection.md` | `??` | `6de0d2a8` |
| `docs/audits/phase-10s55-validation-bundle-refresh.md` | `??` | `5fc34038` |
| `docs/audits/phase-10s56-android-staging-device-test-readiness.md` | `A ` | `ad46915a` |
| `docs/audits/phase-10s57-android-device-test-local-prerequisites.md` | `A ` | `bd0bcb3b` |
| `docs/audits/phase-10s58-staging-device-test-accounts.md` | `A ` | `0fc8ce38` |
| `docs/audits/phase-10s59-android-sdk-detection-and-device-launch.md` | `AM` | `cc403690` |
| `docs/audits/phase-10s5-songs-bucket-policy-remediation-preflight.md` | `??` | `3e152f66` |
| `docs/audits/phase-10s6-staging-songs-storage-guard-apply.md` | `??` | `605837d8` |
| `docs/audits/phase-10s9-cdn-cache-and-production-private-media-readiness.md` | `??` | `59bb9ec2` |
| `docs/audits/phase-8w34-staging-profile-privilege-catalog.sql` | `??` | `523f951d` |
| `docs/audits/phase-8w67-production-privilege-evidence-intake.md` | `??` | `b15facfc` |
| `docs/audits/phase-8w69-production-privilege-evidence-collection.md` | `??` | `bf0573c0` |
| `docs/audits/phase-8w69-production-privilege-evidence-results.json` | `??` | `fe49fe0e` |
| `docs/audits/phase-8w70-production-privilege-parity-scoring.md` | `??` | `a4576afd` |
| `docs/audits/phase-8w71-final-production-release-gate-review.md` | `??` | `fa38ffb9` |
| `docs/audits/phase-8w72-production-release-push-and-deploy.md` | `??` | `415ef0c3` |
| `docs/audits/phase-8w73-production-post-deploy-verification.md` | `??` | `a9548460` |
| `docs/audits/phase-8w74-production-beta-lock-verification.md` | `??` | `0e8000ac` |
| `docs/audits/phase-8w75-owner-production-lock-confirmation.md` | `??` | `ef91d85d` |
| `docs/audits/phase-8w76-live-stripe-beta-isolation-audit.md` | `??` | `74e2118f` |
| `docs/audits/phase-9d-physical-device-ringtone-acceptance.md` | `??` | `8eedfb68` |
| `docs/audits/phase-9g-production-connect-status-read-only.md` | `??` | `1dab4e14` |
| `docs/audits/phase-9h-production-password-reset-activation-readiness.md` | `??` | `d12b2aa1` |
| `docs/audits/production-creator-upload-failure-analysis.md` | `??` | `b9b15438` |
| `docs/audits/production-creator-upload-minimal-repair.sql` | `??` | `7b161f5a` |
| `docs/audits/production-creator-upload-next-checks.sql` | `??` | `303078fd` |
| `docs/audits/production-profile-privilege-evidence-queries.sql` | `??` | `f14b5900` |
| `docs/audits/production-staging-upload-audit-queries.md` | `??` | `60a5e0d2` |
| `docs/audits/production-staging-upload-object-audit.sql` | `??` | `35abc526` |
| `docs/audits/production-upload-migration-gap-report.md` | `??` | `8ff2767d` |
| `docs/audits/production-upload-readiness-final.md` | `??` | `edc79570` |
| `docs/audits/production-video-upload-schema-investigation.md` | `??` | `a0acc21e` |
| `docs/audits/public-beta-readiness-master-audit.md` | `??` | `c2fdc19a` |
| `docs/audits/staging-production-parity-audit.md` | `??` | `e2de8000` |
| `docs/audits/upload-critical-migration-verification.md` | `??` | `a7e65adf` |
| `docs/research/mdb-biometric-auth-and-offline-playback-audit.md` | `??` | `8e79863c` |
| `docs/research/phase-8s-commit-execution-result.md` | `??` | `2838cbb0` |
| `docs/research/phase-8t-post-commit-integrity-and-push-readiness.md` | `??` | `42ab8bc6` |
| `docs/research/phase-8u-authorized-push-verification.md` | `??` | `0b19558b` |
| `docs/research/phase-8v-preview-release-preparation.md` | `??` | `4ed55b31` |
| `docs/research/phase-8w10-production-domain-verification.md` | `??` | `76234324` |
| `docs/research/phase-8w11-capacitor-native-sync-preflight.md` | `??` | `7c07796a` |
| `docs/research/phase-8w12-macos-ios-readiness.md` | `??` | `6f05e9f2` |
| `docs/research/phase-8w14-linux-development-continuation.md` | `??` | `6cb95ca5` |
| `docs/research/phase-8w15-supabase-runtime-url-alignment.md` | `??` | `ccb5396d` |
| `docs/research/phase-8w16-supabase-server-client-alignment.md` | `??` | `5b50eb4d` |
| `docs/research/phase-8w17-supabase-release-boundary-audit.md` | `??` | `9b55c87d` |
| `docs/research/phase-8w18-commit-a-final-preflight.md` | `??` | `a60fd6e4` |
| `docs/research/phase-8w19-commit-a-execution.md` | `??` | `6a52bb23` |
| `docs/research/phase-8w1-hotfix-validation.md` | `??` | `31299c3d` |
| `docs/research/phase-8w20-commit-a-push-deployment-verification.md` | `??` | `29b5494a` |
| `docs/research/phase-8w21-production-deployment-verification.md` | `??` | `7d97b2f1` |
| `docs/research/phase-8w22-post-release-isolation-audit.md` | `??` | `fdbd6328` |
| `docs/research/phase-8w23-production-env-support-verifier.md` | `??` | `8224f247` |
| `docs/research/phase-8w24-support-verifier-staging-repair.md` | `??` | `6d108c55` |
| `docs/research/phase-8w25-support-tickets-rls-diagnosis.md` | `??` | `5b563b26` |
| `docs/research/phase-8w26-support-tickets-migration-review.md` | `??` | `61d6df05` |
| `docs/research/phase-8w27-staging-support-tickets-migration.md` | `??` | `d1ce75f5` |
| `docs/research/phase-8w28-staging-migration-history-audit.md` | `??` | `f5ff105f` |
| `docs/research/phase-8w29-staging-migration-repair-preflight.md` | `??` | `4f4b21d6` |
| `docs/research/phase-8w2-complete-build-dependency-reconciliation.md` | `??` | `d5fc5a10` |
| `docs/research/phase-8w30-staging-migration-history-repair.md` | `??` | `281c88cf` |
| `docs/research/phase-8w31-staging-migration-history-repair-retry.md` | `??` | `e8c54fbb` |
| `docs/research/phase-8w32-full-staging-migration-alignment-audit.md` | `??` | `d06de7e7` |
| `docs/research/phase-8w33-profile-privilege-migration-safety-review.md` | `??` | `caf1477f` |
| `docs/research/phase-8w34-profile-privilege-history-reconciliation-preflight.md` | `??` | `69cbd634` |
| `docs/research/phase-8w35-profile-privilege-migration-history-repair.md` | `??` | `f76b5365` |
| `docs/research/phase-8w3-isolated-build-repair-validation.md` | `??` | `240a1d96` |
| `docs/research/phase-8w41-supabase-server-api-identity.md` | `??` | `f52a8ef0` |
| `docs/research/phase-8w4-combined-precommit-readiness.md` | `??` | `60bf0205` |
| `docs/research/phase-8w5-final-commit-boundary-audit.md` | `??` | `c1592a46` |
| `docs/research/phase-8w6-authorized-commits-report.md` | `??` | `b2635792` |
| `docs/research/phase-8w7-capacitor-native-sync-readiness.md` | `??` | `47271b8e` |
| `docs/research/phase-8w8-authorized-push-report.md` | `??` | `292afa76` |
| `docs/research/phase-8w9-vercel-deployment-audit.md` | `??` | `e7468160` |
| `docs/research/phase-a1-2-and-phase-8w3-coordinated-validation.md` | `??` | `348c310a` |
| `docs/research/phase-a1-biometric-session-unlock-implementation.md` | `??` | `18694404` |
| `docs/research/phase-a2-offline-music-foundation.md` | `??` | `bcc2a299` |
| `eslint.config.mjs` | ` M` | `97d71c4b` |
| `.gitignore` | ` M` | `8adde6ae` |
| `lib/android-backup-policy.mjs` | `??` | `9e35611e` |
| `lib/android-backup-policy.test.mjs` | `??` | `806e7cf9` |
| `lib/android-bundle-build-runner.test.mjs` | `??` | `031af167` |
| `lib/android-release-pipeline.mjs` | `??` | `bcdde58a` |
| `lib/android-release-pipeline.test.mjs` | `??` | `840b5f43` |
| `lib/android-staging-isolation.mjs` | `A ` | `e03bc6af` |
| `lib/android-staging-isolation.test.mjs` | `A ` | `13606fc7` |
| `lib/android-webview-network-watch.mjs` | `AM` | `5c0d242c` → `a40378b1` |
| `lib/android-webview-network-watch.test.mjs` | `AM` | `a12c8caf` → `4c4fd584` |
| `lib/auth-password-recovery-flow.test.mjs` | `??` | `17801d44` |
| `lib/billing/payment-provider.ts` | ` M` | `92fb0982` |
| `lib/biometric-session/gate-view.ts` | `??` | `330d4cb8` |
| `lib/biometric-session-mismatch-ux.test.mjs` | `??` | `acc8c0a4` |
| `lib/biometric-session-project-isolation.test.mjs` | `??` | `40103f3c` |
| `lib/biometric-session/service.ts` | ` M` | `da15655a` |
| `lib/biometric-session/types.ts` | ` M` | `8c42f014` |
| `lib/dashboard/parse-follow-api-state.test.mjs` | `??` | `f717a82d` |
| `lib/dashboard/parse-follow-api-state.ts` | `??` | `04c642e1` |
| `lib/founding-access.ts` | ` M` | `81bf5f67` |
| `lib/legal-acceptance-service.ts` | ` M` | `9740d9ef` |
| `lib/platform-error-reporting.redaction.test.mjs` | `??` | `6ec3a3fc` |
| `lib/private-media-delivery.test.mjs` | ` M` | `b6da9c6c` |
| `lib/public-beta-payment-freeze.test.mjs` | ` M` | `c5b9c6fe` |
| `lib/sales-download-entitlement.test.mjs` | ` M` | `fa00422b` |
| `lib/signup-account-activation.test.mjs` | ` M` | `d9703147` |
| `lib/songs-bucket-storage-guard-migration.test.mjs` | `??` | `5162ceb9` |
| `lib/staging-device-test-accounts.mjs` | `A ` | `bce0282d` |
| `lib/staging-device-test-accounts.test.mjs` | `A ` | `28ce3e5f` |
| `lib/supabase-auth-storage.ts` | ` M` | `d10bdeda` |
| `lib/support-tickets-db-contract.test.mjs` | `??` | `2e7e93fc` |
| `lib/verify-production-deploy-sha-ancestry.mjs` | `??` | `08d10bc0` |
| `lib/verify-production-deploy-sha-ancestry.test.mjs` | `??` | `3bee1814` |
| `lib/verify-production-owner-readonly.mjs` | ` M` | `f7b796d7` |
| `lib/verify-production-owner-readonly.test.mjs` | ` M` | `4c6f7f57` |
| `lib/verify-production-songs-bucket-transition.mjs` | `??` | `9959431e` |
| `lib/verify-production-songs-bucket-transition.test.mjs` | `??` | `043bdd29` |
| `lib/verify-production-video-readonly.mjs` | `??` | `1a512fe1` |
| `lib/verify-production-video-readonly.test.mjs` | `??` | `f7654a58` |
| `lib/verify-public-beta-monitoring-safety.test.mjs` | `??` | `5cbc0628` |
| `lib/verify-public-beta-monitoring-safety.ts` | `??` | `4b7e409f` |
| `package.json` | `MM` | `d7cf771f` |
| `scripts/build-android-release-bundle.mjs` | `??` | `26630680` |
| `scripts/compare-staging-direct-auth.mjs` | `??` | `eb105c59` |
| `scripts/provision-staging-device-test-accounts.mjs` | `A ` | `bb41f50a` |
| `scripts/register-cleanup-protection-test.mjs` | `??` | `4cc4c2e9` |
| `scripts/register-ts-test-loader.mjs` | `??` | `3994be0e` |
| `scripts/run-production-owner-acceptance-browser-handoff.mjs` | `??` | `2ca1af2c` |
| `scripts/run-staging-dev.mjs` | ` M` | `8df4b291` |
| `scripts/run-verify-production-songs-bucket-transition.mjs` | `??` | `f2fed289` |
| `scripts/ts-test-import-loader.mjs` | `??` | `ce3ce6c7` |
| `scripts/verify-android-backup-policy.mjs` | `??` | `4d995efa` |
| `scripts/verify-android-build-host-qualification.mjs` | `??` | `de2092c2` |
| `scripts/verify-android-release-pipeline.mjs` | `??` | `dba33e48` |
| `scripts/verify-android-staging-preflight.mjs` | `??` | `5e5cc494` |
| `scripts/verify-auth-login-submit.mjs` | `??` | `2e3744f4` |
| `scripts/verify-capacitor-android-foundation.mjs` | ` M` | `07f6bc83` |
| `scripts/verify-play-console-repo-readiness.mjs` | `??` | `77902908` |
| `scripts/verify-production-deploy-sha-ancestry.mjs` | `??` | `15af291d` |
| `scripts/verify-production-songs-bucket-transition.mjs` | `??` | `c9821c5c` |
| `scripts/verify-production-video-readonly.mjs` | `??` | `1bc98ab4` |
| `scripts/verify-public-beta-monitoring.mjs` | ` M` | `ffb885e0` |
| `scripts/verify-public-beta-support.mjs` | ` M` | `de42c26c` |
| `scripts/verify-release-acceptance-preflight.mjs` | `??` | `dc3dd071` |
| `scripts/verify-staging-browser-login.mjs` | `??` | `8bf25a54` |
| `scripts/verify-staging-firefox-login.mjs` | `??` | `a4453c0d` |
| `scripts/verify-staging-runtime-selection.mjs` | `??` | `4215ce14` |
| `scripts/verify-staging-songs-rls-storage.mjs` | `??` | `658250b3` |
| `scripts/watch-android-webview-network.mjs` | `A ` | `a9f4bed0` |

## 3. Intentionally excluded (23 entries)

| Path | Status | Hash | Location and reason |
|------|--------|------|---------------------|
| `scripts/run-staging-dev.mjs` | ` M` | `8df4b291` | worktree: tooling copy, owned by main release |
| `docs/audits/proposals/phase-10s63-atomic-video-view-increment.md` | `??` | `3f8a1232` | worktree: D1 proposal, not applied (separate decision) |
| `docs/audits/proposals/phase-10s63-atomic-video-view-increment.rollback.sql` | `??` | `c7e46669` | worktree: D1 proposal, not applied (separate decision) |
| `docs/audits/proposals/phase-10s63-atomic-video-view-increment.sql` | `??` | `bbfc7e1e` | worktree: D1 proposal, not applied (separate decision) |
| `docs/audits/proposals/phase-10s63-atomic-video-view-increment.staging-test.sql` | `??` | `8a01ceed` | worktree: D1 proposal, not applied (separate decision) |
| `docs/audits/proposals/phase-10s63-watcher-webview-poster-scheme.patch` | `??` | `67114421` | worktree: superseded by main D4 patch |
| `lib/android-staging-isolation.mjs` | `??` | `e03bc6af` | worktree: tooling copy, owned by main release |
| `lib/android-staging-isolation.test.mjs` | `??` | `13606fc7` | worktree: tooling copy, owned by main release |
| `lib/android-webview-network-watch.mjs` | `??` | `a40378b1` | worktree: tooling copy, owned by main release |
| `lib/android-webview-network-watch.test.mjs` | `??` | `4c4fd584` | worktree: tooling copy, owned by main release |
| `lib/video-view-increment-proposal.test.mjs` | `??` | `28ace35f` | worktree: D1 proposal, not applied (separate decision) |
| `node_modules` | `??` | `symlink` | worktree: symlink to main node_modules |
| `scripts/watch-android-webview-network.mjs` | `??` | `a9f4bed0` | worktree: tooling copy, owned by main release |
| `app/page.tsx` | ` M` | `d4d5014e` | main: owned by worktree product release (identical or contained) |
| `components/public-beta/mdb-public-entry.css` | ` M` | `dcb068e0` | main: owned by worktree product release (identical or contained) |
| `next-env.d.ts` | ` M` | `7ad303e4` | main: never commit (generated / local CLI state) |
| `docs/audits/android-public-release-readiness-master-audit.md` | `??` | `03ba946e` | main: owned by worktree product release (identical or contained) |
| `public/images/mdb-default-artist-banner.jpg` | `??` | `c2e4516e` | main: owned by worktree product release (identical or contained) |
| `public/images/mdb-entry-background.jpg` | `??` | `b3fe3727` | main: owned by worktree product release (identical or contained) |
| `supabase/.temp/cli-latest` | `??` | `803da532` | main: never commit (generated / local CLI state) |
| `supabase/.temp/linked-project.json` | `??` | `a4cabc44` | main: never commit (generated / local CLI state) |
| `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql` | `??` | `be90fc59` | main: migration file, commit-only, needs explicit approval |
| `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` | `??` | `240fd815` | main: migration file, commit-only, needs explicit approval |

**`node_modules`:** stays untracked in both checkouts. CI installs it with `npm ci`.
**Main's copies of shared files:** main's `app/page.tsx`, the entry CSS, the two images and the 10S.43 master audit are excluded only from the main release. They are released in the product release.
**Not committed by anyone:** `next-env.d.ts` and `supabase/.temp/*`.
**Approval required:** the 2 migration files (commit as a repository record only; no apply) and the D1 proposal documents.

## 4. Proposed CI install, verified against the existing test commands

1. Use Node 22.x. Next 16.2.6 requires `>=20.9.0`.
2. Check out with full history (`fetch-depth: 0`), including `origin/main`.
3. Run `npm ci --no-audit --no-fund`, with network access to the npm registry and to GitHub releases for the `ffmpeg-static` binary.
4. Use a real `node_modules`, not a symlink.
5. Generate `android/app/src/main/assets/capacitor.config.json` (Capacitor sync), or guard that test block, before running `lib/android-bundle-build-runner.test.mjs`.
6. Run the `lib` suite, `npm run verify:public-beta-locks`, `tsc --noEmit` and the `verify:*` scripts.

Tests that need the staging environment file (`supabase-auth-client-surface`, `staging-video-security-gate`), and the failures already present at HEAD, need an owner decision before CI can be made a required check.

## 5. Phase 10S.68 recommended changes to the manifests

These are recommendations only and are not applied. Each needs the approval listed in [master audit §18.7](./android-public-release-readiness-master-audit.md). The hashes above were re-verified in 10S.68. Nothing has drifted apart from the master audit, which changes with every edition.

| Change | Product | Main | Excluded |
|--------|---------|------|----------|
| 10S.67A baseline | 25 | 281 | 23 |
| Include the two migrations in the main release (`be90fc59`, `240fd815`) | — | +2 | −2 |
| Exclude `phase-10s21-eslint-full-output.txt` (`9c50b317`) and `phase-10s21-eslint-full-output-after.txt` (`0c770a93`): machine-specific paths, stale, regenerable | — | −2 | +2 |
| `phase-8w69-production-privilege-evidence-results.json`: include only after redacting `host_hint`, otherwise exclude | — | 0 or −1 | 0 or +1 |
| Add `supabase/.temp/`, `node_modules` and `ci-test-results.json` to `.gitignore` (already a main-release file) | — | 0 (new hash) | — |
| `components/founding-member-gate.tsx` image dependency: option A moves the one-line change into the product release | +1 | −1 | +1 (main's copy) |
| …or option B adds `public/images/mdb-entry-background.jpg` to the main release as well | — | +1 | −1 |
| CI proposal set `docs/audits/proposals/phase-10s68-ci/*` (5 files): kept separate; lands as a third change after both releases merge | — | — | +5 |
| **Result with option A and redaction** | **26** | **280** | **29** |

**Exact path changes:**
- **Main release, add:**
  - `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql`
  - `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql`
- **Main release, remove:**
  - `docs/audits/phase-10s21-eslint-full-output.txt`
  - `docs/audits/phase-10s21-eslint-full-output-after.txt`
  - with option A, also `components/founding-member-gate.tsx`
- **Product release, add (option A):** `components/founding-member-gate.tsx`, with the same one-line change to `url("/images/mdb-entry-background.jpg")` made in the worktree.
- **Excluded, add:**
  - `docs/audits/proposals/phase-10s68-ci/ci.yml` (`76927b52`)
  - `docs/audits/proposals/phase-10s68-ci/ci-test-matrix.mjs` (`721ff9ab`)
  - `docs/audits/proposals/phase-10s68-ci/ci-network-guard.mjs` (`4f41724f`)
  - `docs/audits/proposals/phase-10s68-ci/test-baseline.json` (`52e8a62c`)
  - `docs/audits/proposals/phase-10s68-ci/gitignore-additions.txt` (`37852364`)
- **Still excluded:**
  - the D1 proposal: 5 files, with no code or test dependency;
  - the superseded D4 patch;
  - the worktree tooling copies;
  - `node_modules`;
  - `next-env.d.ts`;
  - `supabase/.temp/*`;
  - main's copies of the files the product release owns.

**Combined candidate evidence (10S.68):** both releases plus the two migrations, after an offline Capacitor sync, with full git history.
- `tsc`: 0 errors.
- CI matrix: 91/106 passed; all 15 failures are listed in the baseline with reasons; ESLint at 62 errors, equal to the baseline; exit 0.
- `verify:android-release-pipeline`: `FAILS=0`.

## 6. Phase 10S.69 final committed manifests

The owner approved §5 with option A and the `host_hint` redaction, plus the banner replacement, the policy-backup rename and the documentation path redaction ([master audit §19](./android-public-release-readiness-master-audit.md)). Both releases were staged by exact path from these lists and committed locally on their branches, from base `0f788aa`. Main and product are a **coordinated pair**: the main release merges first and the product release immediately after, with CI on the combined tree.

| Release | Files | Built from |
|---------|-------|------------|
| Product (worktree) | **26** | §1's 25 entries + `components/founding-member-gate.tsx` |
| Main | **280** | §2's 281 entries − 2 ESLint text files − `components/founding-member-gate.tsx` − `phase-10p-…production.json` + `phase-10p-…production.txt` + 2 migrations |
| Excluded | **29** | §3's 23 − 2 migrations + 2 ESLint text files + main's `founding-member-gate.tsx` + 5 CI proposal files |

**Entries whose hash changed after 10S.68** (every other entry matches its §1–§3 hash):

| Path | Release | Status | Hash | Change |
|------|---------|--------|------|--------|
| `public/images/mdb-default-artist-banner.jpg` | product | `??` | `18a5dfe6` | MDB-owned generated image, same path and size (was `c2e4516e`) |
| `components/founding-member-gate.tsx` | product | ` M` | `37504b48` | option A one-line image path; identical to main's copy |
| `docs/audits/android-public-release-readiness-master-audit.md` | product | `??` | changes each edition | §19 and scratch-path redaction |
| `docs/audits/phase-10s67a-release-split-manifest.md` | product | `??` | changes each edition | this section |
| `.gitignore` | main | ` M` | `9d76e1de` | `supabase/.temp/`, `node_modules`, `ci-test-results.json` |
| `lib/android-webview-network-watch.mjs` | main | `AM` | `a40378b1` | D4 patch |
| `lib/android-webview-network-watch.test.mjs` | main | `AM` | `4c4fd584` | D4 patch |
| `docs/audits/phase-10p-pre-apply-policy-backup-production.txt` | main | `??` | `7c6c7501` | renamed from `.json`, content unchanged; not valid JSON |
| `docs/audits/phase-8w69-production-privilege-evidence-results.json` | main | `??` | `4e6243c8` | `host_hint` removed (was `fe49fe0e`) |
| 41 main-release docs, including the 10P and 10S.11 policy-backup links | main | various | new | path text redaction (88 replacements in 39 docs) and link updates (10P ×4, 10S.11 ×1) |
| `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql` | main | `??` | `be90fc59` | included as a repository record; not applied |
| `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` | main | `??` | `240fd815` | included as a repository record; not applied |

The `.json` name in §2 and §5 is the 10S.67A/10S.68 record and is kept as history. `phase-10s21-eslint-summary.json` (`85304f5e`) is included unchanged.

**Never committed:**
- `next-env.d.ts` and `supabase/.temp/*`;
- the D1 proposal (5 files) and the superseded D4 patch;
- the worktree tooling copies (6 files) and `node_modules`;
- the CI proposal (5 files);
- both ESLint text files;
- main's `founding-member-gate.tsx`;
- main's copies of `app/page.tsx`, the entry CSS, the master audit and the two images.
