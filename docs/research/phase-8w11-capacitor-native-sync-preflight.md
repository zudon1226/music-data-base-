# Phase 8W.11 — Capacitor native sync preflight

**Audit time (UTC):** 2026-12-15T01:02:04Z  
**Host:** `Icon-MacBookPro`  
**Git `HEAD` / `origin/main`:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**`npx cap sync` / `cap update` / native builds:** **Not run** (inspection only)

---

## 1. Git and WIP protection

| Check | Result |
|-------|--------|
| Local `main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` ✓ |
| `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` ✓ |

**`git status --short`:** **33** lines (no stage/commit/stash/reset/clean in this phase).

**Modified (8):**

- `app/api/upload-audio/route.ts`
- `lib/desktop-media-queue.ts`
- `lib/founding-access.ts`
- `lib/legal-acceptance-service.ts`
- `lib/server-supabase.ts`
- `lib/song-storage-path.ts`
- `lib/upload-lock-server.ts`
- `scripts/verify-desktop-regression-lock.mjs`

**Untracked (25):** `docs/audits/`, `docs/research/*` (through `phase-8w10-production-domain-verification.md` and this file once added), `lib/supabase-runtime-public-urls.test.mjs`, staging verify scripts under `scripts/`.

**Monetization:** Static verify scripts still assert beta lock env keys in `lib/public-beta-*` — unchanged at `eccc4fa`.

---

## 2. Production and biometric boundary (prerequisites)

| Item | Status |
|------|--------|
| Canonical Production @ `eccc4fa` | **Verified** in [phase-8w10-production-domain-verification.md](./phase-8w10-production-domain-verification.md) (**PASS**) |
| A1 JS on `https://www.digitalmusicdatabase.com` | **Verified** — biometric symbols in public `/_next/static/chunks/*` on `www` |
| Native hardware biometric QA | **Outstanding** — mocks (`npm run verify:biometric-session`) do not exercise Face ID / fingerprint |
| Biometric optional vs password | **Yes** — e.g. enrollment requires password session: *"Sign in with your password before enabling biometric unlock."* (`lib/biometric-session/service.ts`) |
| Phase A2 offline music | **Out of scope** — no `@capacitor/filesystem`; see [phase-a2-offline-music-foundation.md](./phase-a2-offline-music-foundation.md) |

**Capacitor runtime:** `capacitor.config.ts` keeps `server.url` → `https://www.digitalmusicdatabase.com`. After sync, the WebView loads **remote** Production JS (now `eccc4fa`); local `www` copy is ancillary unless `server` is removed for bundled dev.

---

## 3. Installed Capacitor and plugin versions

From `npm ls` @ repo root (lockfile-resolved):

| Package | Version |
|---------|---------|
| `@capacitor/core` | **8.5.2** |
| `@capacitor/cli` | **8.5.2** |
| `@capacitor/ios` | **8.5.2** |
| `@capacitor/android` | **8.5.2** |
| `@capacitor/app` | **8.0.0** |
| `@aparajita/capacitor-biometric-auth` | **10.0.0** |
| `@aparajita/capacitor-secure-storage` | **8.0.1** |
| `@capacitor/keyboard` (transitive via secure-storage) | **8.0.6** |

**Compatibility notes:**

- Aparajita biometric-auth peer: `@capacitor/core` ≥ 8.0.0 — **OK** with 8.5.2.
- `@capacitor/app@8.0.0` vs platform **8.5.2** — minor skew; typical for Capacitor minors.
- iOS SPM pin: `capacitor-swift-pm` **8.5.2** in `ios/App/App.xcodeproj/.../Package.resolved`.
- Android: `minSdkVersion` **24**, `compileSdk` / `targetSdk` **36**, Java **21** in `android/app/capacitor.build.gradle`.

**Aparajita native artifacts in `node_modules`:** both plugins ship `android/`, `ios/`, `Package.swift`, and `.podspec` — present on disk; **not** linked into MDB `android/` / `ios/` yet.

---

## 4. Capacitor configuration (unchanged)

| Setting | Value |
|---------|--------|
| Config file | `capacitor.config.ts` only |
| `appId` | `com.digitalmusicdatabase.app` |
| `webDir` | `www` (placeholder `www/index.html` only) |
| `server.url` | `https://www.digitalmusicdatabase.com` |
| iOS `platforms` (SPM) | iOS **15+** (`Package.swift`) |

---

## 5. Current native state vs expected after sync

### Android — baseline

| Signal | Current |
|--------|---------|
| `MainActivity` | Stock `BridgeActivity` — **no custom native code** |
| `USE_BIOMETRIC` | Declared in `AndroidManifest.xml` |
| `android/capacitor.settings.gradle` | **Only** `:capacitor-android` |
| `android/app/capacitor.build.gradle` | `dependencies { }` **empty** |
| `capacitor.plugins.json` | **Absent** (repo root and assets) |
| `android/capacitor-cordova-android-plugins/` | **Missing on disk** but **referenced** in `android/settings.gradle` and `app/build.gradle` — Gradle project expects sync/update to materialize this tree |

**Plugins expected to register on first sync (from `package.json`):** `@capacitor/app`, `@aparajita/capacitor-biometric-auth`, `@aparajita/capacitor-secure-storage` (and transitive Cordova scaffold if any).

### iOS — baseline

| Signal | Current |
|--------|---------|
| `NSFaceIDUsageDescription` | Present in `ios/App/App/Info.plist` |
| `ios/App/CapApp-SPM/Package.swift` | **Only** Capacitor + Cordova products from `capacitor-swift-pm` 8.5.2 |
| Aparajita SPM products | **Not linked** |
| `Package.resolved` | Single pin: `capacitor-swift-pm@8.5.2` |

### Static verification (read-only)

| Command | Result |
|---------|--------|
| `npm run verify:capacitor-android` | **PASS** (26/26) |
| `npm run verify:capacitor-ios` | **PASS** (27/27) |
| `npm run verify:biometric-session` | **PASS** |

Foundation scripts validate **permissions, deps, and config strings** — not live plugin registration.

---

## 6. Expected `npx cap sync` file impact (projected)

Capacitor CLI **generates or overwrites** the paths below. Exact diff should be reviewed with `git diff` after an authorized sync; list is based on Capacitor 8 behavior and current repo gaps.

### Both platforms

| Action | Paths |
|--------|--------|
| Copy web assets | `www/` → `android/app/src/main/assets/public/` and `ios/App/App/public/` |
| Serialize config | `android/app/src/main/assets/capacitor.config.json`, `ios/App/App/capacitor.config.json` |

### Android-specific

| Action | Paths |
|--------|--------|
| Create / refresh Cordova stub module | **`android/capacitor-cordova-android-plugins/`** (entire directory — **currently missing**) |
| Regenerate plugin Gradle includes | **`android/capacitor.settings.gradle`** — add `:capacitor-app`, Aparajita modules, etc. |
| Regenerate app plugin deps | **`android/app/capacitor.build.gradle`** — `implementation project(...)` lines |
| Plugin manifest for bridge | **`android/app/src/main/assets/capacitor.plugins.json`** (new) |
| **Do not hand-edit** | Files marked “DO NOT EDIT” by Capacitor |

### iOS-specific

| Action | Paths |
|--------|--------|
| Regenerate SPM package | **`ios/App/CapApp-SPM/Package.swift`** — local `.package(path: "../../../node_modules/...")` for plugins |
| Update lockfile | **`Package.resolved`** under Xcode workspace after Xcode resolves SPM |
| Copy `www` | **`ios/App/App/public/`** |

### Customizations at risk (low)

| Asset | Risk |
|-------|------|
| `Info.plist` Face ID string | **Low** — committed; Capacitor merge typically preserves owner keys |
| `AndroidManifest.xml` permissions | **Low** — same |
| `MainActivity.java`, `AppDelegate` / `SceneDelegate` | **None** — no plugin-specific edits today |
| `capacitor.config.ts` | **Unchanged** by sync (only JSON copies into native trees) |

### Not in scope of A1 sync

- Phase **A2** `@capacitor/filesystem` — not in `package.json`.
- FCM / `google-services.json` — optional Gradle hook present but inert if file absent.

---

## 7. Host tooling availability (this machine)

| Tool | Status | Notes |
|------|--------|--------|
| **Node (default shell)** | **v20.20.2** | Active |
| **Node 22** | **Installed** via nvm — **v22.23.5** | Required for `@capacitor/cli@8.5.2` (`engines.node` ≥ **22**) |
| **`npx cap --version`** | **Fails on Node 20** | Fatal: “Capacitor CLI requires NodeJS >=22.0.0” |
| **Java / JDK** | **Not found** (`java` absent) | Android sync follow-up builds need **JDK 21** per project |
| **Android SDK** | **`ANDROID_HOME` / `ANDROID_SDK_ROOT` unset** | No SDK detected |
| **Gradle (system)** | **Not on PATH** | Project ships `android/gradlew` |
| **Xcode / `xcodebuild`** | **Not on PATH** | Cannot resolve iOS SPM or run iOS builds here |
| **CocoaPods (`pod`)** | **Not found** | Capacitor 8 iOS path is **SPM-first**; pods not required for default flow |

**Can this host run `npx cap sync` today?**

| Platform | Sync command feasibility on **this** host |
|----------|-------------------------------------------|
| **Android** | **BLOCKED** — Node 20 blocks CLI; even with `nvm use 22`, missing JDK/SDK prevents meaningful native validation; sync *might* still write Gradle/assets if CLI runs |
| **iOS** | **BLOCKED** — no `xcodebuild`; SPM resolution and Xcode open required after sync |

**Recommended sync hosts:** macOS with **Xcode 15+** (iOS) and/or machine with **Android Studio / SDK 36 + JDK 21** (Android). Same Mac can do both if Xcode + Android SDK installed.

---

## 8. Platform result matrix

| Area | Android | iOS |
|------|---------|-----|
| npm deps + permissions committed | **PASS** | **PASS** |
| Native plugin registration | **INCOMPLETE** (empty Gradle deps; no SPM plugins) | **INCOMPLETE** |
| Production JS @ `eccc4fa` reachable via `server.url` | **PASS** (remote WebView) | **PASS** |
| This host ready to execute sync | **BLOCKED** (Node 20 default, no JDK/SDK) | **BLOCKED** (no Xcode) |
| Repo ready for first authorized sync on equipped host | **PASS** (pending owner authorization) | **PASS** (pending owner authorization) |

**Overall preflight:** **INCOMPLETE** until sync runs on an equipped host; **not BLOCKED** by repo inconsistency, **BLOCKED** on **this** worker for execution.

---

## 9. Risks and prerequisites

1. **Authorization** — explicit owner go-ahead for `npx cap sync` (separate from Production deploy push).
2. **Owner Production smoke** on `www` @ `eccc4fa` (payment locks, login) — recommended before investing in store builds.
3. **`nvm use 22`** (or default Node 22) before any Capacitor CLI command.
4. **`npm ci`** on the sync machine.
5. **Large generated diff** — dedicate a **native-bridge-only commit** after reviewing plist/manifest/regenerated Gradle/SPM.
6. **Missing `capacitor-cordova-android-plugins/`** — first sync should create it; until then Android Gradle sync from IDE may error.
7. **Biometric QA** — requires physical devices **after** native registration; enrollment never replaces initial password sign-in.
8. **`www` placeholder** — remote `server.url` mode minimizes reliance on copied `www`; full offline/bundled mode is A2+.

---

## 10. Recommended controlled sync sequence (do not run without authorization)

**Authorization boundary:** Stop before step 1 unless the owner explicitly authorizes **Capacitor native sync** for A1 (distinct from 8W.8 push / 8W.10 Production verification).

1. Equip host: Node **≥ 22**, `npm ci`, Android SDK + JDK **21** (Android path), Xcode **15+** (iOS path).
2. `nvm use 22` && `node -v` → confirm ≥ 22.
3. **Optional:** Owner Production acceptance checklist on `https://www.digitalmusicdatabase.com`.
4. `npx cap sync android` **or** `npx cap sync ios` per platform (split reduces blast radius) — **not both blindly in CI without review**.
5. `git diff` — focus `android/capacitor*.gradle`, `capacitor-cordova-android-plugins/`, `ios/App/CapApp-SPM/Package.swift`, `assets/`, `public/`.
6. Open **Android Studio** / **Xcode** — resolve SPM, run one debug build each platform.
7. Device QA: password login → enroll biometric → lock/resume → logout clears secure storage (no production account mutation without owner plan).
8. Commit native sync output in an **authorized** commit; **no** push unless separately authorized.

**Explicitly out of bounds without new authorization:** `cap update` version bumps, `server.url` changes, Production DB touches, enabling paid checkout, Phase A2 filesystem work.

---

## 11. Prohibitions honored

No `npx cap sync`, `cap update`, native builds that write outputs, edits to `capacitor.config.*` or native sources, deploy, commit, push, or Production data mutation.

---

## 12. Next safest action (not executed)

On a **properly equipped Mac** (Node 22 active, Xcode installed): obtain **explicit owner authorization**, run **`nvm use 22`**, then **`npx cap sync ios`** first if biometrics are the priority (Face ID), review the SPM/Gradle diff, and only then proceed to Android on a host with JDK 21 + SDK 36. Prioritize **iOS device smoke** or **Android device smoke** per owner hardware availability.

Do **not** run sync on this worker until Node 22 is active **and** the target platform SDK/Xcode is installed.