#!/usr/bin/env node
/**
 * Production owner read-only verifier entrypoint (GET-only).
 * Environment: VERIFY_BASE_URL, VERIFY_OWNER_ACCESS_TOKEN (process.env only).
 */
import { runProductionOwnerReadonlyVerifier } from "../lib/verify-production-owner-readonly.mjs";

const outcome = await runProductionOwnerReadonlyVerifier(process.env);
console.log(`\nPRODUCTION_OWNER_READONLY_FAILS=${outcome.rows.filter((r) => r.result === "FAIL").length}`);
console.log(`PRODUCTION_OWNER_READONLY_NOT_VERIFIED=${outcome.rows.filter((r) => r.result === "NOT_VERIFIED").length}`);
process.exit(outcome.exitCode);