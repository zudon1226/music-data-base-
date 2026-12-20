#!/usr/bin/env node
/**
 * Read-only: verify operator-supplied Vercel Production deploy SHA against git ancestry.
 * Usage: VERIFY_PRODUCTION_DEPLOY_SHA=<full-sha> node scripts/verify-production-deploy-sha-ancestry.mjs
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runProductionDeployShaAncestryVerifier } from "../lib/verify-production-deploy-sha-ancestry.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const outcome = runProductionDeployShaAncestryVerifier(process.env, repoRoot);
process.exit(outcome.exitCode);