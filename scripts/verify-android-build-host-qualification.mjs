#!/usr/bin/env node
/**
 * Android build host qualification (10S.44).
 * Fails when required host toolchain or SDK layout is incomplete.
 * Does not install SDK packages or accept licenses.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
    assessAndroidBuildPrerequisites,
    assessAndroidSdkHostQualification,
    assessJdkAvailable,
    assessNodeForCapacitorSync,
    readGradleWrapperVersion,
    REQUIRED_ANDROID_PLATFORM,
    REQUIRED_BUILD_TOOLS_VERSION,
    REQUIRED_COMPILE_SDK,
} from "../lib/android-release-pipeline.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const results = [];

function record(name, ok, detail = "") {
    results.push({ name, ok: Boolean(ok), detail: String(detail || "") });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

const node = assessNodeForCapacitorSync();
record("Node for Capacitor sync", node.ok, `${node.version} (requires ${node.required})`);

const jdk = assessJdkAvailable();
record("JDK java runnable", jdk.javaRunnable, jdk.detail);
record("JAVA_HOME configured", jdk.javaHomeSet, jdk.envDetail);
if (jdk.javaHomeSet) {
    record("JAVA_HOME directory valid", jdk.javaHomeDirValid, jdk.javaHome);
}

const gradleWrapper = readGradleWrapperVersion(root);
record("Gradle wrapper version", gradleWrapper.ok, gradleWrapper.detail);
record("android/gradlew present", existsSync(join(root, "android/gradlew")));

const sdkQ = assessAndroidSdkHostQualification(process.env);
record("ANDROID_HOME or ANDROID_SDK_ROOT set", sdkQ.envConfigured, sdkQ.sdkRoot);
if (sdkQ.envConfigured) {
    record("SDK root directory exists", sdkQ.sdkRootExists, sdkQ.sdkRoot);
}
record("cmdline-tools/latest", sdkQ.cmdlineToolsOk);
record(`platforms/${REQUIRED_ANDROID_PLATFORM} (compileSdk ${REQUIRED_COMPILE_SDK})`, sdkQ.platformOk);
record(`build-tools/${REQUIRED_BUILD_TOOLS_VERSION}`, sdkQ.buildToolsOk);
record("platform-tools/adb", sdkQ.platformToolsOk);
record("SDK license file recorded", sdkQ.licenses.ok, sdkQ.licenses.detail);

const prereq = assessAndroidBuildPrerequisites(root, process.env);
record("native_bundle_build_ok", prereq.nativeBuildReady, prereq.nativeBuildReady ? "host can run bundleRelease" : "blocked");

if (prereq.nativeBuildReady) {
    const gradlew = join(root, "android/gradlew");
    const run = spawnSync("bash", [gradlew, "--version"], {
        cwd: join(root, "android"),
        encoding: "utf8",
        env: { ...process.env },
    });
    const combined = `${run.stdout || ""}${run.stderr || ""}`;
    const gradleRuns = run.status === 0 && combined.includes("Gradle");
    record("Gradle wrapper executes", gradleRuns, gradleRuns ? "gradlew --version" : `exit ${run.status}`);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nANDROID_BUILD_HOST_QUALIFICATION_FAILS=${failed}`);
console.log(`ANDROID_BUILD_HOST_QUALIFIED=${failed === 0 ? "yes" : "no"}`);
process.exit(failed ? 1 : 0);