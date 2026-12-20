# Phase 10S.37 — Android release build pipeline

**Branch:** `fix/phase-10r-private-media-delivery` @ `0f788aa`  
**Authoritative IDs:** `com.digitalmusicdatabase.app` · versionName `1.0.0` · versionCode `1`

---

## Implementation

| Piece | Path |
|-------|------|
| Env-based upload signing | [`android/app/mdb-release-signing.gradle`](../../android/app/mdb-release-signing.gradle) |
| Release buildType (non-debuggable) | [`android/app/build.gradle`](../../android/app/build.gradle) |
| Pipeline helpers + tests | [`lib/android-release-pipeline.mjs`](../../lib/android-release-pipeline.mjs), `.test.mjs` |
| Build entrypoint | [`scripts/build-android-release-bundle.mjs`](../../scripts/build-android-release-bundle.mjs) |
| Static verify | [`scripts/verify-android-release-pipeline.mjs`](../../scripts/verify-android-release-pipeline.mjs) |

### npm scripts

| Script | Purpose |
|--------|---------|
| `npm run build:android:bundle` | **Play upload path** — requires upload-key env; runs `cap sync` + `gradlew bundleRelease` |
| `npm run build:android:bundle:validation` | **Local only** — `--validation-only --skip-cap-sync`; **NOT Play-submission-ready** |
| `npm run verify:android-release-pipeline` | Unit + static pipeline checks |

### Upload signing environment (owner machine only)

```bash
export MDB_ANDROID_UPLOAD_KEYSTORE_PATH=/absolute/path/to/upload.keystore
export MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD='...'
export MDB_ANDROID_UPLOAD_KEY_ALIAS='upload'
# optional:
export MDB_ANDROID_UPLOAD_KEY_PASSWORD='...'
npm run build:android:bundle
```

**Never** commit keystore or passwords. Gradle does not embed paths in repo.

---

## Verification results (this environment)

| Command | Exit | Result |
|---------|------|--------|
| `npm run verify:android-release-pipeline` | **0** | All static checks PASS |
| `npm run verify:capacitor-android` | **0** | 26/26 (+ pipeline hooks) |
| `verify-play-console-repo-readiness.mjs` | **0** | Env-based signing check PASS |
| `npm run build:android:bundle` (no env) | **2** | BLOCKED with clear message — expected |
| `npm run build:android:bundle:validation` | **1** | **JAVA_HOME / JDK unavailable** — no AAB produced |

**Blockers for local AAB:** JDK + Android SDK (`ANDROID_HOME`) on build host; Node **≥ 22** for `cap sync` (validation script skips sync by default).

---

## AAB artifact

| Question | Answer |
|----------|--------|
| AAB produced in agent run? | **No** (no JDK) |
| Signed? | N/A |
| Output path when build succeeds | `android/app/build/outputs/bundle/release/app-release.aab` |
| Play-submission-ready when? | Upload-key env set **and** successful signed `bundleRelease` **and** owner Console upload |

---

## P0-5 impact

| Before 10S.37 | After 10S.37 |
|---------------|--------------|
| Manual Android Studio only | Scripted `bundleRelease` + env signing + verifiers |
| P0-5 **BLOCKED** | P0-5 **BLOCKED** (Console/signing/listing still owner) |

**Repository build pipeline readiness:** **PASS** (static). **Play Console readiness:** unchanged **BLOCKED**.

---

## Owner-only remaining (Play)

See [10S.36 Google Play package](./phase-10s36-google-play-execution-package.md): App Signing enrollment, upload keystore creation, AAB upload, listing, Data Safety.

---

*End Phase 10S.37.*