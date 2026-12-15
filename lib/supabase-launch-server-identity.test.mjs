/**
 * Server identity payload — configuration only, no Supabase I/O.
 * Run: node lib/supabase-launch-server-identity.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";

const { buildSupabaseServerIdentityPayload } = createTsJiti()("./supabase-launch-server-identity.ts");
const {
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    SUPABASE_PROJECT_REF,
} = createTsJiti()("./supabase-config.ts");

function b64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function fakeLegacyJwt({ ref, role }) {
    const header = b64url({ alg: "HS256", typ: "JWT" });
    const payload = b64url({ ...(ref ? { ref } : {}), role, iss: "supabase" });
    return `${header}.${payload}.synthetic-signature`;
}

const stagingAnon = fakeLegacyJwt({ ref: STAGING_REF, role: "anon" });
const stagingService = fakeLegacyJwt({ ref: STAGING_REF, role: "service_role" });
const productionAnon = fakeLegacyJwt({ ref: PRODUCTION_REF, role: "anon" });
const productionService = fakeLegacyJwt({ ref: PRODUCTION_REF, role: "service_role" });

const previous = { ...process.env };

function setPreviewStagingEnv() {
    process.env.VERCEL_ENV = "preview";
    process.env.MDB_PREVIEW_SUPABASE_ENABLED = "1";
    process.env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED = "1";
    process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = "preview-staging";
    process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${STAGING_REF}.supabase.co`;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = stagingAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = stagingService;
}

function setProductionEnv() {
    delete process.env.MDB_PREVIEW_SUPABASE_ENABLED;
    delete process.env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED;
    process.env.VERCEL_ENV = "production";
    process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = "production";
    process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${PRODUCTION_REF}.supabase.co`;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = productionAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = productionService;
}

function restoreEnv() {
    for (const key of Object.keys(process.env)) {
        if (!(key in previous)) delete process.env[key];
    }
    Object.assign(process.env, previous);
}

function assertNoSecretFields(payload) {
    const text = JSON.stringify(payload).toLowerCase();
    assert.ok(!text.includes("service_role_key"));
    assert.ok(!text.includes("eyj"));
    assert.ok(!text.includes("postgres"));
    assert.ok(!text.includes("password"));
    for (const key of Object.keys(payload)) {
        assert.ok(!/token|secret|credential|connection/i.test(key));
    }
}

const routeSource = readFileSync(
    join(root, "..", "app/api/launch/supabase-server-identity/route.ts"),
    "utf8",
);
const libSource = readFileSync(join(root, "supabase-launch-server-identity.ts"), "utf8");
assert.doesNotMatch(routeSource, /createClient\(|getSupabaseServerClient\(|auth\.admin/);
assert.doesNotMatch(libSource, /createClient\(|@supabase\/supabase-js/);
assert.doesNotMatch(`${routeSource}\n${libSource}`, /\.from\(\s*['"`]/);
assert.match(routeSource, /buildSupabaseServerIdentityPayload/);
assert.match(libSource, /resolveServerSupabaseProjectSelection|describeSupabaseRuntimeIdentity/);

setPreviewStagingEnv();
const stagingPayload = buildSupabaseServerIdentityPayload();
assert.equal(stagingPayload.ok, true);
assert.equal(stagingPayload.serverProjectRef, PREVIEW_STAGING_SUPABASE_PROJECT_REF);
assert.equal(stagingPayload.mode, "preview-staging");
assert.equal(stagingPayload.deploymentTier, "preview");
assert.notEqual(stagingPayload.serverProjectRef, SUPABASE_PROJECT_REF);
assertNoSecretFields(stagingPayload);

setProductionEnv();
const productionPayload = buildSupabaseServerIdentityPayload();
assert.equal(productionPayload.serverProjectRef, SUPABASE_PROJECT_REF);
assert.equal(productionPayload.mode, "production");
assert.notEqual(productionPayload.mode, "preview-staging");
assert.notEqual(productionPayload.serverProjectRef, STAGING_REF);
assertNoSecretFields(productionPayload);

setPreviewStagingEnv();
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.throws(() => buildSupabaseServerIdentityPayload(), /SERVICE_ROLE|missing|placeholder/i);

setPreviewStagingEnv();
process.env.SUPABASE_SERVICE_ROLE_KEY = productionService;
assert.throws(() => buildSupabaseServerIdentityPayload(), /project/i);

restoreEnv();

console.log("supabase-launch-server-identity.test.mjs PASS");