/**
 * Android staging isolation tests (10S.52). Fake, unsigned JWT-shaped values only; the
 * resolver cases run the real lib/supabase-config.ts in a child with network APIs disabled.
 * Starts no server.
 *
 * Run: node lib/android-staging-isolation.test.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
    DEFAULT_STAGING_PORT,
    PRODUCTION_SUPABASE_PROJECT_REF,
    STAGING_BIND_HOST,
    STAGING_ENV_FILENAME,
    STAGING_SUPABASE_PROJECT_REF,
    assessStagingAppTarget,
    assessStagingEnv,
    assessStagingResolverSelection,
    buildStagingLaunchPlan,
    decodeJwtProjectClaims,
    formatPreflightReport,
    parseEnvText,
    parseStagingPort,
    runStagingPreflight,
    stagingCapacitorTarget,
} from "./android-staging-isolation.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING = STAGING_SUPABASE_PROJECT_REF;
const PRODUCTION = PRODUCTION_SUPABASE_PROJECT_REF;

function fakeJwt(ref, role) {
    const part = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    return `${part({ alg: "HS256", typ: "JWT" })}.${part({ ref, role })}.fake-signature-${role}`;
}

function goodEnv(overrides = {}) {
    return {
        MDB_LOCAL_SUPABASE_STAGING: "1",
        MDB_PREVIEW_SUPABASE_ENABLED: "1",
        NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED: "1",
        NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY: "preview-staging",
        NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(STAGING, "anon"),
        SUPABASE_SERVICE_ROLE_KEY: fakeJwt(STAGING, "service_role"),
        ...overrides,
    };
}

function failedChecks(result) {
    return result.checks.filter((c) => !c.ok).map((c) => c.name);
}

function without(env, key) {
    const copy = { ...env };
    delete copy[key];
    return copy;
}

// Constants stay aligned with the app's resolver.
{
    assert.match(readFileSync(join(repoRoot, "lib/supabase-config.ts"), "utf8"), new RegExp(`PREVIEW_STAGING_SUPABASE_PROJECT_REF = "${STAGING}"`));
    assert.match(readFileSync(join(repoRoot, "lib/supabase-config-constants.ts"), "utf8"), new RegExp(`SUPABASE_PROJECT_REF = "${PRODUCTION}"`));
    assert.equal(STAGING_BIND_HOST, "127.0.0.1");
}

// Env parsing matches launcher semantics.
{
    const env = parseEnvText("# comment\nA=1\n\nB = two=parts \nnot-a-pair\n");
    assert.deepEqual(env, { A: "1", B: "two=parts" });
    assert.deepEqual(decodeJwtProjectClaims(fakeJwt(STAGING, "anon")), { ref: STAGING, role: "anon" });
    assert.equal(decodeJwtProjectClaims("sb_publishable_abc"), null);
}

// Complete staging env passes.
assert.deepEqual(failedChecks(assessStagingEnv(goodEnv())), []);

// Missing or contradictory configuration hard-fails.
for (const [label, env, expected] of [
    ["missing local flag", without(goodEnv(), "MDB_LOCAL_SUPABASE_STAGING"), "flag MDB_LOCAL_SUPABASE_STAGING"],
    ["server flag off", goodEnv({ MDB_PREVIEW_SUPABASE_ENABLED: "0" }), "flag MDB_PREVIEW_SUPABASE_ENABLED"],
    ["browser flag missing", without(goodEnv(), "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED"), "flag NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED"],
    ["production identity", goodEnv({ NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY: "production" }), "browser identity preview-staging"],
    ["identity missing", without(goodEnv(), "NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY"), "browser identity preview-staging"],
    ["URL missing", without(goodEnv(), "NEXT_PUBLIC_SUPABASE_URL"), "NEXT_PUBLIC_SUPABASE_URL is the staging project"],
    ["URL is PostgREST path", goodEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING}.supabase.co/rest/v1/` }), "NEXT_PUBLIC_SUPABASE_URL is the staging project"],
    ["URL unknown project", goodEnv({ NEXT_PUBLIC_SUPABASE_URL: "https://otherproject123.supabase.co" }), "NEXT_PUBLIC_SUPABASE_URL is the staging project"],
    ["anon key missing", without(goodEnv(), "NEXT_PUBLIC_SUPABASE_ANON_KEY"), "anon key is a staging anon JWT"],
    ["anon key Production", goodEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(PRODUCTION, "anon") }), "anon key is a staging anon JWT"],
    ["anon slot holds service role", goodEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(STAGING, "service_role") }), "anon key is a staging anon JWT"],
    ["anon key unverifiable", goodEnv({ NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_x" }), "anon key is a staging anon JWT"],
    ["service key missing", without(goodEnv(), "SUPABASE_SERVICE_ROLE_KEY"), "service-role key is a staging service_role JWT"],
    ["service key Production", goodEnv({ SUPABASE_SERVICE_ROLE_KEY: fakeJwt(PRODUCTION, "service_role") }), "service-role key is a staging service_role JWT"],
    ["PWA Production override", goodEnv({ MDB_PREVIEW_PWA_USE_PRODUCTION_SUPABASE: "1" }), "no Production Supabase override flag"],
    ["browser Production override", goodEnv({ NEXT_PUBLIC_MDB_PREVIEW_PWA_USE_PRODUCTION_SUPABASE: "true" }), "no Production Supabase override flag"],
    ["Production ref in any value", goodEnv({ EXTRA_URL: `https://${PRODUCTION}.supabase.co` }), "no Production project ref or site URL in any value"],
    ["Production site URL", goodEnv({ NEXT_PUBLIC_SITE_URL: "https://www.digitalmusicdatabase.com" }), "no Production project ref or site URL in any value"],
    ["Production Vercel alias", goodEnv({ NEXT_PUBLIC_SITE_URL: "https://music-data-base.vercel.app" }), "no Production project ref or site URL in any value"],
    ["Stripe secret", goodEnv({ STRIPE_SECRET_KEY: "sk_test_placeholder" }), "no live payment or messaging provider credentials"],
    ["Stripe publishable", goodEnv({ NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_placeholder" }), "no live payment or messaging provider credentials"],
    ["Stripe webhook", goodEnv({ STRIPE_WEBHOOK_SECRET: "whsec_placeholder" }), "no live payment or messaging provider credentials"],
    ["Resend email", goodEnv({ RESEND_API_KEY: "re_placeholder" }), "no live payment or messaging provider credentials"],
    ["SMTP", goodEnv({ SMTP_PASSWORD: "placeholder" }), "no live payment or messaging provider credentials"],
    ["Twilio", goodEnv({ TWILIO_AUTH_TOKEN: "placeholder" }), "no live payment or messaging provider credentials"],
    ["subscription lock off", goodEnv({ NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED: "false" }), "no public beta payment lock disabled"],
    ["payout lock off", goodEnv({ NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED: "off" }), "no public beta payment lock disabled"],
    ["file sets VERCEL_ENV", goodEnv({ VERCEL_ENV: "production" }), "no launcher-owned keys in staging file"],
    ["file sets PORT", goodEnv({ PORT: "3000" }), "no launcher-owned keys in staging file"],
]) {
    const result = assessStagingEnv(env);
    assert.equal(result.ok, false, label);
    assert.ok(failedChecks(result).includes(expected), `${label}: expected "${expected}", got ${failedChecks(result).join(", ")}`);
}

// Empty provider keys and explicit lock=true are allowed.
assert.equal(assessStagingEnv(goodEnv({ STRIPE_SECRET_KEY: "", NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED: "true" })).ok, true);

// Reports never contain key material.
{
    const env = goodEnv({ STRIPE_SECRET_KEY: "sk_test_placeholder" });
    const text = JSON.stringify(assessStagingEnv(env));
    for (const secret of [env.NEXT_PUBLIC_SUPABASE_ANON_KEY, env.SUPABASE_SERVICE_ROLE_KEY, "sk_test_placeholder", "fake-signature"]) {
        assert.equal(text.includes(secret), false, "report leaked a value");
    }
}

// App target: loopback bind + local staging server only.
{
    const ok = { bindHost: STAGING_BIND_HOST, port: 3010, capTarget: "http://localhost:3010" };
    assert.equal(assessStagingAppTarget(ok).ok, true);
    assert.equal(assessStagingAppTarget({ ...ok, capTarget: "http://127.0.0.1:3010/" }).ok, true);
    for (const [label, change] of [
        ["all interfaces", { bindHost: "0.0.0.0" }],
        ["LAN bind", { bindHost: "192.168.1.219" }],
        ["invalid port", { port: null }],
        ["Production target", { capTarget: "https://www.digitalmusicdatabase.com" }],
        ["Production alias target", { capTarget: "https://music-data-base.vercel.app" }],
        ["Preview target", { capTarget: "https://music-data-base-abc-team.vercel.app" }],
        ["LAN target", { capTarget: "http://192.168.1.219:3010" }],
        ["emulator host", { capTarget: "http://10.0.2.2:3010" }],
        ["https localhost", { capTarget: "https://localhost:3010" }],
        ["port mismatch", { capTarget: "http://localhost:3000" }],
        ["path", { capTarget: "http://localhost:3010/admin" }],
        ["garbage", { capTarget: "not a url" }],
    ]) {
        assert.equal(assessStagingAppTarget({ ...ok, ...change }).ok, false, label);
    }
    assert.equal(stagingCapacitorTarget(), `http://localhost:${DEFAULT_STAGING_PORT}`);
}

// Port parsing rejects anything but a plain unprivileged port.
{
    assert.equal(parseStagingPort(undefined), DEFAULT_STAGING_PORT);
    assert.equal(parseStagingPort("3011"), 3011);
    for (const bad of ["80", "70000", "abc", "3010; rm -rf /", "30.10", "-1"]) assert.equal(parseStagingPort(bad), null, bad);
}

// Launch plan: loopback bind, forced preview tier, file required and readable.
{
    const missingRoot = mkdtempSync(join(tmpdir(), "mdb-staging-missing-"));
    mkdirSync(join(missingRoot, "app"));
    const missing = buildStagingLaunchPlan(join(missingRoot, "app"), {});
    assert.equal(missing.failures.length, 1);
    assert.equal(runStagingPreflight(join(missingRoot, "app"), {}, { resolver: () => assert.fail("resolver must not run") }).ok, false);

    const dirRoot = mkdtempSync(join(tmpdir(), "mdb-staging-dir-"));
    mkdirSync(join(dirRoot, STAGING_ENV_FILENAME));
    assert.match(buildStagingLaunchPlan(dirRoot, {}).failures[0], /not readable/);

    const root = mkdtempSync(join(tmpdir(), "mdb-staging-plan-"));
    const fileEnv = goodEnv({ VERCEL_ENV: "production" });
    writeFileSync(join(root, STAGING_ENV_FILENAME), Object.entries(fileEnv).map(([k, v]) => `${k}=${v}`).join("\n"));
    const plan = buildStagingLaunchPlan(root, { PATH: "/usr/bin", PORT: "3010" });
    assert.deepEqual(plan.args, ["run", "dev", "--", "-p", "3010", "-H", "127.0.0.1"]);
    assert.equal(plan.env.VERCEL_ENV, "preview", "file cannot override launcher tier");
    assert.equal(plan.capTarget, "http://localhost:3010");
    const preflight = runStagingPreflight(root, { PORT: "3010" }, { resolver: () => assert.fail("resolver must not run on bad env") });
    assert.equal(preflight.ok, false);
    assert.ok(formatPreflightReport(preflight).includes("ANDROID_STAGING_PREFLIGHT=FAIL"));

    const badPort = runStagingPreflight(root, { PORT: "80" }, { resolver: () => ({ ok: true, checks: [] }) });
    assert.equal(badPort.sections.target.ok, false);
}

// Preflight requires the resolver to agree, and the report leaks no values.
{
    const root = mkdtempSync(join(tmpdir(), "mdb-staging-ok-"));
    const fileEnv = goodEnv();
    writeFileSync(join(root, STAGING_ENV_FILENAME), Object.entries(fileEnv).map(([k, v]) => `${k}=${v}`).join("\n"));
    const pass = runStagingPreflight(root, {}, { resolver: () => ({ ok: true, checks: [{ name: "stub", ok: true, detail: "" }] }) });
    assert.equal(pass.ok, true);
    const report = formatPreflightReport(pass).join("\n");
    assert.match(report, /ANDROID_STAGING_PREFLIGHT=PASS/);
    assert.match(report, /--forwardPorts 3010:3010/);
    assert.equal(report.includes(fileEnv.SUPABASE_SERVICE_ROLE_KEY), false);
    assert.equal(report.includes(fileEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY), false);
    const productionResolver = () => ({ ok: false, checks: [{ name: "server resolver selects staging", ok: false, detail: `production ${PRODUCTION}` }] });
    assert.equal(runStagingPreflight(root, {}, { resolver: productionResolver }).ok, false);
}

// Real resolver (offline child): staging env → staging; missing flags → Production → FAIL;
// Production URL with staging flags → throws → FAIL.
{
    const staging = assessStagingResolverSelection(repoRoot, goodEnv());
    assert.equal(staging.ok, true, JSON.stringify(staging.checks));

    const noFlags = assessStagingResolverSelection(repoRoot, {
        NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(STAGING, "anon"),
    });
    assert.equal(noFlags.ok, false);

    const mixed = assessStagingResolverSelection(repoRoot, goodEnv({
        NEXT_PUBLIC_SUPABASE_URL: `https://${PRODUCTION}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(PRODUCTION, "anon"),
    }));
    assert.equal(mixed.ok, false);
    assert.equal(JSON.stringify([staging, noFlags, mixed]).includes("fake-signature"), false);
}

// Launcher runs the preflight before spawning and binds loopback only.
{
    const launcher = readFileSync(join(repoRoot, "scripts/run-staging-dev.mjs"), "utf8");
    assert.ok(launcher.indexOf("runStagingPreflight(") > -1);
    assert.ok(launcher.indexOf("runStagingPreflight(") < launcher.indexOf("spawn(command"));
    assert.match(launcher, /if \(!preflight\.ok\) \{[\s\S]*?process\.exit\(1\)/);
    assert.doesNotMatch(launcher, /0\.0\.0\.0/);
}

console.log("android-staging-isolation.test.mjs PASS");
