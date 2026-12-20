# Phase 8W.12 — macOS iOS native sync readiness (read-only)

**Audit time (UTC):** 2026-12-15T01:06:20Z  
**Repository:** `<repo>`  
**Baseline SHA:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**Commands not run:** `npx cap sync`, `cap update`, `xcodebuild`, archive/sign, `npm install`, Xcode setting changes

---

## Executive summary

| Question | Result |
|----------|--------|
| Repo / git baseline | **PASS** |
| iOS project prerequisites (source tree) | **PASS** |
| **This worker is macOS with Xcode** | **BLOCKED** — OS is **Linux Mint 22.3** (`x86_64`), hostname `Icon-MacBookPro` only |
| Node ≥ 22 for Capacitor CLI | **INCOMPLETE** on default shell (**20**); **PASS** after `nvm use 22` |
| Ready for authorized `npx cap sync ios` **on this machine** | **No** — no `xcodebuild`, simulators, or iOS toolchain |

**Recommendation:** Use a **physical Mac with Xcode installed** (or Xcode Cloud per `ios/App/ci_scripts/ci_post_clone.sh`) for the first iOS sync. This Linux worker can run static verification and Node 22 Capacitor CLI checks only; it **cannot** complete iOS native sync or Face ID device QA locally.

---

## 1. Repository identity

| Check | Evidence |
|-------|----------|
| Path | `<repo>` |
| Branch | `main` |
| `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |
| `origin/main` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` |

**Working tree:** **34** `git status --short` lines (no stage/commit/stash/reset/clean in this phase).

- **+1** vs the 33-line baseline from 8W.11: untracked `docs/research/phase-8w11-capacitor-native-sync-preflight.md`
- **8 modified** paths (same unrelated WIP as prior phases)
- **26 untracked** paths (research docs including this report once added, staging scripts, tests)

**Other checkouts on host:** Sibling dirs under `<workspace>/` (e.g. `music-data-base-clone`, preview clones, phase review trees). **Not inspected or reconciled** — audit scope is this repo only.

**Production web:** [phase-8w10](./phase-8w10-production-domain-verification.md) **PASS** — `www.digitalmusicdatabase.com` serves `eccc4fa` with A1 JS in bundles.

---

## 2. Mac tooling verification (this worker)

### Operating system

| Prerequisite | Status | Evidence |
|--------------|--------|----------|
| macOS | **BLOCKED** | `PRETTY_NAME="Linux Mint 22.3"`; kernel `Linux ... Ubuntu`; `uname -m` → `x86_64` |
| Hostname | `Icon-MacBookPro` | **Misleading** for iOS — name does not imply macOS |

### Node / npm / Capacitor CLI

| Prerequisite | Status | Evidence |
|--------------|--------|----------|
| Node manager | **PASS** | `nvm` (`~/.nvm`) |
| Default active Node | **INCOMPLETE** | **v20.20.2** (`which node` → `~/.nvm/versions/node/v20.20.2/bin/node`) |
| Node ≥ 22 available | **PASS** | `nvm use 22` → **v22.23.5** installed |
| Node ≥ 22 **active** in default shell | **BLOCKED** | Default remains **20** until owner runs `nvm use 22` |
| npm | **PASS** | **10.8.2** (with Node 20 active) |
| `@capacitor/cli` version (Node 22) | **PASS** | `npx cap --version` → **8.5.2** |
| `@capacitor/cli` (Node 20) | **BLOCKED** | Fatal: requires Node **≥ 22.0.0** |

### Xcode / iOS toolchain

| Prerequisite | Status | Evidence |
|--------------|--------|----------|
| `xcode-select` | **BLOCKED** | `command not found` |
| `xcodebuild -version` | **BLOCKED** | `command not found` |
| Xcode license | **BLOCKED** | Cannot check without Xcode |
| iOS Simulator (`xcrun simctl`) | **BLOCKED** | `xcrun` not installed |
| `npx cap doctor ios` | **BLOCKED** | `[error] Xcode is not installed` (run under Node 22) |

### CocoaPods

| Prerequisite | Status | Evidence |
|--------------|--------|----------|
| CocoaPods required? | **PASS** (not required) | No `Podfile` under `ios/`; Capacitor **8 SPM** via `ios/App/CapApp-SPM/` |
| `pod` CLI | **N/A** | Not installed; not needed for default Cap 8 SPM flow |

`project.pbxproj` still contains `OTHER_SWIFT_FLAGS` with `COCOAPODS` — legacy flag; no Pods target in tree.

---

## 3. iOS project prerequisites (repository)

| Prerequisite | Status | Evidence |
|--------------|--------|----------|
| Workspace / project | **PASS** | `ios/App/App.xcodeproj`, scheme `App.xcscheme` |
| Capacitor iOS platform (npm) | **PASS** | `@capacitor/ios@8.5.2` |
| SPM wrapper | **PASS** | `ios/App/CapApp-SPM/Package.swift` → `capacitor-swift-pm` **exact 8.5.2** |
| `Package.resolved` | **PASS** | Single pin: `capacitor-swift-pm@8.5.2` |
| Aparajita plugins in SPM | **INCOMPLETE** | Not in `Package.swift` yet — expected until `cap sync ios` |
| `NSFaceIDUsageDescription` | **PASS** | `ios/App/App/Info.plist` — biometric copy present |
| Biometric npm plugin | **PASS** | `@aparajita/capacitor-biometric-auth@10.0.0` (iOS 15+ in plugin `Package.swift`) |
| Secure storage npm plugin | **PASS** | `@aparajita/capacitor-secure-storage@8.0.1` |
| Peer compatibility | **PASS** | Plugins declare Capacitor **≥ 8.0.0**; core **8.5.2** |
| Deployment target | **PASS** | `IPHONEOS_DEPLOYMENT_TARGET = 15.0` in `project.pbxproj`; SPM platforms iOS **15** |
| Bundle ID | **PASS** | `com.digitalmusicdatabase.app` |
| Custom native code | **PASS** (low sync risk) | `AppDelegate.swift`, `SceneDelegate.swift` — standard Capacitor; no custom biometric native code |
| `npm run verify:capacitor-ios` | **PASS** | 27/27 |
| Pre-sync generated assets | **INCOMPLETE** (expected) | `ios/App/App/public` **missing**; `capacitor.config.json` **missing** (listed in `ios/.gitignore`) |
| Xcode Cloud hook | **PASS** (documented) | `ios/App/ci_scripts/ci_post_clone.sh` runs `npm ci` + `npx cap sync ios` on macOS CI |

**Native customizations sync may touch:** committed **`ios/App/CapApp-SPM/Package.swift`** (CLI-managed header: do not hand-edit); **Face ID plist string** should remain (merge risk **low**).

**Signing:** `CODE_SIGN_STYLE = Automatic`; no `DEVELOPMENT_TEAM` in `project.pbxproj` — first Xcode open will require **Apple Developer team** selection (**INCOMPLETE** until owner configures in Xcode; not probed here).

---

## 4. Expected `npx cap sync ios` impact (plan only)

### Committed files likely to change (review in `git diff`)

| Path | Change |
|------|--------|
| `ios/App/CapApp-SPM/Package.swift` | Add local `.package(path: …)` entries for `@capacitor/app`, `@aparajita/capacitor-biometric-auth`, `@aparajita/capacitor-secure-storage`, and Capacitor plugin targets |
| `ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved` | New pins / revisions after Xcode resolves SPM |

`project.pbxproj` may remain unchanged when plugins are linked only through **CapApp-SPM** (Capacitor 8 pattern); still re-open project after sync to confirm.

### Generated / gitignored (local only; not in `git status` unless ignore rules change)

From `ios/.gitignore` and Capacitor conventions:

| Path | Role |
|------|------|
| `ios/App/App/capacitor.config.json` | Serialized `capacitor.config.ts` |
| `ios/App/App/config.xml` | Capacitor config (legacy bridge) |
| `ios/App/App/public/**` | Copy of `www/` (currently placeholder `index.html`) |
| `ios/capacitor-cordova-ios-plugins/` | Cordova compat plugins tree (if any) |

### Plugin metadata

| Artifact | Location |
|----------|----------|
| Capacitor plugin registry (iOS) | Typically embedded via native bridge + SPM products post-sync (no root `capacitor.plugins.json` in repo today; Android gets JSON under assets on sync) |

### SPM registration (projected)

`Package.swift` should gain dependencies pointing at:

- `node_modules/@capacitor/app`
- `node_modules/@aparajita/capacitor-biometric-auth`
- `node_modules/@aparajita/capacitor-secure-storage`

Each plugin’s own `Package.swift` depends on `capacitor-swift-pm` **from 8.0.0** — compatible with pinned **8.5.2**.

### Signing / deployment-target risks

| Risk | Severity | Note |
|------|----------|------|
| Deployment target < plugin minimum | **Low** | All at **iOS 15** |
| SPM resolve / network | **Medium** | Requires Mac + Xcode fetch |
| Automatic signing / team | **Medium** | Owner must select team for device Face ID QA |
| Face ID on Simulator | **High** for QA plan | **Simulator does not replace** device Face ID enrollment testing |
| `server.url` remote mode | **Low** | Sync does not change `capacitor.config.ts`; WebView loads **Production** `eccc4fa` JS |

### Safe review / revert (without touching unrelated WIP)

1. Before sync: note `git status` (preserve **34** WIP lines).
2. After sync on Mac: `git diff -- ios/App/CapApp-SPM/Package.swift ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved ios/App/App.xcodeproj/project.pbxproj`
3. Revert **only** committed sync deltas:  
   `git checkout -- ios/App/CapApp-SPM/Package.swift` (and `Package.resolved` / `pbxproj` if changed).
4. Remove **gitignored** sync outputs without affecting tracked WIP: delete `ios/App/App/public`, `ios/App/App/capacitor.config.json`, `ios/App/App/config.xml`, `ios/capacitor-cordova-ios-plugins` if created.
5. **Do not** `git checkout --` repo root or modified WIP paths.

Unrelated WIP (`app/api/upload-audio`, etc.) stays untouched if sync is scoped to `ios/` + `npx cap sync ios` only.

---

## 5. Prerequisite checklist (summary)

| # | Prerequisite | Status |
|---|----------------|--------|
| 1 | Repo @ `eccc4fa` on `main` | **PASS** |
| 2 | WIP preserved | **PASS** (34 lines; none committed) |
| 3 | Production @ `eccc4fa` on `www` | **PASS** (8W.10) |
| 4 | macOS host | **BLOCKED** on this worker |
| 5 | Node ≥ 22 active | **INCOMPLETE** (22 available, 20 default) |
| 6 | Xcode + license + simulators | **BLOCKED** on this worker |
| 7 | Capacitor CLI 8.5.2 | **PASS** with Node 22 |
| 8 | iOS SPM / Face ID / npm plugins | **PASS** / **INCOMPLETE** wiring |
| 9 | CocoaPods | **PASS** (not required) |
| 10 | Apple signing team configured | **INCOMPLETE** (owner/Xcode) |
| 11 | Physical device for Face ID QA | **INCOMPLETE** (post-sync) |

---

## 6. Prohibitions honored

No sync, update, build, archive, sign, dependency install, native/config edits, commit, push, deploy, or Production data access.

---

## 7. Ready for authorized iOS-only sync?

| Environment | Ready? |
|-------------|--------|
| **This Linux worker (`Icon-MacBookPro`)** | **No** — **BLOCKED** (no macOS / Xcode). |
| **Equipped Mac (owner)** | **Conditionally yes** if: macOS with **Xcode 15+** installed, **`nvm use 22`** (or default Node 22), `npm ci` already done, explicit **authorization** to run `npx cap sync ios`, and plan for **device** Face ID QA after SPM resolve in Xcode. |

**Next safest action (not executed):** On a **real Mac**, activate Node **22**, confirm `xcodebuild -version` and license, run **authorized** `npx cap sync ios`, open `ios/App/App.xcodeproj`, resolve SPM, select signing team, build to a **physical** device, then password-login → enroll biometric on Production URL — without committing native output until reviewed.