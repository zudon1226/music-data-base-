# Phase 10S.44 — Android host qualification audit

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (matches expected baseline)  
**Host:** Linux Mint 22.3, x86_64  
**Audit timestamp:** **2026-12-17 20:48:28 EST (UTC-05:00)** (host `date` at evidence collection start)  
**Prior evidence:** [10S.42](./phase-10s42-linux-android-build-host-qualification.md), [10S.43](./phase-10s43-linux-android-build-host-preparation.md)

**Scope:** Read-only evidence collection. The only file created by this audit is this document. No installs, downloads, license acceptance, cleanup, Git mutation, deploy, or Production change was performed during this audit.

---

## A. Executive result

| Question | Answer |
|----------|--------|
| **Host qualification** | **NOT QUALIFIED** |
| Java / Node / Gradle wrapper readiness | **Ready** when `$HOME/.config/mdb-android/build-env.sh` is sourced |
| Native Android SDK / build readiness | **Not ready** — `platforms/android-36` and `build-tools/35.0.0` are **absent** |
| Native bundle build attempted | **No** — the build driver stops at its prerequisite gate (exit **3**); Gradle `bundleRelease` was never invoked |
| Usable for intended Android engineering runtime? | **Partially.** Web/Capacitor static checks and JS tooling run. Native compile, validation AAB, and signed AAB **cannot** run on this host yet. |

Static prerequisite checks passing (`verify:android-release-pipeline`, `verify:capacitor-android`) are **not** proof of a native build. No AAB exists on this host.

---

## B. Qualification matrix

All commands below were run in a shell after `source "$HOME/.config/mdb-android/build-env.sh"` unless marked *bare env*.

| Check | Requirement | Command | Observed result | Exit | Status |
|-------|-------------|---------|-----------------|------|--------|
| JDK | JDK 17+ | `java -version`; `javac -version` | `openjdk version "17.0.21.1" 2026-11-17`; `javac 17.0.21.1` | 0 | **PASS** |
| `JAVA_HOME` | Set to JDK root | `verify:android-build-host` | `JAVA_HOME points at JDK` (`/usr/lib/jvm/java-17-openjdk-amd64`) | — | **PASS** (sourced env) |
| `JAVA_HOME` (*bare env*) | — | `env -i HOME=… PATH=/usr/bin:/bin bash -c …` | `JAVA_HOME=unset` | — | **Note** — only set via `build-env.sh` (or interactive `~/.bashrc`) |
| Node | ≥ 22 for `cap sync` | `node -v` | `v22.23.5` | 0 | **PASS** (sourced env); *bare env*: node not on PATH |
| SDK root + env | `ANDROID_HOME` / `ANDROID_SDK_ROOT` set, dir exists | `verify:android-build-host` | `/home/<user>/Android/Sdk` set and present | — | **PASS** |
| Command-line tools | `cmdline-tools/latest/bin/sdkmanager` | `sdkmanager --version`; `source.properties` | `Pkg.Revision=24.0`; binary reports `1.1.17205650 (Android CLI)` | 0 | **PASS** |
| SDK license marker | Marker file present | `stat`, `cat` | Present, 41 bytes — see §C | — | **PRESENT — owner review NOT evidenced** (see §C.1) |
| Platform Tools | `platform-tools/adb` | `adb version` | `Android Debug Bridge version 1.0.41`, `Version 37.0.3-16887417` | 0 | **PASS** |
| Android API 36 | `platforms/android-36` (`compileSdk 36`) | `verify:android-build-host` | `FAIL platforms/android-36` — directory absent | — | **FAIL** |
| Build Tools 35.0.0 | `build-tools/35.0.0` (AGP 8.13.0) | `verify:android-build-host` | `FAIL build-tools/35.0.0` — directory absent | — | **FAIL** |
| Gradle wrapper | 8.14.3 | `verify:android-build-host` (reads `gradle-wrapper.properties`) | `gradle-8.14.3` | — | **PASS** (config) |
| Gradle wrapper executes | `gradlew --version` | Not re-run in this audit | Prior evidence (10S.43 recovery, same day): `bash ./gradlew --version` exit **0**, Gradle 8.14.3 | 0 (prior) | **PASS (prior evidence)** |
| Host qualification script | All host checks | `npm run verify:android-build-host` | `ANDROID_BUILD_HOST_QUALIFICATION_FAILS=3`, `ANDROID_BUILD_HOST_QUALIFIED=no` | **1** | **FAIL** |
| Capacitor verification | Repo static harness | `npm run verify:capacitor-android` | `Capacitor Android foundation: PASS (28/28)` | **0** | **PASS (static only)** |
| Release pipeline verification | Unit + static checks | `npm run verify:android-release-pipeline` | `android-release-pipeline.test.mjs PASS`; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` | **0** | **PASS (static only)** — its `prereq` rows are informational and print PASS even when a prerequisite is false |
| Native bundle validation | Validation AAB | `node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync` | `android_sdk_ok=false (PLATFORM_android-36_MISSING,BUILD_TOOLS_35.0.0_MISSING)`; `NATIVE_BUILD=BLOCKED` | **3** | **BLOCKED** — no Gradle run, no AAB |
| Upload signing env | Presence only | shell presence check | `MDB_ANDROID_UPLOAD_KEYSTORE_PATH`, `…_KEYSTORE_PASSWORD`, `…_KEY_ALIAS`, `…_KEY_PASSWORD`: all **UNSET** | — | **UNSET** (expected; out of scope) |

---

## C. License review

### C.1 Local acceptance marker (what is on disk)

| Fact | Value |
|------|-------|
| Path | `$ANDROID_SDK_ROOT/licenses/android-sdk-license` |
| Exists | Yes |
| Size | 41 bytes |
| Permissions | `-rw-rw-r--` |
| mtime | `2026-12-17 20:04:48 -0500` |
| Contents | One blank line, then a 40-hex-character hash: `24333f8a63b6825ea9c5514f83c2829b004d1fee` |
| Other files in `licenses/` | None |

**How the marker was created:** Its mtime matches the moment the agent ran `sdkmanager "platform-tools"` during the 10S.43 continuation (~20:04 EST). In that run, the `sdkmanager` binary (which now delegates to "Android CLI" 1.1.17205650) downloaded and installed platform-tools and wrote this marker **without presenting an interactive y/N license prompt**. Its output only printed a Terms of Service URL and a usage-metrics notice. That run also happened before the 10S.44 instruction to stop before license acceptance.

**Consequence:** This marker is a tool-generated local record. It does **not** evidence that the owner read and accepted the license. The 10S.44 code reports it as `SDK license file recorded`, which means the marker file exists and nothing more.

**Hash correspondence:** I tried to reproduce the marker hash by computing SHA-1 over the license text extracted from the local `platform-tools/package.xml`. My extraction produced `9002c006…`, which does **not** match the marker. The hash sdkmanager uses depends on its own text normalization, which I could not establish locally. **Unresolved:** Whether the marker hash corresponds to the local license text was not verified.

### C.2 Applicable license text (local evidence)

**Source inspected:** `$ANDROID_SDK_ROOT/platform-tools/package.xml`, `<license id="android-sdk-license" type="text">` (~17 KB). The platform-tools package declares `<uses-license ref="android-sdk-license">`.  
**Title:** "Terms and Conditions" — Android Software Development Kit License Agreement.  
**Version/date in text:** **January 16, 2019** (final line of the license text).  
**Not inspected:** License terms for `platforms;android-36` and `build-tools;35.0.0`. Those packages are not installed, so their `package.xml` files are not available locally.

The summary below paraphrases the clauses I read. The section numbers refer to that text. It is not legal advice.

**Attribution obligations**
- The text contains no clause requiring attribution to Google in applications you build.
- §3.7: The agreement grants no right to use Google trade names, trademarks, logos, or brand features.

**Redistribution — permissions and conditions**
- §3.4: Unless an applicable third-party license requires otherwise, you may not copy the SDK (except for backup), modify, adapt, **redistribute**, decompile, reverse engineer, disassemble, or create derivative works of it.
- §3.5: Components under an open source license are governed **solely** by that open source license.
- §4.1: Google obtains no rights in applications you develop with the SDK.
- **Interpretation:** This supports keeping the SDK out of the Git repository.

**Usage restrictions**
- §2.1–2.4: You must agree before using the SDK. Persons barred under US or other law may not accept. Anyone accepting on behalf of an entity must have authority to bind it.
- §3.1: The license is limited, worldwide, royalty-free, non-assignable, non-exclusive, and non-sublicensable. Use is limited to developing applications for **compatible implementations of Android**.
- §3.2: You may not use the SDK for other platforms or to develop another SDK.
- §4.2, §4.4: Use must be lawful, including export laws. You may not interfere with or gain unauthorized access to third-party services.
- §4.3: Apps for general public users must protect user privacy, give adequate privacy notice, and store sensitive data securely.
- §5.1: You are responsible for keeping developer credentials confidential.
- §6.1: Google may collect usage statistics after notice and consent. The Android CLI output on this host printed a metrics-collection notice with a `--no-metrics` opt-out.
- §14.5: The SDK is subject to US export laws.
- §14.6: Rights may not be assigned without written approval.

**Notices, copyright, and license-text preservation**
- §3.8: You may not remove, obscure, or alter proprietary rights notices in the SDK.
- `cmdline-tools/latest/NOTICE.txt` (133,925 bytes) lists third-party notices, including Kotlin stdlib under Apache License 2.0 (JetBrains). A keyword grep for "apache license|bsd|mit license" counted 32 lines.
- `platform-tools/NOTICE.txt` is present; its contents were not reviewed in this audit.

**Other terms present:** termination (§9), warranty disclaimer (§10), limitation of liability (§11), indemnification (§12), Google's right to change terms with new SDK versions (§13), and California governing law with Santa Clara courts (§14.7).

**Terms that cannot be established from available evidence**
- Whether the owner (or the entity the owner represents) has reviewed and accepted the agreement.
- License terms for packages that are not yet installed, including any separate or updated version for API 36 or Build Tools 35.
- Whether the current online agreement differs from the 2019-dated local copy. Nothing was fetched.
- Obligations under the individual open source licenses listed in the NOTICE files, beyond the headers sampled.

---

## D. Git footprint

**Commands:** `git status --short`, `git status --short --untracked-files=all`, `git status --ignored --short`, `git ls-files | wc -l`, `git diff --stat`, `git diff --name-only`, `git diff --cached --name-only`.

| Category | Count | Representative paths |
|----------|-------|----------------------|
| Tracked files (`git ls-files`) | **1144** | — |
| Modified tracked (unstaged) | **26** | `android/app/build.gradle`, `package.json`, `lib/verify-production-owner-readonly.mjs`, `components/dashboard/*.tsx`, `scripts/verify-capacitor-android-foundation.mjs` |
| Diff size (tracked) | 26 files, **+569 / −253** | `git diff --stat` |
| Staged | **0** | — |
| Untracked (`--untracked-files=all`) | **212** (before this document) | `docs/audits/` 132, `docs/research/` 43, `scripts/` 16, `lib/` 14, `lib/dashboard/` 2, `supabase/migrations/` 2, `supabase/.temp/` 2, `android/app/` 1 |
| Ignored (`!!`) | **8** entries | `.env.local`, `.env.staging.local`, `.next/`, `.vercel/` (contains `.vercel/.env.preview.local`), `node_modules/`, `tmp/`, `tmp-shared-queue-evidence/`, `tsconfig.tsbuildinfo` |

**Untracked Android release-pipeline WIP (10S.37–10S.44, pre-existing):** `android/app/mdb-release-signing.gradle`, `lib/android-release-pipeline.mjs`, `lib/android-release-pipeline.test.mjs`, `scripts/build-android-release-bundle.mjs`, `scripts/verify-android-release-pipeline.mjs`, `scripts/verify-android-build-host-qualification.mjs`. The tracked `package.json` diff includes the `verify:android-build-host` script entry.

**Note:** Those 10S.44 diagnostic changes (SDK component, license, and `JAVA_HOME` diagnostics plus the new host-qualification verifier) were made in the step **before** this audit. This audit did not modify them.

**Untracked items needing owner attention before any commit (not touched):**
- `supabase/.temp/cli-latest`, `supabase/.temp/linked-project.json` — local Supabase CLI state. They should stay out of version control.
- `supabase/migrations/202612152030_…sql`, `202612171030_…sql` — migration WIP. These need a migration/RLS review before any commit or apply.

**Generated / downloaded artifacts outside the repository**

| Artifact | Location | Size / state | Why outside VCS |
|----------|----------|--------------|-----------------|
| Android SDK (cmdline-tools 24.0, platform-tools 37.0.3, `licenses/`, `.sdk/` CLI store) | `$HOME/Android/Sdk` | 188 MB | Licensed binaries; §3.4 restricts redistribution; host-specific |
| Gradle wrapper distribution cache | `$HOME/.gradle/wrapper/dists/` | present (8.14.3) | Downloaded build tooling and machine cache |
| cmdline-tools archive | `<scratch>` | **absent** (deleted after install) | Download artifact |
| Build environment file | `$HOME/.config/mdb-android/build-env.sh` | mode `600`, dir `700`, 626 bytes; 0 matches for `PASSWORD`/`KEYSTORE`/`ALIAS`/`TOKEN`/`SECRET` | Machine-specific paths |
| Signing materials | — | **none created**; all upload env vars UNSET | Must never be committed; the pipeline rejects in-repo keystore paths |

**In-repo build outputs:** None. `android/app/build`, `android/build`, and `android/.gradle` do not exist. `android/.gitignore` already ignores `*.apk`, `*.aab`, `*.dex`, `*.class`, `bin/`, `gen/`, `out/`.

---

## E. Verified facts vs. interpretation

**Verified facts (command output or file contents)**
- Branch and HEAD match the baseline. Nothing is staged.
- JDK 17.0.21.1, Node 22.23.5, adb 37.0.3, and cmdline-tools 24.0 are present and runnable with `build-env.sh` sourced.
- `platforms/android-36` and `build-tools/35.0.0` are absent.
- Exit codes: `verify:android-build-host` **1**, `verify:android-release-pipeline` **0**, `verify:capacitor-android` **0**, validation driver **3**.
- The license marker exists (41 bytes, mtime 20:04:48 EST), and the 2019-dated license text is present in `platform-tools/package.xml`.
- No AAB or APK exists. No signing env var is set.

**Interpretation**
- The marker was written as a side effect of the agent's `sdkmanager "platform-tools"` run, based on matching timestamps and that command's output showing no y/N prompt.
- Once the owner installs API 36 and Build Tools 35.0.0, the validation driver's prerequisite gate is expected to pass. Whether Gradle then compiles the project successfully is **unknown** until it is actually run.

**Unresolved questions**
- Has the owner reviewed and accepted the SDK License Agreement? No evidence either way.
- Does the marker hash correspond to the local license text? Not reproduced.
- Which license terms govern the API 36 and Build Tools packages? Not available until they are installed.

**Evidence unavailable or not inspected**
- `gradlew --version` was not re-run in this audit. The prior same-day result was exit 0.
- `platform-tools/NOTICE.txt` contents.
- The online license version (nothing fetched).
- Contents of ignored env files (deliberately not read: possible secrets).

---

## F. Repository and system state

| Item | State |
|------|-------|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` |
| Working tree | 26 modified tracked, 212 untracked before this audit (213 after), 0 staged |
| Commands executed (this audit) | `date`; `git branch --show-current`; `git rev-parse HEAD`; `git status` (short / untracked-all / ignored); `git ls-files`; `git diff --stat` / `--name-only` / `--cached --name-only`; `ls`/`stat`/`cat`/`awk`/`grep`/`du` on SDK, license, and env paths; `java -version`; `javac -version`; `node -v`; `adb version`; `sdkmanager --version`; `npm run verify:android-build-host`; `npm run verify:android-release-pipeline`; `npm run verify:capacitor-android`; `node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync` |
| Git mutation | **None** |
| System installation / download / license acceptance | **None during this audit** |

---

## G. Remaining blockers

| Blocker | Evidence required to clear |
|---------|----------------------------|
| **SDK license — owner review** | Owner reads the agreement shown by `sdkmanager --licenses` (or at developer.android.com/studio/terms) and records the decision. The existing marker is not this evidence. |
| **`platforms/android-36` missing** | `sdkmanager "platforms;android-36"` run by the owner, then `test -d "$ANDROID_SDK_ROOT/platforms/android-36"` |
| **`build-tools/35.0.0` missing** | `sdkmanager "build-tools;35.0.0"` run by the owner, then `test -d "$ANDROID_SDK_ROOT/build-tools/35.0.0"` |
| **Host qualification** | `npm run verify:android-build-host` → exit **0**, `ANDROID_BUILD_HOST_QUALIFIED=yes` (this also runs `gradlew --version`) |
| **Native compile not proven** | Owner-authorized `npm run build:android:bundle:validation` → exit 0, with `app-release.aab` present and bytes recorded. This is **not** Play-signed. |
| **P0-5** | Signed AAB with an owner upload key stored outside the repo, plus Play Console evidence — out of scope here |

---

## H. Release locks

- All existing product and deployment locks are preserved: ringtone, subscription, and sales beta payment locks, and the sponsor lock (`verify:capacitor-android` lock rows PASS).
- **Android public release remains ON HOLD.**
- This audit does **not** authorize signing, keystore creation, Play submission, deployment, merging, pushing, migrations, or Production changes.

| P0 | Status |
|----|--------|
| P0-1 – P0-4 | **PASS** (prior evidence; unchanged) |
| P0-5 | **BLOCKED** |

---

*Evidence-only audit. Host is NOT QUALIFIED for native Android builds as of 2026-12-17 20:48 EST.*
