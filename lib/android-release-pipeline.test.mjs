/**
 * Android release pipeline unit tests (10S.37 / 10S.38).
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync, unlinkSync, mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";

import {
    assessAabZipStructure,
    assessAndroidVersionConsistency,
    assessApplicationIdSuffixPlacement,
    assessReleaseCapacitorServer,
    assessReleaseGradleConfiguration,
    assessUploadKeystorePathSafety,
    assessUploadSigningEnv,
    assessNodeForCapacitorSync,
    resolveAndroidBuildModes,
    assessAndroidBuildPrerequisites,
    assessAndroidSdkHostQualification,
    assessSdkLicenseState,
    readGradleWrapperVersion,
    REQUIRED_ANDROID_PLATFORM,
    REQUIRED_BUILD_TOOLS_VERSION,
    EXPECTED_APPLICATION_ID,
    EXPECTED_GRADLE_WRAPPER_VERSION,
} from "./android-release-pipeline.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const version = assessAndroidVersionConsistency(repoRoot);
assert.equal(version.ok, true, version.issues.join("; "));
assert.equal(version.parsed.applicationId, EXPECTED_APPLICATION_ID);

const gradleCfg = assessReleaseGradleConfiguration(repoRoot);
assert.equal(gradleCfg.ok, true, gradleCfg.issues.join("; "));

{
    const wrap = (buildTypes, defaultExtra = "") =>
        `android {\n    defaultConfig {\n        applicationId "${EXPECTED_APPLICATION_ID}"\n${defaultExtra}    }\n    buildTypes {\n${buildTypes}    }\n}\n`;
    const release = `        release {\n            debuggable false\n        }\n`;
    const debugOk = `        debug {\n            applicationIdSuffix ".staging"\n        }\n`;
    assert.equal(assessApplicationIdSuffixPlacement(wrap(release + debugOk)).ok, true);
    assert.equal(assessApplicationIdSuffixPlacement(wrap(release)).ok, false, "missing debug suffix");
    assert.equal(
        assessApplicationIdSuffixPlacement(wrap(`        release {\n            applicationIdSuffix ".staging"\n        }\n` + debugOk)).ok,
        false,
        "suffix on release",
    );
    assert.equal(
        assessApplicationIdSuffixPlacement(wrap(release + debugOk, `        applicationIdSuffix ".staging"\n`)).ok,
        false,
        "suffix on defaultConfig",
    );
    assert.equal(
        assessApplicationIdSuffixPlacement(wrap(release + `        debug {\n            applicationIdSuffix ".dev"\n        }\n`)).ok,
        false,
        "wrong debug suffix",
    );
    assert.equal(
        assessApplicationIdSuffixPlacement(wrap(release + debugOk) + `android.buildTypes.release.applicationIdSuffix = ".x"\n`).ok,
        false,
        "assignment-form suffix",
    );
}

const capServer = assessReleaseCapacitorServer(repoRoot);
assert.equal(capServer.ok, true);

const emptySigning = assessUploadSigningEnv({});
assert.equal(emptySigning.ready, false);
assert.ok(emptySigning.missing.includes("MDB_ANDROID_UPLOAD_KEYSTORE_PATH"));

const dir = mkdtempSync(join(tmpdir(), "mdb-aab-"));
const fakeKs = join(dir, "fake.jks");
writeFileSync(fakeKs, "not-a-real-keystore");
const almost = assessUploadSigningEnv({
    MDB_ANDROID_UPLOAD_KEYSTORE_PATH: fakeKs,
    MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD: "x",
    MDB_ANDROID_UPLOAD_KEY_ALIAS: "upload",
}, { repoRoot });
assert.equal(almost.ready, true);
unlinkSync(fakeKs);

const insideRepo = join(repoRoot, "tmp-test-keystore.jks");
writeFileSync(insideRepo, "x");
const inside = assessUploadKeystorePathSafety(insideRepo, repoRoot);
assert.equal(inside.ok, false);
assert.equal(inside.reason, "keystore_must_not_live_inside_repo_clone");
unlinkSync(insideRepo);

assert.equal(assessAabZipStructure(Buffer.from("notzip")).ok, false);

const weakZip = Buffer.alloc(128);
weakZip[0] = 0x50;
weakZip[1] = 0x4b;
weakZip.write("base/manifest/AndroidManifest.xml", 4);
assert.equal(assessAabZipStructure(weakZip).ok, false);

const aabLike = Buffer.alloc(256);
aabLike[0] = 0x50;
aabLike[1] = 0x4b;
aabLike.write("BundleConfig.pb", 4);
aabLike.write("base/manifest/AndroidManifest.xml", 32);
assert.equal(assessAabZipStructure(aabLike).ok, true);

const node = assessNodeForCapacitorSync();
assert.ok(typeof node.major === "number");

const prereq = assessAndroidBuildPrerequisites(repoRoot, process.env, {
    spawnImpl: () => ({ status: 1, stderr: "", stdout: "" }),
});
const modes = resolveAndroidBuildModes(prereq);
assert.ok(Array.isArray(modes));

const gw = readGradleWrapperVersion(repoRoot);
assert.equal(gw.version, EXPECTED_GRADLE_WRAPPER_VERSION);
assert.equal(gw.ok, true);

const sdkTmp = mkdtempSync(join(tmpdir(), "mdb-sdk-"));
const lic = assessSdkLicenseState(sdkTmp);
assert.equal(lic.ok, false);
assert.equal(lic.licensesDirExists, false);
mkdirSync(join(sdkTmp, "licenses"), { recursive: true });
writeFileSync(join(sdkTmp, "licenses", "android-sdk-license"), "mock");
assert.equal(assessSdkLicenseState(sdkTmp).ok, true);

mkdirSync(join(sdkTmp, "platforms", REQUIRED_ANDROID_PLATFORM), { recursive: true });
mkdirSync(join(sdkTmp, "build-tools", REQUIRED_BUILD_TOOLS_VERSION), { recursive: true });
mkdirSync(join(sdkTmp, "platform-tools"), { recursive: true });
writeFileSync(join(sdkTmp, "platform-tools", "adb"), "");
mkdirSync(join(sdkTmp, "cmdline-tools", "latest", "bin"), { recursive: true });
writeFileSync(join(sdkTmp, "cmdline-tools", "latest", "bin", "sdkmanager"), "");

const qualified = assessAndroidSdkHostQualification({
    ANDROID_HOME: sdkTmp,
    ANDROID_SDK_ROOT: sdkTmp,
});
assert.equal(qualified.ok, true);
assert.equal(qualified.platformOk, true);
assert.equal(qualified.buildToolsOk, true);

const missingPlatform = assessAndroidSdkHostQualification({
    ANDROID_HOME: join(sdkTmp, "nonexistent-sdk"),
});
assert.equal(missingPlatform.envConfigured, true);
assert.equal(missingPlatform.sdkRootExists, false);
assert.ok(missingPlatform.blockers.includes("SDK_ROOT_PATH_NOT_FOUND"));

console.log("android-release-pipeline.test.mjs PASS");