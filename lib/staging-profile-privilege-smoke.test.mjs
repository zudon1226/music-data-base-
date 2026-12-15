/**
 * Static + mocked unit checks for staging profile privilege smoke runner.
 * No network. Usage: node lib/staging-profile-privilege-smoke.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    PRODUCTION_APP_HOSTS_BLOCKED,
    PRODUCTION_SUPABASE_REF_BLOCKED,
    STAGING_PROFILE_PRIV_SMOKE_8W54_PREVIEW_ORIGIN,
    STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV,
    STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV,
    STAGING_PROFILE_PRIV_SMOKE_DEFAULT_PREVIEW_ORIGIN,
    STAGING_PROFILE_PRIV_SMOKE_REF,
    STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH,
    STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV,
    assertExactApprovedPreviewOrigin,
    assertPositiveSmokePreviewTargets,
    assertPreviewDeploymentIdentity,
    assertServerAndClientIdentityAligned,
    assertStagingProfilePrivilegeSmokeEnvironment,
    classifyDisposableCleanupResult,
    createCleanupTracker,
    disposableCleanupRunnerOutcome,
    disposableProbeEmail,
    extractRefFromSupabaseKey,
    extractRefFromSupabaseUrl,
    fetchWithSameOriginRedirectGuard,
    isBlockedProductionAppHost,
    isPrivilegeEscalationRejection,
    parseServerIdentityPayload,
    privilegedFieldsUnchanged,
    redactSmokePayload,
    requireExplicitApprovedPreviewOrigin,
    resolveApprovedPreviewOrigin,
    runDisposableCleanupOnce,
    runPositiveSmokePreviewIdentityGate,
    sanitizeSmokeErrorDetail,
    unrelatedProfileFieldsUnchanged,
    userRolesSnapshotsEqual,
    validateNegativePrivilegeSmokeListenerBaseline,
    verifyStagingApiServerIdentity,
    verifyStagingClientBundleIdentitySupplementary,
    verifyStagingDeploymentIdentityFromHtml,
} from "./staging-profile-privilege-smoke-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runnerSource = readFileSync(path.join(root, "scripts/verify-staging-profile-privilege-smoke.mjs"), "utf8");
const negativeRunnerSource = readFileSync(
    path.join(root, "scripts/verify-staging-negative-privilege-smoke.mjs"),
    "utf8",
);
const coreSource = readFileSync(path.join(root, "lib/staging-profile-privilege-smoke-core.mjs"), "utf8");

const APPROVED = STAGING_PROFILE_PRIV_SMOKE_DEFAULT_PREVIEW_ORIGIN;
const PREVIEW_8W54 = STAGING_PROFILE_PRIV_SMOKE_8W54_PREVIEW_ORIGIN;
const IDENTITY_URL = `${APPROVED}${STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH}`;
const IDENTITY_URL_8W54 = `${PREVIEW_8W54}${STAGING_PROFILE_PRIV_SMOKE_SERVER_IDENTITY_PATH}`;

assert.equal(STAGING_PROFILE_PRIV_SMOKE_REF, "jzlegcbotqfzevtczwhx");
assert.equal(resolveApprovedPreviewOrigin({}), APPROVED);

assert.throws(() => requireExplicitApprovedPreviewOrigin({}), /no default/);
assert.throws(
    () => assertPositiveSmokePreviewTargets({}),
    /VERIFY_BASE_URL/,
);
assert.throws(
    () => assertPositiveSmokePreviewTargets({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: PREVIEW_8W54,
    }),
    /APPROVED_PREVIEW/,
);
assert.throws(
    () => assertPositiveSmokePreviewTargets({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: PREVIEW_8W54,
        [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: "https://other-preview.vercel.app",
    }),
    /does not match/,
);
assert.throws(
    () => assertPositiveSmokePreviewTargets({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: `https://www.digitalmusicdatabase.com`,
        [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: `https://www.digitalmusicdatabase.com`,
    }),
    /blocked/,
);
assert.throws(
    () => assertPositiveSmokePreviewTargets({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: `https://${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co`,
        [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: `https://${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co`,
    }),
    /blocked/,
);

assert.throws(
    () => assertPreviewDeploymentIdentity({
        projectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        deploymentTier: "production",
        mode: "preview-staging",
    }),
    /not preview/,
);
assert.throws(
    () => assertPreviewDeploymentIdentity({
        projectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        deploymentTier: "preview",
        mode: "production",
    }),
    /not preview-staging/,
);

await assert.rejects(
    () => runPositiveSmokePreviewIdentityGate({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: PREVIEW_8W54,
        [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: PREVIEW_8W54,
    }, async () => ({
        ok: false,
        status: 503,
        headers: { get: () => null },
        json: async () => ({}),
    })),
    /HTTP 503/,
);

await assert.rejects(
    () => runPositiveSmokePreviewIdentityGate({
        [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: PREVIEW_8W54,
        [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: PREVIEW_8W54,
    }, async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: async () => ({
            ok: true,
            serverProjectRef: PRODUCTION_SUPABASE_REF_BLOCKED,
            mode: "preview-staging",
            deploymentTier: "preview",
        }),
    })),
    /production Supabase/,
);

const gate8w54 = await runPositiveSmokePreviewIdentityGate({
    [STAGING_PROFILE_PRIV_SMOKE_VERIFY_BASE_ENV]: PREVIEW_8W54,
    [STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_ENV]: PREVIEW_8W54,
}, async (url) => ({
    ok: url === IDENTITY_URL_8W54,
    status: url === IDENTITY_URL_8W54 ? 200 : 404,
    headers: { get: () => null },
    json: async () => ({
        ok: true,
        serverProjectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        mode: "preview-staging",
        deploymentTier: "preview",
    }),
}));
assert.equal(gate8w54.verifyBaseUrl, PREVIEW_8W54);
assert.equal(gate8w54.serverIdentity.deploymentTier, "preview");
assert.doesNotThrow(() => assertPreviewDeploymentIdentity(gate8w54.serverIdentity));

for (const host of PRODUCTION_APP_HOSTS_BLOCKED) {
    assert.ok(isBlockedProductionAppHost(`https://${host}/`));
}

assert.throws(() => assertExactApprovedPreviewOrigin("https://other.vercel.app", APPROVED), /does not match/);
assert.doesNotThrow(() => assertExactApprovedPreviewOrigin(APPROVED, APPROVED));

assert.doesNotThrow(() => parseServerIdentityPayload({
    ok: true,
    serverProjectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
    mode: "preview-staging",
}));
assert.throws(
    () => parseServerIdentityPayload({ ok: true, serverProjectRef: PRODUCTION_SUPABASE_REF_BLOCKED }),
    /production Supabase/,
);
assert.throws(() => parseServerIdentityPayload({ ok: false }), /missing or not ok/);
assert.throws(() => parseServerIdentityPayload(null), /missing or not ok/);

const stagingIdentity = await verifyStagingApiServerIdentity(APPROVED, async (url) => ({
    ok: url === IDENTITY_URL,
    status: url === IDENTITY_URL ? 200 : 404,
    headers: { get: () => null },
    json: async () => ({
        ok: true,
        serverProjectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        mode: "preview-staging",
        deploymentTier: "preview",
    }),
}), APPROVED);
assert.equal(stagingIdentity.projectRef, STAGING_PROFILE_PRIV_SMOKE_REF);

await assert.rejects(
    () => verifyStagingApiServerIdentity(APPROVED, async () => ({
        ok: false,
        status: 404,
        headers: { get: () => null },
        json: async () => ({}),
    }), APPROVED),
    /HTTP 404/,
);

const redirect = await fetchWithSameOriginRedirectGuard(`${APPROVED}/redirect-test`, async (url) => {
    if (url.endsWith("/redirect-test")) {
        return {
            status: 302,
            headers: { get: (k) => (k.toLowerCase() === "location" ? `${APPROVED}/final` : null) },
        };
    }
    return { status: 200, headers: { get: () => null } };
});
assert.equal(redirect.response.status, 200);

await assert.rejects(
    () => fetchWithSameOriginRedirectGuard(APPROVED, async () => ({
        status: 302,
        headers: { get: () => "https://www.digitalmusicdatabase.com/" },
    })),
    /leave the approved Preview origin/,
);

const supplemental = await verifyStagingClientBundleIdentitySupplementary(
    APPROVED,
    async () => ({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => "<html>no supabase</html>",
    }),
    APPROVED,
);
assert.equal(supplemental.supplementary, true);

assert.doesNotThrow(() => assertServerAndClientIdentityAligned(
    { projectRef: STAGING_PROFILE_PRIV_SMOKE_REF },
    { projectRef: STAGING_PROFILE_PRIV_SMOKE_REF },
));
assert.throws(
    () => assertServerAndClientIdentityAligned(
        { projectRef: STAGING_PROFILE_PRIV_SMOKE_REF },
        { projectRef: PRODUCTION_SUPABASE_REF_BLOCKED },
    ),
    /disagrees/,
);

assert.throws(
    () => assertStagingProfilePrivilegeSmokeEnvironment({
        [STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV]: "1",
        NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyZWYiOiJhZWh1c3pvYWRncXRia3hzbGl5eSJ9.x",
        SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyZWYiOiJhZWh1c3pvYWRncXRia3hzbGl5eSJ9.x",
    }),
    /!== required staging ref/,
);

assert.throws(
    () => verifyStagingDeploymentIdentityFromHtml(`<html>${PRODUCTION_SUPABASE_REF_BLOCKED}.supabase.co</html>`),
    /production Supabase host/,
);
assert.doesNotThrow(() => verifyStagingDeploymentIdentityFromHtml(
    `<html>https://${STAGING_PROFILE_PRIV_SMOKE_REF}.supabase.co</html>`,
));

const tracker = createCleanupTracker();
tracker.disposableUserId = "00000000-0000-4000-8000-000000000099";
let calls = 0;
await runDisposableCleanupOnce(tracker, async () => { calls += 1; });
await runDisposableCleanupOnce(tracker, async () => { calls += 1; });
assert.equal(calls, 1);

const successTracker = createCleanupTracker();
successTracker.disposableUserId = "00000000-0000-4000-8000-000000000066";
const successCleanup = await runDisposableCleanupOnce(successTracker, async () => {});
assert.equal(successCleanup.skipped, false);
assert.equal(successCleanup.ok, true);
const successOutcome = disposableCleanupRunnerOutcome(successCleanup);
assert.equal(successOutcome.runFailed, false);
assert.equal(successOutcome.recordPass, true);

let failureTracker = createCleanupTracker();
failureTracker.disposableUserId = "00000000-0000-4000-8000-000000000088";
const failedCleanup = await runDisposableCleanupOnce(failureTracker, async () => {
    throw new Error("deleteUser failed");
});
assert.equal(failedCleanup.ok, false);
const failureOutcome = disposableCleanupRunnerOutcome(failedCleanup);
assert.equal(failureOutcome.runFailed, true);
assert.equal(failureOutcome.emitRecovery, true);
assert.match(failureOutcome.detail, /deleteUser failed/);

const duplicateTracker = createCleanupTracker();
duplicateTracker.disposableUserId = "00000000-0000-4000-8000-000000000077";
duplicateTracker.cleanupAttempted = true;
const duplicateOutcome = disposableCleanupRunnerOutcome(
    await runDisposableCleanupOnce(duplicateTracker, async () => { calls += 1; }),
);
assert.equal(duplicateOutcome.recordSkip, true);
assert.equal(duplicateOutcome.runFailed, false);

assert.equal(classifyDisposableCleanupResult(null).kind, "invalid");
assert.equal(classifyDisposableCleanupResult({ ok: true }).kind, "invalid");
assert.equal(classifyDisposableCleanupResult({ succeeded: true }).kind, "invalid");
const malformedOutcome = disposableCleanupRunnerOutcome({ succeeded: true });
assert.equal(malformedOutcome.runFailed, true);
assert.equal(malformedOutcome.emitRecovery, true);

const validBaseline = validateNegativePrivilegeSmokeListenerBaseline({
    account_type: "listener",
    is_admin: false,
});
assert.equal(validBaseline.ok, true);
assert.match(validBaseline.detail, /listener/);

const missingBaseline = validateNegativePrivilegeSmokeListenerBaseline(null);
assert.equal(missingBaseline.ok, false);
assert.match(missingBaseline.detail, /missing/);

const emptyBaseline = validateNegativePrivilegeSmokeListenerBaseline({});
assert.equal(emptyBaseline.ok, false);
assert.match(emptyBaseline.detail, /account_type empty/);

const wrongTypeBaseline = validateNegativePrivilegeSmokeListenerBaseline({
    account_type: "producer",
    is_admin: false,
});
assert.equal(wrongTypeBaseline.ok, false);
assert.match(wrongTypeBaseline.detail, /expected listener/);

const adminBaseline = validateNegativePrivilegeSmokeListenerBaseline({
    account_type: "listener",
    is_admin: true,
});
assert.equal(adminBaseline.ok, false);
assert.match(adminBaseline.detail, /is_admin=true/);

let baselineAbortCleanupCalls = 0;
const baselineAbortTracker = createCleanupTracker();
baselineAbortTracker.disposableUserId = "00000000-0000-4000-8000-000000000055";
try {
    const failedBaseline = validateNegativePrivilegeSmokeListenerBaseline(null);
    assert.equal(failedBaseline.ok, false);
    throw new Error(failedBaseline.detail);
}
catch {
    /* abort negative sequence */
}
finally {
    if (baselineAbortTracker.disposableUserId) {
        await runDisposableCleanupOnce(baselineAbortTracker, async () => {
            baselineAbortCleanupCalls += 1;
        });
    }
}
assert.equal(baselineAbortCleanupCalls, 1);

assert.ok(privilegedFieldsUnchanged(
    { is_admin: false, account_type: "listener" },
    { is_admin: false, account_type: "listener", display_name: "x" },
));
assert.ok(unrelatedProfileFieldsUnchanged(
    { is_admin: false, account_type: "listener", username: "a", bio: "" },
    { is_admin: false, account_type: "listener", username: "a", bio: "x", display_name: "n" },
    { bio: "x", display_name: "n" },
));

const jwtInError = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRlc3QifQ.abcdefghijklmnopqrstuvwxyz123456";
assert.equal(sanitizeSmokeErrorDetail({ message: jwtInError }), "[redacted-error]");

assert.match(runnerSource, /runPositiveSmokePreviewIdentityGate/);
assert.match(runnerSource, /verifyStagingClientBundleIdentitySupplementary/);
assert.match(runnerSource, /BLOCKED_NOT_AUTHORIZED/);
assert.match(runnerSource, /finally/);
assert.match(runnerSource, /disposableCleanupRunnerOutcome/);
assert.match(runnerSource, /approvedPreviewOrigin/);
assert.match(runnerSource, /deploymentIdentity/);
assert.doesNotMatch(runnerSource, /cleanup\.succeeded/);
assert.doesNotMatch(runnerSource, /verifyStagingDeploymentIdentity\(/);
assert.doesNotMatch(runnerSource, /resolveApprovedPreviewOrigin/);
assert.doesNotMatch(runnerSource, /VERIFY_BASE_URL unset/);
const positiveGateIndex = runnerSource.indexOf("runPositiveSmokePreviewIdentityGate");
const createDisposableIndex = runnerSource.indexOf("createDisposableUser(admin)");
assert.ok(positiveGateIndex > 0 && createDisposableIndex > positiveGateIndex);
const adminClientIndex = runnerSource.indexOf("createClient(url, env.SUPABASE_SERVICE_ROLE_KEY");
assert.ok(positiveGateIndex > 0 && adminClientIndex > positiveGateIndex);

const evidenceRedactionSample = redactSmokePayload({
    approvedPreviewOrigin: PREVIEW_8W54,
    deploymentIdentity: {
        serverProjectRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        deploymentTier: "preview",
        mode: "preview-staging",
    },
    accessToken: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyZWYiOiJ0ZXN0In0.sig",
    email: "profile-priv-smoke-1@probe.local",
});
assert.equal(evidenceRedactionSample.accessToken, "[redacted]");
assert.equal(evidenceRedactionSample.email, "[redacted-pii]");

assert.match(negativeRunnerSource, /disposableCleanupRunnerOutcome/);
assert.match(negativeRunnerSource, /validateNegativePrivilegeSmokeListenerBaseline/);
assert.doesNotMatch(negativeRunnerSource, /cleanup\.succeeded/);
assert.match(negativeRunnerSource, /CLEANUP_RECOVERY_INSTRUCTIONS/);
assert.doesNotMatch(negativeRunnerSource, /for \(const line of CLEANUP_RECOVERY_INSTRUCTIONS\)/);

assert.match(coreSource, /api\/launch\/supabase-server-identity/);
assert.match(coreSource, /parseServerIdentityPayload/);

assert.equal(
    extractRefFromSupabaseUrl(`https://${STAGING_PROFILE_PRIV_SMOKE_REF}.supabase.co`),
    STAGING_PROFILE_PRIV_SMOKE_REF,
);
assert.equal(
    extractRefFromSupabaseKey(`eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyZWYiOiJqemxlZ2Nib3RxZnpldnRjendoeCJ9.x`),
    STAGING_PROFILE_PRIV_SMOKE_REF,
);

console.log("staging-profile-privilege-smoke.test.mjs PASS");