/**
 * Android bundle build runner tests (10S.47): Capacitor sync ordering, guarded skip,
 * plugin registration, validation-mode signing isolation. No real sync or Gradle runs.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
    ALL_UPLOAD_SIGNING_ENV_KEYS,
    CAPACITOR_ANDROID_SCAFFOLD_FILES,
    EXPECTED_NATIVE_ANDROID_PLUGINS,
    GENERATED_CAPACITOR_CONFIG_REL,
    GENERATED_PLUGIN_MANIFEST_REL,
    PRODUCTION_CAPACITOR_HOST,
    assessCapacitorAndroidScaffold,
    assessCapacitorPluginRegistration,
    assessGeneratedCapacitorReleaseConfig,
    assessReleaseCapacitorServer,
    buildGradleChildEnv,
    capacitorGradleProjectName,
    runAndroidBundleBuild,
} from "./android-release-pipeline.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const REGISTERED_SETTINGS = [
    "include ':capacitor-android'",
    "project(':capacitor-android').projectDir = new File('../node_modules/@capacitor/android/capacitor')",
    ...EXPECTED_NATIVE_ANDROID_PLUGINS.flatMap((name) => {
        const project = capacitorGradleProjectName(name);
        return [
            `include ':${project}'`,
            `project(':${project}').projectDir = new File('../node_modules/${name}/android')`,
        ];
    }),
].join("\n");

const REGISTERED_BUILD = [
    "dependencies {",
    ...EXPECTED_NATIVE_ANDROID_PLUGINS.map((name) => `    implementation project(':${capacitorGradleProjectName(name)}')`),
    "}",
].join("\n");

/** Minimal repo layout: gradlew, package.json, Capacitor Gradle files; scaffold optional. */
function makeFakeRepo({ scaffold = false, settings = REGISTERED_SETTINGS, build = REGISTERED_BUILD } = {}) {
    const root = mkdtempSync(join(tmpdir(), "mdb-bundle-runner-"));
    mkdirSync(join(root, "android/app"), { recursive: true });
    writeFileSync(join(root, "android/gradlew"), "#!/bin/sh\n");
    writeFileSync(join(root, "android/capacitor.settings.gradle"), settings);
    writeFileSync(join(root, "android/app/capacitor.build.gradle"), build);
    const dependencies = Object.fromEntries(EXPECTED_NATIVE_ANDROID_PLUGINS.map((name) => [name, "1.0.0"]));
    writeFileSync(join(root, "package.json"), JSON.stringify({ dependencies }));
    writeFileSync(join(root, "capacitor.config.ts"), `const config = { server: { url: "${PRODUCTION_CAPACITOR_HOST}", cleartext: false } };\n`);
    if (scaffold) writeScaffold(root);
    return root;
}

function writeScaffold(root, server = { url: PRODUCTION_CAPACITOR_HOST, cleartext: false, androidScheme: "https" }) {
    for (const rel of CAPACITOR_ANDROID_SCAFFOLD_FILES) {
        mkdirSync(dirname(join(root, rel)), { recursive: true });
        writeFileSync(join(root, rel), rel === GENERATED_CAPACITOR_CONFIG_REL ? JSON.stringify({ appId: "x", server }) : "generated");
    }
}

function readyPrereq() {
    return {
        node: { ok: true, version: "v22.0.0", required: ">=22" },
        jdk: { ok: true, javaHomeSet: true, envDetail: "JAVA_HOME points at JDK" },
        sdk: { ok: true },
        sdkHost: { blockers: [] },
        gradleWrapper: true,
        nativeBuildReady: true,
        capSyncReady: true,
        signing: { ready: false },
    };
}

/**
 * @param {{ syncStatus?: number | null, syncError?: Error, syncWritesScaffold?: boolean, gradleStatus?: number }} [behavior]
 */
function fakeSpawn(root, behavior = {}) {
    const { syncStatus = 0, syncError, syncWritesScaffold = true, gradleStatus = 0 } = behavior;
    const calls = [];
    const impl = (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        if (cmd === "npx") {
            if (syncError) return { status: null, error: syncError };
            if (syncStatus === 0 && syncWritesScaffold) writeScaffold(root);
            return { status: syncStatus };
        }
        return { status: gradleStatus };
    };
    return { impl, calls };
}

const okAab = () => ({ ok: true, bytes: 4096, detail: "aab_bundle_shape", zipShape: { ok: true }, bundletool: { ran: false } });
const silent = { log: () => {}, logError: () => {} };

function run(root, spawn, overrides = {}) {
    return runAndroidBundleBuild({
        repoRoot: root,
        env: {},
        validationOnly: true,
        skipCapSync: false,
        prereq: readyPrereq(),
        spawnImpl: spawn.impl,
        assessAab: okAab,
        ...silent,
        ...overrides,
    });
}

// Fresh clone: no generated files; sync runs first and Gradle runs after it.
{
    const root = makeFakeRepo({ scaffold: false });
    assert.equal(assessCapacitorAndroidScaffold(root).ok, false);
    const spawn = fakeSpawn(root);
    const result = run(root, spawn);
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.steps, ["cap-sync", "gradle"]);
    assert.equal(spawn.calls.length, 2);
    assert.equal(spawn.calls[0].cmd, "npx");
    assert.deepEqual(spawn.calls[0].args, ["cap", "sync", "android"]);
    assert.equal(spawn.calls[1].cmd, "bash");
    assert.deepEqual(spawn.calls[1].args.slice(-1), ["bundleRelease"]);
}

// Sync failure stops before Gradle and propagates the sync exit code.
{
    const root = makeFakeRepo();
    const spawn = fakeSpawn(root, { syncStatus: 9 });
    const result = run(root, spawn);
    assert.equal(result.exitCode, 9);
    assert.deepEqual(result.steps, ["cap-sync"]);
    assert.ok(spawn.calls.every((c) => c.cmd !== "bash"));
}

// Sync could not start (e.g. npx missing): exit 1, no Gradle.
{
    const root = makeFakeRepo();
    const spawn = fakeSpawn(root, { syncError: Object.assign(new Error("spawn npx ENOENT"), { code: "ENOENT" }) });
    const result = run(root, spawn);
    assert.equal(result.exitCode, 1);
    assert.ok(spawn.calls.every((c) => c.cmd !== "bash"));
}

// Sync exits 0 but leaves generated files missing: exit 5, no Gradle.
{
    const root = makeFakeRepo();
    const spawn = fakeSpawn(root, { syncWritesScaffold: false });
    const result = run(root, spawn);
    assert.equal(result.exitCode, 5);
    assert.ok(spawn.calls.every((c) => c.cmd !== "bash"));
}

// Explicit skip on a fresh clone is refused before any process starts.
{
    const root = makeFakeRepo({ scaffold: false });
    const spawn = fakeSpawn(root);
    const result = run(root, spawn, { skipCapSync: true });
    assert.equal(result.exitCode, 5);
    assert.equal(spawn.calls.length, 0);
}

// Explicit skip with generated files present: no sync, Gradle runs once.
{
    const root = makeFakeRepo({ scaffold: true });
    const spawn = fakeSpawn(root);
    const result = run(root, spawn, { skipCapSync: true });
    assert.equal(result.exitCode, 0);
    assert.deepEqual(result.steps, ["gradle"]);
    assert.deepEqual(spawn.calls.map((c) => c.cmd), ["bash"]);
}

// Missing plugin registration blocks Gradle (exit 6).
{
    const root = makeFakeRepo({
        settings: "include ':capacitor-android'\n",
        build: "dependencies {\n}\n",
    });
    const spawn = fakeSpawn(root);
    const result = run(root, spawn);
    assert.equal(result.exitCode, 6);
    assert.ok(spawn.calls.every((c) => c.cmd !== "bash"));
}

// Validation mode: Gradle never receives upload-signing variables; caller env untouched.
{
    const root = makeFakeRepo();
    const env = Object.fromEntries(ALL_UPLOAD_SIGNING_ENV_KEYS.map((k) => [k, "present"]));
    env.PATH = "/usr/bin";
    const spawn = fakeSpawn(root);
    const result = run(root, spawn, { env });
    assert.equal(result.exitCode, 0);
    const gradleEnv = spawn.calls.find((c) => c.cmd === "bash").opts.env;
    for (const key of ALL_UPLOAD_SIGNING_ENV_KEYS) assert.equal(key in gradleEnv, false, key);
    assert.equal(gradleEnv.PATH, "/usr/bin");
    for (const key of ALL_UPLOAD_SIGNING_ENV_KEYS) assert.equal(env[key], "present");
}

// buildGradleChildEnv keeps signing vars only for signed builds.
{
    const env = { MDB_ANDROID_UPLOAD_KEY_ALIAS: "a", OTHER: "x" };
    assert.equal("MDB_ANDROID_UPLOAD_KEY_ALIAS" in buildGradleChildEnv(env, { validationOnly: true }), false);
    assert.equal(buildGradleChildEnv(env, { validationOnly: false }).MDB_ANDROID_UPLOAD_KEY_ALIAS, "a");
}

// Signed mode without signing env stops before any process starts (exit 2).
{
    const root = makeFakeRepo();
    const spawn = fakeSpawn(root);
    const result = run(root, spawn, { validationOnly: false });
    assert.equal(result.exitCode, 2);
    assert.equal(spawn.calls.length, 0);
}

// Every env var mdb-release-signing.gradle reads is in the stripped list.
{
    const signingGradle = readFileSync(join(repoRoot, "android/app/mdb-release-signing.gradle"), "utf8");
    const readByGradle = [...signingGradle.matchAll(/System\.getenv\("([A-Z0-9_]+)"\)/g)].map((m) => m[1]);
    assert.ok(readByGradle.length >= 4);
    for (const key of readByGradle) assert.ok(ALL_UPLOAD_SIGNING_ENV_KEYS.includes(key), key);
}

// Real repo: all three native plugins registered in the generated Gradle files.
{
    assert.equal(capacitorGradleProjectName("@aparajita/capacitor-biometric-auth"), "aparajita-capacitor-biometric-auth");
    assert.equal(capacitorGradleProjectName("@capacitor/app"), "capacitor-app");
    const registration = assessCapacitorPluginRegistration(repoRoot);
    assert.equal(registration.ok, true, registration.issues.join("; "));
    assert.deepEqual(
        registration.plugins.map((p) => p.project),
        ["aparajita-capacitor-biometric-auth", "aparajita-capacitor-secure-storage", "capacitor-app"],
    );
}

// Real repo: standard validation script syncs; app still targets the production host.
{
    const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
    const script = pkg.scripts["build:android:bundle:validation"];
    assert.ok(script.includes("--validation-only"));
    assert.equal(script.includes("--skip-cap-sync"), false);
    assert.equal(assessReleaseCapacitorServer(repoRoot).ok, true);
}

// Release guard: a generated config left by `cap run --live-reload` (or pointing anywhere
// but the committed Production URL) stops the build before Gradle with exit 7.
for (const [label, server] of [
    ["live-reload localhost", { url: "http://localhost:3010", cleartext: false }],
    ["loopback IP", { url: "http://127.0.0.1:3010" }],
    ["emulator host", { url: "http://10.0.2.2:3010" }],
    ["LAN IP", { url: "http://192.168.1.219:3010" }],
    ["Vercel preview", { url: "https://music-data-base-abc123-team.vercel.app" }],
    ["Production alias", { url: "https://music-data-base.vercel.app" }],
    ["staging Supabase host", { url: "https://jzlegcbotqfzevtczwhx.supabase.co" }],
    ["http Production", { url: "http://www.digitalmusicdatabase.com" }],
    ["missing url", {}],
    ["Production URL with cleartext", { url: PRODUCTION_CAPACITOR_HOST, cleartext: true }],
]) {
    const root = makeFakeRepo({ scaffold: true });
    writeScaffold(root, server);
    const spawn = fakeSpawn(root);
    const result = run(root, spawn, { skipCapSync: true });
    assert.equal(result.exitCode, 7, label);
    assert.equal(spawn.calls.length, 0, `${label}: Gradle must not start`);
}

// Release guard also runs after a real sync path (sync output itself is checked).
{
    const root = makeFakeRepo();
    const spawn = fakeSpawn(root, { syncWritesScaffold: false });
    spawn.impl = ((inner) => (cmd, args, opts) => {
        const out = inner(cmd, args, opts);
        if (cmd === "npx") writeScaffold(root, { url: "http://localhost:3000", cleartext: true });
        return out;
    })(spawn.impl);
    const result = run(root, spawn);
    assert.equal(result.exitCode, 7);
    assert.deepEqual(result.steps, ["cap-sync"]);
}

// Release guard: cleartext in the generated plugin manifest fails; a clean manifest passes.
{
    const root = makeFakeRepo({ scaffold: true });
    mkdirSync(dirname(join(root, GENERATED_PLUGIN_MANIFEST_REL)), { recursive: true });
    writeFileSync(join(root, GENERATED_PLUGIN_MANIFEST_REL), '<application android:usesCleartextTraffic="true">');
    assert.equal(assessGeneratedCapacitorReleaseConfig(root).ok, false);
    assert.equal(run(root, fakeSpawn(root), { skipCapSync: true }).exitCode, 7);
    writeFileSync(join(root, GENERATED_PLUGIN_MANIFEST_REL), "<application >");
    assert.equal(assessGeneratedCapacitorReleaseConfig(root).ok, true);
}

// Release guard: committed config drifting from Production fails even if generated matches it.
{
    const root = makeFakeRepo({ scaffold: true });
    writeFileSync(join(root, "capacitor.config.ts"), 'const config = { server: { url: "http://localhost:3010" } };\n');
    const check = assessGeneratedCapacitorReleaseConfig(root);
    assert.equal(check.ok, false);
    assert.ok(check.issues.some((i) => i.includes("committed")));
}

// Release guard: correct Production config passes and Gradle runs.
{
    const root = makeFakeRepo({ scaffold: true });
    const spawn = fakeSpawn(root);
    assert.equal(run(root, spawn, { skipCapSync: true }).exitCode, 0);
    assert.deepEqual(spawn.calls.map((c) => c.cmd), ["bash"]);
}

// Real repo: the currently generated config (10S.47 sync) is the Production release config.
{
    const check = assessGeneratedCapacitorReleaseConfig(repoRoot);
    assert.equal(check.ok, true, check.issues.join("; "));
    assert.equal(check.url, PRODUCTION_CAPACITOR_HOST);
}

console.log("android-bundle-build-runner.test.mjs PASS");
