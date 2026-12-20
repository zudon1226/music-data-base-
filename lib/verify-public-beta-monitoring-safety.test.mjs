/**
 * Unit tests for monitoring harness safety (10N.3–10N.4) — no network / Supabase I/O.
 */
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });
const safety = jiti("./verify-public-beta-monitoring-safety.ts");

const PROD = "aehuszoadgqtbkxsliyy";
const STAGING = "jzlegcbotqfzevtczwhx";

function b64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function fakeLegacyJwt({ ref, role }) {
    const header = b64url({ alg: "HS256", typ: "JWT" });
    const payload = b64url({ ...(ref ? { ref } : {}), role, iss: "supabase" });
    return `${header}.${payload}.synthetic-signature`;
}

const productionAnon = fakeLegacyJwt({ ref: PROD, role: "anon" });
const productionService = fakeLegacyJwt({ ref: PROD, role: "service_role" });

function baseEnv(overrides = {}) {
    return {
        NEXT_PUBLIC_SUPABASE_URL: `https://${PROD}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: productionAnon,
        SUPABASE_SERVICE_ROLE_KEY: productionService,
        VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
        VERIFY_MONITORING_LIVE: "1",
        VERIFY_MONITORING_PRODUCTION_OK: "1",
        ...overrides,
    };
}

assert.equal(safety.parseMonitoringTruthyFlag("1"), true);
assert.equal(safety.parseMonitoringTruthyFlag(""), false);

const missingOptIn = safety.assessLiveMonitoringGate(baseEnv({ VERIFY_MONITORING_LIVE: "" }));
assert.equal(missingOptIn.allowLive, false);

const invalidAnonProduction = safety.assessLiveMonitoringGate(baseEnv({
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJ.test.anon",
}));
assert.equal(invalidAnonProduction.allowLive, false);
assert.ok(invalidAnonProduction.blockReasons.some((r) => r.includes("fail-closed")));

const allowed = safety.assessLiveMonitoringGate(baseEnv());
assert.equal(allowed.allowLive, true);

const identityOk = safety.validateMonitoringServerIdentityPayload(
    { ok: true, serverProjectRef: PROD },
    PROD,
);
assert.equal(identityOk.ok, true);

const identityMismatch = safety.validateMonitoringServerIdentityPayload(
    { ok: true, serverProjectRef: STAGING },
    PROD,
);
assert.equal(identityMismatch.ok, false);

const identityHttpFail = await safety.verifyMonitoringServerIdentityBeforeMutation({
    baseUrl: "https://www.digitalmusicdatabase.com",
    expectedRef: PROD,
    fetchImpl: async () => new Response(JSON.stringify({ ok: false, error: "configuration_invalid" }), { status: 503 }),
});
assert.equal(identityHttpFail.ok, false);

const identityMatch = await safety.verifyMonitoringServerIdentityBeforeMutation({
    baseUrl: "https://www.digitalmusicdatabase.com",
    expectedRef: PROD,
    fetchImpl: async () => new Response(JSON.stringify({ ok: true, serverProjectRef: PROD, deploymentTier: "production" }), { status: 200 }),
});
assert.equal(identityMatch.ok, true);

const profileFailAdmin = {
    from(table) {
        return {
            async upsert() {
                return { error: { message: "profiles upsert denied" } };
            },
            delete() {
                return {
                    async eq() {
                        return { error: null };
                    },
                };
            },
        };
    },
};
const profileFail = await safety.upsertMonitoringProbeProfiles(profileFailAdmin, [
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
]);
assert.equal(profileFail.ok, false);

const failingAdmin = {
    from() {
        return {
            delete() {
                return {
                    async in() {
                        return { error: { message: "delete failed" } };
                    },
                    async eq(column) {
                        if (column === "id") {
                            return { error: null };
                        }
                        return { error: { message: "delete failed" } };
                    },
                };
            },
            async upsert() {
                return { error: null };
            },
        };
    },
    auth: {
        admin: {
            async deleteUser() {
                return { error: { message: "user delete failed" } };
            },
        },
    },
};

const partialCleanup = await safety.runMonitoringProbeCleanup(failingAdmin, {
    createdErrorIds: ["11111111-1111-4111-8111-111111111111"],
    createdUserIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
});
assert.equal(partialCleanup.ok, false);
assert.ok(partialCleanup.steps.some((s) => s.step.includes("profiles")));

const successAdmin = {
    from() {
        return {
            delete() {
                return {
                    async in() {
                        return { error: null };
                    },
                    async eq() {
                        return { error: null };
                    },
                };
            },
            async upsert() {
                return { error: null };
            },
        };
    },
    auth: {
        admin: {
            async deleteUser() {
                return { error: null };
            },
        },
    },
};

const okReport = await safety.runMonitoringProbeCleanup(successAdmin, {
    createdErrorIds: [],
    createdUserIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
});
assert.equal(okReport.ok, true);
assert.ok(okReport.steps.some((s) => s.step.includes("profiles")));

console.log("verify-public-beta-monitoring-safety.test.mjs PASS");