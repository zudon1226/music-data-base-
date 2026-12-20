/**
 * Android release bundle pipeline helpers (10S.37 / 10S.38).
 * No secrets logged.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

export const EXPECTED_APPLICATION_ID = "com.digitalmusicdatabase.app";
export const STAGING_DEBUG_APPLICATION_ID_SUFFIX = ".staging";
export const EXPECTED_VERSION_NAME = "1.0.0";
export const EXPECTED_VERSION_CODE = 1;
export const PRODUCTION_CAPACITOR_HOST = "https://www.digitalmusicdatabase.com";

export const UPLOAD_SIGNING_ENV_KEYS = [
    "MDB_ANDROID_UPLOAD_KEYSTORE_PATH",
    "MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD",
    "MDB_ANDROID_UPLOAD_KEY_ALIAS",
];
/** Every variable mdb-release-signing.gradle reads; stripped from Gradle in validation mode. */
export const ALL_UPLOAD_SIGNING_ENV_KEYS = [...UPLOAD_SIGNING_ENV_KEYS, "MDB_ANDROID_UPLOAD_KEY_PASSWORD"];

/** Gitignored files produced by `npx cap sync android`; Gradle cannot configure without them. */
export const CAPACITOR_ANDROID_SCAFFOLD_FILES = [
    "android/capacitor-cordova-android-plugins/cordova.variables.gradle",
    "android/app/src/main/assets/capacitor.config.json",
    "android/app/src/main/assets/capacitor.plugins.json",
    "android/app/src/main/assets/public/index.html",
];

/** Native Capacitor plugins the Android app must register (declared in package.json). */
export const EXPECTED_NATIVE_ANDROID_PLUGINS = [
    "@aparajita/capacitor-biometric-auth",
    "@aparajita/capacitor-secure-storage",
    "@capacitor/app",
];

/** Relative to repo root */
export const RELEASE_AAB_REL_PATH = "android/app/build/outputs/bundle/release/app-release.aab";
export const CAPACITOR_MIN_NODE_MAJOR = 22;
/** From android/variables.gradle — host qualification targets */
export const REQUIRED_ANDROID_PLATFORM = "android-36";
export const REQUIRED_BUILD_TOOLS_VERSION = "35.0.0";
export const REQUIRED_COMPILE_SDK = 36;
export const EXPECTED_GRADLE_WRAPPER_VERSION = "8.14.3";
export const ANDROID_SDK_LICENSE_FILENAME = "android-sdk-license";

/**
 * Keystore path must be absolute and outside repo clone (never commit keys).
 * @param {string} keystorePath
 * @param {string} [repoRoot]
 */
export function assessUploadKeystorePathSafety(keystorePath, repoRoot = "") {
    const p = String(keystorePath || "").trim();
    if (!p) return { ok: false, reason: "empty" };
    if (/[\0\r\n]/.test(p)) return { ok: false, reason: "invalid_chars" };
    if (!p.startsWith("/")) return { ok: false, reason: "must_be_absolute_path" };
    if (repoRoot) {
        const repo = resolve(repoRoot);
        const resolved = resolve(p);
        if (resolved === repo || resolved.startsWith(`${repo}/`)) {
            return { ok: false, reason: "keystore_must_not_live_inside_repo_clone" };
        }
    }
    if (!existsSync(p)) return { ok: false, reason: "path_not_found" };
    try {
        if (!statSync(p).isFile()) return { ok: false, reason: "not_a_file" };
    } catch {
        return { ok: false, reason: "stat_failed" };
    }
    return { ok: true, reason: "ok" };
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ repoRoot?: string }} [options]
 */
export function assessUploadSigningEnv(env, options = {}) {
    const path = String(env.MDB_ANDROID_UPLOAD_KEYSTORE_PATH || "").trim();
    const storePass = String(env.MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD || "");
    const alias = String(env.MDB_ANDROID_UPLOAD_KEY_ALIAS || "").trim();
    const keyPass = String(env.MDB_ANDROID_UPLOAD_KEY_PASSWORD || storePass);
    const missing = [];
    if (!path) missing.push("MDB_ANDROID_UPLOAD_KEYSTORE_PATH");
    if (!storePass) missing.push("MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD");
    if (!alias) missing.push("MDB_ANDROID_UPLOAD_KEY_ALIAS");
    let pathSafety = { ok: false, reason: "not_checked" };
    if (path) {
        pathSafety = assessUploadKeystorePathSafety(path, options.repoRoot || "");
    }
    const ready = missing.length === 0 && pathSafety.ok && Boolean(keyPass);
    return {
        ready,
        missing,
        pathExists: pathSafety.reason === "ok" || pathSafety.reason === "path_not_found",
        pathSafety,
        mode: ready ? "play-upload-signed" : "signing-incomplete",
    };
}

/**
 * @param {{ spawnImpl?: typeof spawnSync }} [options]
 */
export function assessJdkAvailable(options = {}) {
    const spawnImpl = options.spawnImpl || spawnSync;
    const javaHome = String(process.env.JAVA_HOME || "").trim();
    const run = spawnImpl("java", ["-version"], { encoding: "utf8" });
    const combined = `${run.stderr || ""}${run.stdout || ""}`;
    const javaRunnable = combined.includes("version");
    const javaHomeSet = Boolean(javaHome);
    const javaHomeDirValid =
        javaHomeSet && existsSync(javaHome) && existsSync(join(javaHome, "bin", "java"));
    const ok = javaRunnable;
    return {
        ok,
        javaRunnable,
        javaHomeSet,
        javaHomeDirValid,
        javaHome: javaHome || "(unset)",
        detail: ok
            ? combined.split("\n").find((l) => l.includes("version"))?.trim() || "java ok"
            : "java not found",
        envDetail: !javaHomeSet
            ? "JAVA_HOME unset (java may still run from PATH)"
            : javaHomeDirValid
              ? "JAVA_HOME points at JDK"
              : "JAVA_HOME set but bin/java missing",
    };
}

/**
 * SDK license acceptance state only (not legal advice).
 * @param {string} sdkRoot
 */
export function assessSdkLicenseState(sdkRoot) {
    if (!sdkRoot || !existsSync(sdkRoot)) {
        return {
            ok: false,
            licensesDirExists: false,
            androidSdkLicenseFile: false,
            detail: "sdk_root_missing",
        };
    }
    const licensesDir = join(sdkRoot, "licenses");
    const licenseFile = join(licensesDir, ANDROID_SDK_LICENSE_FILENAME);
    const licensesDirExists = existsSync(licensesDir);
    const androidSdkLicenseFile = existsSync(licenseFile);
    const ok = androidSdkLicenseFile;
    return {
        ok,
        licensesDirExists,
        androidSdkLicenseFile,
        detail: ok
            ? `${ANDROID_SDK_LICENSE_FILENAME} present`
            : licensesDirExists
              ? "licenses directory exists but android-sdk-license missing"
              : "no licenses directory — owner must run sdkmanager --licenses",
    };
}

/**
 * Host SDK layout vs MDB Android project requirements.
 * @param {Record<string, string | undefined>} [env]
 */
export function assessAndroidSdkHostQualification(env = process.env) {
    const sdkRoot = String(env.ANDROID_HOME || env.ANDROID_SDK_ROOT || "").trim();
    const envConfigured = Boolean(sdkRoot);
    const sdkRootExists = envConfigured && existsSync(sdkRoot);

    const platformDir = sdkRootExists
        ? join(sdkRoot, "platforms", REQUIRED_ANDROID_PLATFORM)
        : "";
    const buildToolsDir = sdkRootExists
        ? join(sdkRoot, "build-tools", REQUIRED_BUILD_TOOLS_VERSION)
        : "";
    const adbPath = sdkRootExists ? join(sdkRoot, "platform-tools", "adb") : "";
    const sdkmanagerPath = sdkRootExists
        ? join(sdkRoot, "cmdline-tools", "latest", "bin", "sdkmanager")
        : "";

    const platformOk = Boolean(platformDir && existsSync(platformDir));
    const buildToolsOk = Boolean(buildToolsDir && existsSync(buildToolsDir));
    const platformToolsOk = Boolean(adbPath && existsSync(adbPath));
    const cmdlineToolsOk = Boolean(sdkmanagerPath && existsSync(sdkmanagerPath));
    const licenses = sdkRootExists
        ? assessSdkLicenseState(sdkRoot)
        : assessSdkLicenseState("");

    /** @type {string[]} */
    const blockers = [];
    if (!envConfigured) blockers.push("ANDROID_HOME_AND_ANDROID_SDK_ROOT_UNSET");
    else if (!sdkRootExists) blockers.push("SDK_ROOT_PATH_NOT_FOUND");
    if (sdkRootExists && !cmdlineToolsOk) blockers.push("CMDLINE_TOOLS_LATEST_MISSING");
    if (sdkRootExists && !platformToolsOk) blockers.push("PLATFORM_TOOLS_OR_ADB_MISSING");
    if (sdkRootExists && !platformOk) blockers.push(`PLATFORM_${REQUIRED_ANDROID_PLATFORM}_MISSING`);
    if (sdkRootExists && !buildToolsOk) {
        blockers.push(`BUILD_TOOLS_${REQUIRED_BUILD_TOOLS_VERSION}_MISSING`);
    }
    if (sdkRootExists && !licenses.ok) blockers.push("SDK_LICENSE_NOT_RECORDED");

    const componentsOk = platformOk && buildToolsOk && platformToolsOk && cmdlineToolsOk;
    const ok = sdkRootExists && componentsOk;

    return {
        ok,
        sdkRoot: sdkRoot || "(unset)",
        envConfigured,
        sdkRootExists,
        platformOk,
        buildToolsOk,
        platformToolsOk,
        cmdlineToolsOk,
        licenses,
        blockers,
        nativeCompileReady: ok,
        detail: ok
            ? "required SDK components present"
            : blockers.length
              ? blockers.join(",")
              : "incomplete SDK installation",
    };
}

/**
 * @param {Record<string, string | undefined>} [env]
 */
export function assessAndroidSdkAvailable(env = process.env) {
    const q = assessAndroidSdkHostQualification(env);
    return {
        ok: q.ok,
        sdkRoot: q.sdkRoot,
        detail: q.detail,
        qualification: q,
    };
}

export function assessNodeForCapacitorSync() {
    const version = process.version;
    const major = Number(version.slice(1).split(".")[0]);
    return {
        ok: major >= CAPACITOR_MIN_NODE_MAJOR,
        major,
        version,
        required: `>=${CAPACITOR_MIN_NODE_MAJOR}`,
    };
}

/**
 * @param {string} repoRoot
 * @param {Record<string, string | undefined>} [env]
 * @param {{ spawnImpl?: typeof spawnSync }} [options]
 */
export function assessAndroidBuildPrerequisites(repoRoot, env = process.env, options = {}) {
    const spawnImpl = options.spawnImpl || spawnSync;
    const gradleWrapper = existsSync(join(repoRoot, "android/gradlew"));
    const androidProject = existsSync(join(repoRoot, "android/app/build.gradle"));
    const capacitorConfig = existsSync(join(repoRoot, "capacitor.config.ts"));
    const node = assessNodeForCapacitorSync();
    const jdk = assessJdkAvailable({ spawnImpl });
    const sdk = assessAndroidSdkAvailable(env);
    const sdkHost = sdk.qualification || assessAndroidSdkHostQualification(env);
    const signing = assessUploadSigningEnv(env, { repoRoot });
    const gradleReady = gradleWrapper && androidProject;
    const nativeBuildReady = gradleReady && jdk.ok && sdk.ok;
    return {
        node,
        jdk,
        sdk,
        sdkHost,
        gradleWrapper,
        androidProject,
        capacitorConfig,
        signing,
        nativeBuildReady,
        capSyncReady: node.ok && capacitorConfig && gradleReady,
    };
}

/**
 * @param {ReturnType<typeof assessAndroidBuildPrerequisites>} prereq
 */
export function resolveAndroidBuildModes(prereq) {
    /** @type {string[]} */
    const available = [];
    if (prereq.nativeBuildReady) {
        available.push("validation-bundle");
    }
    if (prereq.nativeBuildReady && prereq.signing.ready) {
        available.push("signed-bundle");
    }
    if (prereq.capSyncReady) {
        available.push("cap-sync-android");
    }
    if (prereq.nativeBuildReady && prereq.signing.ready && prereq.capSyncReady) {
        available.push("signed-bundle-with-cap-sync");
    }
    return available;
}

/**
 * @param {string} repoRoot
 */
/**
 * @param {string} repoRoot
 */
export function assessCapacitorAndroidScaffold(repoRoot) {
    const missing = CAPACITOR_ANDROID_SCAFFOLD_FILES.filter((rel) => !existsSync(join(repoRoot, rel)));
    return { ok: missing.length === 0, missing };
}

/**
 * Gradle project name Capacitor derives from an npm package name.
 * @param {string} pkgName
 */
export function capacitorGradleProjectName(pkgName) {
    return String(pkgName).replace(/^@/, "").replace(/\//g, "-");
}

function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Confirms each expected native plugin is declared in package.json and registered in the
 * Capacitor-generated Gradle files (settings include + projectDir, app implementation).
 * @param {string} repoRoot
 * @param {string[]} [expected]
 */
export function assessCapacitorPluginRegistration(repoRoot, expected = EXPECTED_NATIVE_ANDROID_PLUGINS) {
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
    const settingsPath = join(repoRoot, "android/capacitor.settings.gradle");
    const buildPath = join(repoRoot, "android/app/capacitor.build.gradle");
    const settings = existsSync(settingsPath) ? readFileSync(settingsPath, "utf8") : "";
    const build = existsSync(buildPath) ? readFileSync(buildPath, "utf8") : "";
    const issues = [];
    const plugins = expected.map((name) => {
        const project = capacitorGradleProjectName(name);
        const quoted = escapeRegExp(`':${project}'`);
        const declared = Boolean(pkg.dependencies?.[name]);
        const included = new RegExp(`^\\s*include\\s+${quoted}\\s*$`, "m").test(settings);
        const projectDirOk = new RegExp(
            `^\\s*project\\(${quoted}\\)\\.projectDir\\s*=\\s*new File\\('\\.\\./node_modules/${escapeRegExp(name)}/android'\\)`,
            "m",
        ).test(settings);
        const implemented = new RegExp(`^\\s*implementation\\s+project\\(${quoted}\\)`, "m").test(build);
        if (!declared) issues.push(`${name} not in package.json dependencies`);
        if (!included) issues.push(`${project} not included in capacitor.settings.gradle`);
        if (!projectDirOk) issues.push(`${project} projectDir not node_modules/${name}/android`);
        if (!implemented) issues.push(`${project} not an implementation dependency in capacitor.build.gradle`);
        return { name, project, declared, included, projectDirOk, implemented };
    });
    return { ok: issues.length === 0, plugins, issues };
}

export const GENERATED_CAPACITOR_CONFIG_REL = "android/app/src/main/assets/capacitor.config.json";
export const GENERATED_PLUGIN_MANIFEST_REL = "android/capacitor-cordova-android-plugins/src/main/AndroidManifest.xml";

/**
 * The generated (gitignored) Capacitor config is what Gradle packages. `cap run --live-reload`
 * rewrites it to a dev server, so release builds must confirm it matches the committed
 * Production URL with cleartext off before Gradle runs.
 * @param {string} repoRoot
 */
export function assessGeneratedCapacitorReleaseConfig(repoRoot) {
    const issues = [];
    const committed = readFileSync(join(repoRoot, "capacitor.config.ts"), "utf8").match(/\burl:\s*["']([^"']+)["']/)?.[1] || "";
    if (committed !== PRODUCTION_CAPACITOR_HOST) issues.push(`committed capacitor.config.ts server.url is not ${PRODUCTION_CAPACITOR_HOST}`);

    const configPath = join(repoRoot, GENERATED_CAPACITOR_CONFIG_REL);
    let server = null;
    if (!existsSync(configPath)) {
        issues.push(`${GENERATED_CAPACITOR_CONFIG_REL} missing`);
    } else {
        try {
            server = JSON.parse(readFileSync(configPath, "utf8")).server || {};
        }
        catch {
            issues.push(`${GENERATED_CAPACITOR_CONFIG_REL} is not valid JSON`);
        }
    }
    const url = String(server?.url || "");
    if (server) {
        if (url !== PRODUCTION_CAPACITOR_HOST) {
            const kind = /localhost|127\.0\.0\.1|0\.0\.0\.0|10\.0\.2\.2|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\b10\.\d/.test(url)
                ? "local/dev server"
                : /supabase\.co|vercel\.app|staging|preview/.test(url) ? "staging/preview host" : "unexpected host";
            issues.push(`generated server.url is a ${kind}, not the committed Production URL`);
        }
        if (server.cleartext === true) issues.push("generated config enables cleartext");
    }
    const manifestPath = join(repoRoot, GENERATED_PLUGIN_MANIFEST_REL);
    if (existsSync(manifestPath) && /usesCleartextTraffic\s*=\s*"true"/.test(readFileSync(manifestPath, "utf8"))) {
        issues.push("generated plugin manifest enables usesCleartextTraffic");
    }
    return { ok: issues.length === 0, url, issues };
}

/**
 * Environment for the Gradle child process. Validation builds never see upload-signing
 * variables, so mdb-release-signing.gradle cannot attach a signing config.
 * @param {Record<string, string | undefined>} env
 * @param {{ validationOnly: boolean }} options
 */
export function buildGradleChildEnv(env, { validationOnly }) {
    const child = { ...env };
    if (validationOnly) {
        for (const key of ALL_UPLOAD_SIGNING_ENV_KEYS) delete child[key];
    }
    return child;
}

/**
 * Orchestrates the release bundle build. Order: signing gate, native prerequisites,
 * Capacitor sync (or a guarded skip), plugin registration check, generated release config
 * check, Gradle, AAB check.
 * @param {{
 *   repoRoot: string,
 *   env: Record<string, string | undefined>,
 *   validationOnly: boolean,
 *   skipCapSync: boolean,
 *   prereq: ReturnType<typeof assessAndroidBuildPrerequisites>,
 *   spawnImpl?: typeof spawnSync,
 *   assessAab?: (repoRoot: string) => ReturnType<typeof assessLocalAabArtifact>,
 *   log?: (line: string) => void,
 *   logError?: (line: string) => void,
 * }} options
 * @returns {{ exitCode: number, steps: string[] }}
 */
export function runAndroidBundleBuild(options) {
    const {
        repoRoot,
        env,
        validationOnly,
        skipCapSync,
        prereq,
        spawnImpl = spawnSync,
        assessAab = assessLocalAabArtifact,
        log = console.log,
        logError = console.error,
    } = options;
    /** @type {string[]} */
    const steps = [];
    const done = (exitCode) => ({ exitCode, steps });
    const signing = assessUploadSigningEnv(env, { repoRoot });
    const modes = resolveAndroidBuildModes(prereq);

    if (!validationOnly && !signing.ready) {
        logError("PLAY_UPLOAD_SIGNED_BUILD=BLOCKED");
        logError("Upload signing environment is incomplete or keystore path invalid.");
        if (signing.missing.length) logError(`Missing env: ${signing.missing.join(", ")}`);
        if (signing.missing.length === 0 && signing.pathSafety && !signing.pathSafety.ok) {
            logError(`Keystore path rejected: ${signing.pathSafety.reason}`);
        }
        logError(`Available modes on this host: ${modes.length ? modes.join(", ") : "none"}`);
        logError("\nFor unsigned local AAB structure check only (NOT Play-submission-ready):");
        logError("  npm run build:android:bundle:validation");
        return done(2);
    }

    log(
        validationOnly
            ? "BUILD_MODE=validation-only (unsigned — NOT Play-submission-ready)"
            : "BUILD_MODE=play-upload-signed (upload key via environment)",
    );

    if (!prereq.nativeBuildReady) {
        logError("NATIVE_BUILD=BLOCKED");
        if (!prereq.jdk.ok) logError("- Install JDK 21 and ensure java runs on PATH");
        if (prereq.jdk.ok && !prereq.jdk.javaHomeSet) logError(`- JAVA_HOME unset (${prereq.jdk.envDetail})`);
        if (prereq.sdkHost?.blockers?.length) {
            for (const b of prereq.sdkHost.blockers) logError(`- SDK: ${b}`);
        } else if (!prereq.sdk.ok) {
            logError("- Install Android SDK; set ANDROID_HOME or ANDROID_SDK_ROOT");
        }
        if (!prereq.gradleWrapper) logError("- android/gradlew missing");
        return done(3);
    }

    if (!validationOnly && !modes.includes("signed-bundle") && !modes.includes("signed-bundle-with-cap-sync")) {
        logError("SIGNED_BUILD=BLOCKED — prerequisites or signing incomplete");
        return done(2);
    }

    const gradlew = join(repoRoot, "android/gradlew");
    if (!existsSync(gradlew)) {
        logError("android/gradlew missing");
        return done(1);
    }

    if (skipCapSync) {
        const scaffold = assessCapacitorAndroidScaffold(repoRoot);
        if (!scaffold.ok) {
            logError("CAP_SYNC=SKIP_REFUSED — generated Capacitor files missing (fresh clone?)");
            for (const rel of scaffold.missing) logError(`- missing ${rel}`);
            logError("Re-run without --skip-cap-sync so Capacitor sync generates them.");
            return done(5);
        }
        log("CAP_SYNC=skipped (--skip-cap-sync; existing generated files reused)");
    } else {
        if (!prereq.capSyncReady) {
            logError("CAP_SYNC=BLOCKED");
            logError(`Node ${prereq.node.version} — Capacitor sync requires Node ${prereq.node.required}`);
            return done(4);
        }
        steps.push("cap-sync");
        const cap = spawnImpl("npx", ["cap", "sync", "android"], { cwd: repoRoot, stdio: "inherit", shell: false });
        if (cap.error || cap.status !== 0) {
            logError(`CAP_SYNC=FAILED (exit ${cap.status ?? "unknown"}${cap.error ? `, ${cap.error.message}` : ""})`);
            logError("Gradle not started.");
            return done(typeof cap.status === "number" && cap.status !== 0 ? cap.status : 1);
        }
        const scaffold = assessCapacitorAndroidScaffold(repoRoot);
        if (!scaffold.ok) {
            logError(`CAP_SYNC=INCOMPLETE — still missing: ${scaffold.missing.join(", ")}`);
            return done(5);
        }
        log("CAP_SYNC=ok");
    }

    const plugins = assessCapacitorPluginRegistration(repoRoot);
    if (!plugins.ok) {
        logError("PLUGIN_REGISTRATION=FAIL");
        for (const issue of plugins.issues) logError(`- ${issue}`);
        return done(6);
    }
    log(`PLUGIN_REGISTRATION=ok (${plugins.plugins.map((p) => p.project).join(", ")})`);

    const releaseConfig = assessGeneratedCapacitorReleaseConfig(repoRoot);
    if (!releaseConfig.ok) {
        logError("RELEASE_CAPACITOR_CONFIG=FAIL — Gradle not started.");
        for (const issue of releaseConfig.issues) logError(`- ${issue}`);
        logError("Re-run without --skip-cap-sync so Capacitor regenerates the config from capacitor.config.ts.");
        return done(7);
    }
    log(`RELEASE_CAPACITOR_CONFIG=ok (${releaseConfig.url}, cleartext off)`);

    if (validationOnly) log("GRADLE_SIGNING_ENV=stripped (validation mode)");
    steps.push("gradle");
    const bundle = spawnImpl("bash", [gradlew, "bundleRelease"], {
        cwd: join(repoRoot, "android"),
        stdio: "inherit",
        env: buildGradleChildEnv(env, { validationOnly }),
    });
    if (bundle.error || bundle.status !== 0) {
        if (bundle.error) logError(`gradlew spawn error: ${bundle.error.message}`);
        logError(`gradlew bundleRelease failed (exit ${bundle.status ?? "unknown"})`);
        return done(typeof bundle.status === "number" && bundle.status !== 0 ? bundle.status : 1);
    }

    const aab = assessAab(repoRoot);
    if (!aab.ok) {
        logError(`AAB verification failed: ${aab.detail}`);
        return done(1);
    }
    log(`AAB_PATH=${RELEASE_AAB_REL_PATH}`);
    log(`AAB_BYTES=${aab.bytes}`);
    log(`AAB_ZIP_SHAPE=${aab.zipShape?.ok ? "pass" : "fail"}`);
    log(`AAB_BUNDLETOOL=${aab.bundletool?.ran ? (aab.bundletool.ok ? "pass" : "fail") : "not_run"}`);
    log(`AAB_SIGNED=${validationOnly ? "no (validation-only)" : "upload-key-via-env"}`);
    log(`PLAY_SUBMISSION_READY=${validationOnly ? "no" : "owner-must-upload-to-console"}`);
    return done(0);
}

/**
 * @param {string} repoRoot
 */
export function readGradleWrapperVersion(repoRoot) {
    const propsPath = join(repoRoot, "android/gradle/wrapper/gradle-wrapper.properties");
    if (!existsSync(propsPath)) return { ok: false, version: "", detail: "gradle-wrapper.properties missing" };
    const text = readFileSync(propsPath, "utf8");
    const match = text.match(/distributionUrl=.*gradle-([\d.]+)-/);
    const version = match?.[1] || "";
    const ok = version === EXPECTED_GRADLE_WRAPPER_VERSION;
    return {
        ok,
        version,
        expected: EXPECTED_GRADLE_WRAPPER_VERSION,
        detail: ok ? `gradle-${version}` : `expected ${EXPECTED_GRADLE_WRAPPER_VERSION} got ${version || "unknown"}`,
    };
}

export function formatPrerequisiteReport(repoRoot, env = process.env) {
    const prereq = assessAndroidBuildPrerequisites(repoRoot, env);
    const modes = resolveAndroidBuildModes(prereq);
    return {
        prereq,
        modes,
        lines: [
            `node=${prereq.node.version} cap_sync_ok=${prereq.capSyncReady} (requires Node ${prereq.node.required})`,
            `jdk_ok=${prereq.jdk.ok} JAVA_HOME=${prereq.jdk.javaHome} jdk_env=${prereq.jdk.envDetail}`,
            `android_sdk_env_ok=${prereq.sdkHost.envConfigured && prereq.sdkHost.sdkRootExists} sdk_root=${prereq.sdk.sdkRoot}`,
            `sdk_licenses_ok=${prereq.sdkHost.licenses.ok} (${prereq.sdkHost.licenses.detail})`,
            `sdk_platform_${REQUIRED_ANDROID_PLATFORM}_ok=${prereq.sdkHost.platformOk}`,
            `sdk_build_tools_${REQUIRED_BUILD_TOOLS_VERSION}_ok=${prereq.sdkHost.buildToolsOk}`,
            `sdk_platform_tools_ok=${prereq.sdkHost.platformToolsOk}`,
            `android_sdk_ok=${prereq.sdk.ok} (${prereq.sdk.detail})`,
            `gradle_wrapper=${prereq.gradleWrapper} android_app=${prereq.androidProject}`,
            `upload_signing_ready=${prereq.signing.ready}`,
            `native_bundle_build_ok=${prereq.nativeBuildReady}`,
            `available_modes=${modes.length ? modes.join(",") : "none"}`,
        ],
    };
}

/**
 * @param {string} repoRoot
 */
export function parseAuthoritativeAndroidVersion(repoRoot) {
    const gradle = readFileSync(join(repoRoot, "android/app/build.gradle"), "utf8");
    const cap = readFileSync(join(repoRoot, "capacitor.config.ts"), "utf8");
    const appIdMatch = gradle.match(/applicationId\s+"([^"]+)"/);
    const versionNameMatch = gradle.match(/versionName\s+"([^"]+)"/);
    const versionCodeMatch = gradle.match(/versionCode\s+(\d+)/);
    const capAppIdMatch = cap.match(/appId:\s*"([^"]+)"/);
    return {
        applicationId: appIdMatch?.[1] || "",
        versionName: versionNameMatch?.[1] || "",
        versionCode: versionCodeMatch ? Number(versionCodeMatch[1]) : 0,
        capacitorAppId: capAppIdMatch?.[1] || "",
    };
}

/**
 * @param {string} repoRoot
 */
export function assessAndroidVersionConsistency(repoRoot) {
    const parsed = parseAuthoritativeAndroidVersion(repoRoot);
    const issues = [];
    if (parsed.applicationId !== EXPECTED_APPLICATION_ID) {
        issues.push(`applicationId=${parsed.applicationId}`);
    }
    if (parsed.capacitorAppId !== EXPECTED_APPLICATION_ID) {
        issues.push(`capacitor.appId=${parsed.capacitorAppId}`);
    }
    if (parsed.versionName !== EXPECTED_VERSION_NAME) {
        issues.push(`versionName=${parsed.versionName}`);
    }
    if (parsed.versionCode !== EXPECTED_VERSION_CODE) {
        issues.push(`versionCode=${parsed.versionCode}`);
    }
    return { ok: issues.length === 0, parsed, issues };
}

/**
 * @param {string} repoRoot
 */
export function assessReleaseGradleConfiguration(repoRoot) {
    const gradle = readFileSync(join(repoRoot, "android/app/build.gradle"), "utf8");
    const signingGradle = readFileSync(join(repoRoot, "android/app/mdb-release-signing.gradle"), "utf8");
    const issues = [];
    if (!gradle.includes("apply from: 'mdb-release-signing.gradle'")) {
        issues.push("mdb-release-signing.gradle not applied");
    }
    if (gradle.includes('storePassword "') || gradle.includes("storePassword '")) {
        issues.push("hardcoded storePassword in build.gradle");
    }
    if (!signingGradle.includes("MDB_ANDROID_UPLOAD_KEYSTORE_PATH")) {
        issues.push("signing gradle missing env key names");
    }
    if (!gradle.includes("debuggable false") || !gradle.includes('release {')) {
        issues.push("release buildType not clearly non-debuggable");
    }
    if (/release\s*\{[\s\S]*?signingConfig\s+signingConfigs\.debug/.test(gradle)) {
        issues.push("release buildType uses debug signingConfig");
    }
    if (signingGradle.includes("signingConfigs.debug")) {
        issues.push("mdb-release-signing references debug signing");
    }
    issues.push(...assessApplicationIdSuffixPlacement(gradle).issues);
    return { ok: issues.length === 0, issues };
}

/**
 * @param {string} gradle
 * @param {string} name
 */
function extractGradleBlock(gradle, name) {
    const match = new RegExp(`(^|\\s)${name}\\s*\\{`).exec(gradle);
    if (!match) return null;
    const start = match.index + match[0].length;
    let depth = 1;
    for (let i = start; i < gradle.length; i += 1) {
        if (gradle[i] === "{") depth += 1;
        else if (gradle[i] === "}" && (depth -= 1) === 0) return gradle.slice(start, i);
    }
    return null;
}

/**
 * The debug build installs side by side with the Play build as `<appId>.staging`;
 * release and defaultConfig must never carry an application ID suffix.
 * @param {string} gradle
 */
export function assessApplicationIdSuffixPlacement(gradle) {
    const issues = [];
    const debugBlock = extractGradleBlock(gradle, "debug") ?? "";
    const suffixPattern = /applicationIdSuffix\s+["']([^"']*)["']/g;
    const allSuffixes = [...gradle.matchAll(suffixPattern)];
    const debugSuffixes = [...debugBlock.matchAll(suffixPattern)];
    if (allSuffixes.length !== debugSuffixes.length || /applicationIdSuffix\s*=/.test(gradle)) {
        issues.push("applicationIdSuffix outside the debug buildType");
    }
    if (debugSuffixes.length !== 1 || debugSuffixes[0][1] !== STAGING_DEBUG_APPLICATION_ID_SUFFIX) {
        issues.push(`debug buildType must set applicationIdSuffix "${STAGING_DEBUG_APPLICATION_ID_SUFFIX}"`);
    }
    return { ok: issues.length === 0, issues };
}

/**
 * @param {string} repoRoot
 */
export function assessReleaseCapacitorServer(repoRoot) {
    const cap = readFileSync(join(repoRoot, "capacitor.config.ts"), "utf8");
    const localhost = /localhost|127\.0\.0\.1/.test(cap);
    const production = cap.includes(PRODUCTION_CAPACITOR_HOST);
    return {
        ok: production && !localhost,
        production,
        localhost,
    };
}

/**
 * @param {Buffer} buffer
 */
export function assessAabZipStructure(buffer) {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
        return { ok: false, detail: "not_zip" };
    }
    const text = buffer.toString("latin1");
    if (!text.includes("BundleConfig.pb")) {
        return { ok: false, detail: "missing_BundleConfig.pb" };
    }
    const hasBaseModule =
        text.includes("base/manifest/") ||
        text.includes("base/dex/") ||
        text.includes("base/resources.pb");
    if (!hasBaseModule) {
        return { ok: false, detail: "missing_base_module_entries" };
    }
    return { ok: true, detail: "aab_bundle_shape" };
}

/**
 * Optional: bundletool validate when installed.
 * @param {string} aabPath
 * @param {{ spawnImpl?: typeof spawnSync }} [options]
 */
export function assessAabWithBundletool(aabPath, options = {}) {
    const spawnImpl = options.spawnImpl || spawnSync;
    const run = spawnImpl("bundletool", ["validate", "--bundle", aabPath], { encoding: "utf8" });
    if (run.error?.code === "ENOENT") {
        return { ran: false, ok: false, detail: "bundletool_not_installed" };
    }
    return {
        ran: true,
        ok: run.status === 0,
        detail: run.status === 0 ? "bundletool_validate_pass" : "bundletool_validate_fail",
    };
}

/**
 * @param {string} repoRoot
 */
export function assessLocalAabArtifact(repoRoot, options = {}) {
    const full = join(repoRoot, RELEASE_AAB_REL_PATH);
    if (!existsSync(full)) {
        return { ok: false, exists: false, detail: "aab_missing" };
    }
    const buf = readFileSync(full);
    const shape = assessAabZipStructure(buf);
    const bundletool = shape.ok
        ? assessAabWithBundletool(full, options)
        : { ran: false, ok: false, detail: "skipped_shape_fail" };
    const ok = shape.ok && buf.length > 1024 && (!bundletool.ran || bundletool.ok);
    return {
        ok,
        exists: true,
        bytes: buf.length,
        detail: bundletool.ran ? `${shape.detail};${bundletool.detail}` : shape.detail,
        zipShape: shape,
        bundletool,
    };
}