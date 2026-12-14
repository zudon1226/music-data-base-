/**
 * Phase 8L regression gate: staging videos bucket CDN + anon denial + RLS/playback.
 * Usage: node scripts/verify-staging-video-storage-security-gate.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
    assertStagingGateTarget,
    evaluateBucketGateSummary,
    normalizeSupabaseBaseUrl,
    parseEnvFile,
    PRODUCTION_PROJECT_REF,
    runVideosBucketSecurityAudit,
    STAGING_PROJECT_REF,
    VIDEOS_BUCKET,
    writeGateManifest,
} from "../lib/staging-video-storage-security-gate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(root, "tmp/phase8l-video-storage-security-gate");
const PREV_INVENTORY_CANDIDATES = [
    join(root, "tmp/phase8k-videos-cache-audit/inventory-paths.json"),
    join(OUT_DIR, "inventory-paths.json"),
];

const STAGING_ENV_PATH = join(root, ".env.staging.local");

/** Local Next dev server for bundle scan; unit tests load canonical-video without staging NEXT_PUBLIC_* (private-bucket mode breaks legacy case E). */
function playbackRegressionChildEnv() {
    const childEnv = { ...process.env };
    childEnv.BASE_URL =
        process.env.BASE_URL || process.env.VERIFY_VIDEO_PLAYBACK_BASE_URL || "http://127.0.0.1:3000";
    for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
        delete childEnv[key];
    }
    return childEnv;
}

function stagingChildEnv(stagingEnv) {
    const childEnv = { ...process.env };
    for (const key of [
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
        "SUPABASE_SERVICE_KEY",
        "SUPABASE_URL",
    ]) {
        if (stagingEnv[key]) {
            childEnv[key] = stagingEnv[key];
        }
    }
    return childEnv;
}

function runStep(name, scriptRel, stagingEnv) {
    const scriptPath = join(root, scriptRel);
    if (!existsSync(scriptPath)) {
        return { name, ok: false, blocked: true, exitCode: 1, detail: "script_missing" };
    }
    const childEnv =
        scriptRel === "scripts/verify-video-playback-regression.mjs"
            ? playbackRegressionChildEnv()
            : stagingChildEnv(stagingEnv);
    const result = spawnSync(process.execPath, [scriptPath], {
        cwd: root,
        encoding: "utf8",
        env: childEnv,
    });
    const ok = result.status === 0;
    return {
        name,
        ok,
        blocked: false,
        exitCode: result.status ?? 1,
        detail: ok ? "pass" : String(result.stderr || result.stdout || "").slice(-400),
    };
}

const stamp = new Date().toISOString();
const steps = [];

if (!existsSync(STAGING_ENV_PATH)) {
    console.log(JSON.stringify({
        phase: "8L",
        status: "FAIL",
        step: "staging_env_file",
        code: "missing_env_staging_local",
        message: "Create .env.staging.local with staging project ref only; gate does not use Production .env",
    }));
    process.exit(1);
}

const env = parseEnvFile(STAGING_ENV_PATH);
const baseUrl = normalizeSupabaseBaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || "";

const target = assertStagingGateTarget({ baseUrl, anonKey, serviceKey });
if (!target.ok) {
    console.log(JSON.stringify({
        phase: "8L",
        status: "FAIL",
        step: "staging_target",
        code: target.code,
        stagingEnvFile: ".env.staging.local",
        hint: target.code === "wrong_project_ref"
            ? "NEXT_PUBLIC_SUPABASE_URL in .env.staging.local must be jzlegcbotqfzevtczwhx only"
            : undefined,
    }));
    process.exit(1);
}

function activeShellProjectRefHint() {
    const raw = String(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    const match = raw.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
    return match?.[1] || "";
}
if (activeShellProjectRefHint() === PRODUCTION_PROJECT_REF) {
    console.log(JSON.stringify({
        phase: "8L",
        status: "NOTE",
        step: "shell_env_override",
        message: "Shell NEXT_PUBLIC_SUPABASE_URL is Production; gate uses .env.staging.local for network ops",
    }));
}

const previousInventoryPath = PREV_INVENTORY_CANDIDATES.find((p) => existsSync(p)) || PREV_INVENTORY_CANDIDATES[0];
const admin = createClient(baseUrl, serviceKey, { auth: { persistSession: false } });

let audit;
try {
    audit = await runVideosBucketSecurityAudit({
        adminClient: admin,
        baseUrl,
        anonKey,
        outDir: OUT_DIR,
        previousInventoryPath,
    });
}
catch (error) {
    console.log(JSON.stringify({
        phase: "8L",
        status: "FAIL",
        step: "bucket_audit",
        error: String(error.message || error).slice(0, 200),
    }));
    process.exit(1);
}

const bucketGate = evaluateBucketGateSummary(audit.summary);
steps.push({
    name: "bucket_inventory_purge_anon_deny",
    ok: bucketGate.ok,
    exitCode: bucketGate.ok ? 0 : 1,
    detail: {
        objectCount: audit.summary.inventoryCount,
        purgeSuccess: audit.summary.purgeSuccess,
        anonVerifiedDenied: audit.summary.anonVerifiedDenied,
        anonVerifyFailed: audit.summary.anonVerifyFailed,
        addedCount: audit.summary.inventoryDelta.addedCount,
        addedHashes: audit.summary.inventoryDelta.addedHashes,
    },
});

for (const script of [
    ["policy_unit", "lib/video-private-bucket-policy.test.mjs"],
    ["storage_rls", "scripts/verify-staging-video-rls-storage.mjs"],
    ["signed_playback_http", "scripts/verify-staging-video-playback-http.mjs"],
    ["cdn_cache_probe", "scripts/verify-staging-storage-cdn-cache-probe.mjs"],
    ["playback_regression_unit", "scripts/verify-video-playback-regression.mjs"],
]) {
    steps.push(runStep(script[0], script[1], env));
}

const failed = steps.filter((s) => !s.ok && !s.blocked);
const allOk = failed.length === 0 && bucketGate.ok;

const manifest = {
    stamp,
    phase: "8L",
    projectRef: STAGING_PROJECT_REF,
    bucket: VIDEOS_BUCKET,
    status: allOk ? "PASS" : failed.length ? "FAIL" : "BLOCKED",
    evidenceDir: "tmp/phase8l-video-storage-security-gate/",
    bucketSummary: audit.summary,
    steps,
};
writeGateManifest(OUT_DIR, manifest);

console.log(
    JSON.stringify({
        phase: "8L",
        status: manifest.status,
        objectCount: audit.summary.inventoryCount,
        purgeSuccess: audit.summary.purgeSuccess,
        anonVerifiedDenied: audit.summary.anonVerifiedDenied,
        steps: steps.map((s) => ({ name: s.name, ok: s.ok, exitCode: s.exitCode })),
        evidenceDir: "tmp/phase8l-video-storage-security-gate/",
    }),
);

process.exit(allOk ? 0 : 1);