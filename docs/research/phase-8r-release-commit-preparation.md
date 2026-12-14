# Phase 8R — Release commit preparation and staging verification

**Date:** 2025-12-14  
**Git root:** `music-data-base-` @ `4d47b9d` (`main`)  
**Completion:** **PARTIAL** — RC integrity and focused validation **PASS**; live staging gate **BLOCKED** (no `.env.staging.local`); full-repo `tsc` **4 known errors** in `app/page.tsx`

---

## 1. Phase 8Q output review

| Artifact | Reviewed | Notes |
|----------|----------|--------|
| `docs/research/phase-8q-dependency-and-migration-reconciliation.md` | Yes | Dependencies + migration tail recovery |
| `tmp/phase8p-rc-isolation/manifest.json` | Yes | 35 copies, 11 tracked patch paths, 46 hash entries |
| `tmp/phase8p-rc-isolation/dependency-manifest.json` | Yes | Idempotency + path guard + `requireVideoUploadAccess` |
| `tmp/phase8p-rc-isolation/patches/video-security-tracked.patch` | Yes | 11 tracked files |
| `tmp/phase8p-rc-isolation/evidence/phase8g-recovered-hotfix-sql.sql` | Yes | Tail extract of migration |
| `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` | Yes | Includes hotfix section in-repo |

---

## 2. RC integrity and hash verification

**Procedure (8R):** SHA-256 of every `manifest.json` `fileSha256` entry against live working-tree paths and `tmp/phase8p-rc-isolation/files/*` copies.

| Check | Result |
|-------|--------|
| Entries checked | **46** |
| Mismatches | **0** |
| Missing paths | **0** |
| Post-rebuild (`build-isolation-package.mjs`) | **PASS** |

**Patch coverage (tracked):** Matches manifest `videoSecurity.trackedModified` (11 files).

**Untracked RC coverage:** All items in `manifest.videoSecurity.untrackedAndDocs` present in `files/` copies with matching hashes.

**Unrelated workspace:** `manifest.excludedUnrelatedModified` (14 tracked) and **31** additional untracked paths **not** in RC manifest (see §6).

**Migration vs hotfix evidence:** Byte-normalized equality differs only because `phase8g-recovered-hotfix-sql.sql` adds a header comment block; structural consistency is **PASS** via `scripts/verify-video-catalog-migration-static.mjs` (policies + hotfix section present in migration tail).

---

## 3. Staging gate

**Command:** `npm run verify:staging-video-security-gate`

| Result | Detail |
|--------|--------|
| **BLOCKED (safe refusal)** | `.env.staging.local` **absent** (`exists=0`) |
| Exit payload | `{"step":"staging_env_file","code":"missing_env_staging_local",...}` |
| Production fallback | **None** (gate does not read `.env.local` or shell Production URL for network ops) |

**Required to run live gate:** Create `.env.staging.local` with `NEXT_PUBLIC_SUPABASE_URL` host **`jzlegcbotqfzevtczwhx`** only (and staging anon + service role keys). Re-run gate; expect documented purge/inventory behavior on **staging only**.

**Not recorded:** inventory / purge / anon counts (gate did not reach bucket audit).

---

## 4. Focused validation

| Command | Result |
|---------|--------|
| `scripts/verify-video-catalog-migration-static.mjs` | **PASS** |
| Upload path guard + idempotency tests | **PASS** |
| `require-video-upload-access` | **PASS** |
| Video policy / signed playback / gate unit tests | **PASS** |
| ESLint (video RC libs + playback route) | **PASS** (no errors on scoped files) |

### TypeScript (`npx tsc --noEmit`)

| Scope | Errors |
|-------|--------|
| Video-security / upload RC modules | **0** |
| `app/page.tsx` window `keydown` vs React `KeyboardEvent` | **4** (lines 6455, 6456, 6466, 6467) — pre-existing; out of RC scope per 8Q |

---

## 5. Migration reconciliation (evidence)

- **Authoritative apply unit:** full `202612141200_video_catalog_rls_and_storage_guard.sql` (single transaction).
- **Recovered hotfix:** same SQL as migration tail; staging history applied it in a second step after partial first apply.
- **Evidence JSON:** `tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/` (snapshots + `hotfix-public-read-result.json`).

---

## 6. Proposed commit inventory (not executed)

### Tracked files to stage (`git add`)

```
app/api/upload-video/route.ts
app/api/video-upload/route.ts
app/api/videos/repair-urls/route.ts
app/page.tsx
lib/canonical-video.ts
lib/desktop-video-upload-completion.ts
lib/desktop-video-upload-runner.ts
lib/resolved-account-role.ts
lib/supabase-storage-upload.ts
package.json
tsconfig.json
```

### New files to stage (video RC + docs + migration)

```
app/api/videos/[id]/playback/route.ts
lib/video-playback-access.ts
lib/video-playback-access.test.mjs
lib/video-playback-staging-server.ts
lib/video-signed-playback-client.ts
lib/video-private-bucket-policy.ts
lib/video-private-bucket-policy.test.mjs
lib/video-signed-playback-enablement.test.mjs
lib/staging-video-storage-security-gate.mjs
lib/staging-video-storage-security-gate.test.mjs
lib/upload-metadata-idempotency.ts
lib/upload-storage-path-guard.ts
lib/upload-metadata-idempotency.test.mjs
lib/upload-metadata-idempotency-video-select.test.mjs
lib/upload-storage-path-guard.test.mjs
lib/require-video-upload-access.test.mjs
scripts/verify-staging-video-storage-security-gate.mjs
scripts/verify-staging-video-rls-storage.mjs
scripts/verify-staging-video-playback-http.mjs
scripts/verify-staging-storage-cdn-cache-probe.mjs
scripts/phase8k-staging-videos-bucket-cache-audit.mjs
scripts/verify-video-catalog-migration-static.mjs
scripts/lib/load-mixtape-staging-e2e-credentials.mjs
supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql
docs/research/phase-8h-storage-direct-download-investigation.md
docs/research/phase-8i-supabase-storage-cdn-support-escalation.md
docs/research/phase-8j-cdn-purge-and-security-closure.md
docs/research/phase-8k-staging-video-bucket-cache-audit.md
docs/research/phase-8l-video-storage-security-regression-gate.md
docs/research/phase-8m-video-security-release-readiness.md
docs/research/phase-8n-production-video-security-release-plan.md
docs/research/phase-8o-release-candidate-preparation.md
docs/research/phase-8p-release-candidate-isolation.md
docs/research/phase-8q-dependency-and-migration-reconciliation.md
docs/research/phase-8r-release-commit-preparation.md
```

**Optional (owner choice — release evidence, not runtime):**

```
tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/*.json
tmp/phase8p-rc-isolation/evidence/phase8g-recovered-hotfix-sql.sql
tmp/phase8p-rc-isolation/evidence/git-316067d-*.txt
```

**Recommend omit from commit:** `tmp/phase8p-rc-isolation/files/`, `patches/`, `manifest.json` (rebuildable via `build-isolation-package.mjs`).

### Explicitly excluded (preserve in working tree, do not stage)

**Modified tracked (14):** per `manifest.excludedUnrelatedModified`.

**Untracked not in RC (31 paths), including:** `components/legal/*`, `components/upload/*`, `docs/audits/*`, `lib/auth-login-credentials*`, `lib/creator-upload-agreement*`, `lib/supabase-runtime*`, `lib/approved-founding-creator-capabilities*`, assorted `scripts/verify-staging-browser-login.mjs` and other non-video verify scripts, `tmp/phase8o-release-candidate-manifest.json`, etc. (full list: `comm` of `git ls-files --others` minus manifest `untrackedAndDocs`).

---

## 7. Proposed commit message

```
feat(security): private videos signed playback and staging storage guard

Align catalog video playback with authorized signed URLs, empty video_url
persistence on locked Supabase refs, upload idempotency/path guards, and
migration 202612141200 for metadata + videos bucket policies. Includes
staging verification scripts and Phase 8 research record.
```

---

## 8. Proposed Git commands (owner runs when authorized)

```bash
cd music-data-base-

# Stage tracked video RC files only (paths from §6)
git add \
  app/api/upload-video/route.ts \
  app/api/video-upload/route.ts \
  app/api/videos/repair-urls/route.ts \
  app/page.tsx \
  lib/canonical-video.ts \
  lib/desktop-video-upload-completion.ts \
  lib/desktop-video-upload-runner.ts \
  lib/resolved-account-role.ts \
  lib/supabase-storage-upload.ts \
  package.json \
  tsconfig.json

# Stage new paths (expand with optional evidence files if desired)
git add app/api/videos/\[id\]/playback/ \
  lib/video-*.ts lib/video-*.test.mjs \
  lib/staging-video-storage-security-gate.mjs lib/staging-video-storage-security-gate.test.mjs \
  lib/upload-metadata-idempotency.ts lib/upload-storage-path-guard.ts \
  lib/upload-metadata-idempotency*.test.mjs lib/upload-storage-path-guard.test.mjs \
  lib/require-video-upload-access.test.mjs \
  scripts/verify-staging-video-*.mjs scripts/verify-staging-storage-cdn-cache-probe.mjs \
  scripts/phase8k-staging-videos-bucket-cache-audit.mjs \
  scripts/verify-video-catalog-migration-static.mjs \
  scripts/lib/load-mixtape-staging-e2e-credentials.mjs \
  supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql \
  docs/research/phase-8*.md

git commit -m "$(cat <<'EOF'
feat(security): private videos signed playback and staging storage guard

Align catalog video playback with authorized signed URLs, empty video_url
persistence on locked Supabase refs, upload idempotency/path guards, and
migration 202612141200 for metadata + videos bucket policies. Includes
staging verification scripts and Phase 8 research record.
EOF
)"

# After commit only:
# git rev-parse HEAD   # release SHA
# npm run verify:staging-video-security-gate   # with .env.staging.local
```

**Not run in Phase 8R:** `git add`, `commit`, `push`, branch operations.

---

## 9. Remaining blockers and owner decisions

| Blocker | Owner action |
|---------|----------------|
| No release SHA | Approve and run commit commands in §8 |
| Staging gate not executed | Add `.env.staging.local` (staging ref only); re-run gate |
| 4× `page.tsx` `tsc` errors | Fix separately or accept as known debt |
| Post-commit | Run `verify:staging-video-security-gate` before Production planning |
| Production | No migration/deploy until 8N approval sequence |

---

## 10. Evidence paths

| Path |
|------|
| `docs/research/phase-8r-release-commit-preparation.md` (this file) |
| `tmp/phase8p-rc-isolation/manifest.json` |
| `tmp/phase8p-rc-isolation/dependency-manifest.json` |
| `tmp/phase8p-rc-isolation/patches/video-security-tracked.patch` |