#!/usr/bin/env node
/**
 * Read-only: what is missing before Production acceptance probes (P0-4, M1/M2/R1, B5).
 * Does not call Production or load .env.local secrets into logs.
 */
import { assessB5BlockedWithoutFixture } from "../lib/verify-production-video-readonly.mjs";
import { assessOwnerVerifierPreflight } from "../lib/verify-production-owner-readonly.mjs";
import { verifyProductionDeployShaAncestry } from "../lib/verify-production-deploy-sha-ancestry.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
const rows = [];

function line(id, ok, detail) {
    rows.push({ id, ok, detail });
    console.log(`${ok ? "READY" : "MISSING"}  ${id}${detail ? ` — ${detail}` : ""}`);
}

const sha = verifyProductionDeployShaAncestry({
    repoRoot,
    deployShaInput: env.VERIFY_PRODUCTION_DEPLOY_SHA || env.MDB_VERCEL_PRODUCTION_DEPLOY_SHA || "",
});
line("P0-4 deploy SHA + ancestry", sha.parityPass, sha.parityPass ? sha.deploySha.slice(0, 12) : "set VERIFY_PRODUCTION_DEPLOY_SHA from Vercel");

const owner = assessOwnerVerifierPreflight(env);
line("M1/M2/R1 owner harness", owner.ok, owner.ok ? "token + base URL" : owner.missing.join(", "));

const b5 = assessB5BlockedWithoutFixture(env);
line("B5 video fixture env", !b5.blocked, b5.blocked ? b5.reasons[0] : "PRODUCTION_CLEAR_VIDEO_ID set");

if (env.VERIFY_BASE_URL) {
    line("VERIFY_BASE_URL", true, String(env.VERIFY_BASE_URL).replace(/\/$/, ""));
} else {
    line("VERIFY_BASE_URL", false, "https://www.digitalmusicdatabase.com");
}

const blocked = rows.filter((r) => !r.ok).length;
console.log(`\nRELEASE_ACCEPTANCE_PREFLIGHT_MISSING=${blocked}`);
process.exit(0);