#!/usr/bin/env node
/**
 * Phase 10R.43 — Production owner acceptance via in-browser session (no JWT paste).
 *
 * Opens Production in a headed browser; the owner signs in there. The access token is read
 * in-process only (never printed, not written to disk, not sent to chat).
 *
 * Then runs structure validation and the existing GET-only verifier against VERIFY_BASE_URL.
 * Does not load .env.local. Does not call mutating verify-sales-license-auth.mjs.
 */
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { firefox } from "playwright";
import {
  assessAccessTokenJwtMetadata,
  assessOwnerVerifierPreflight,
  runProductionOwnerReadonlyVerifier,
  PRODUCTION_SUPABASE_PROJECT_REF,
} from "../lib/verify-production-owner-readonly.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_PRODUCTION_BASE = "https://www.digitalmusicdatabase.com";
const SESSION_POLL_MS = 2_000;
const SESSION_WAIT_MS = Number(process.env.MDB_OWNER_HANDOFF_WAIT_MS || 600_000);

const baseUrl = String(process.env.VERIFY_BASE_URL || DEFAULT_PRODUCTION_BASE)
  .trim()
  .replace(/\/$/, "");

const skipUnitTests = process.env.MDB_OWNER_HANDOFF_SKIP_UNIT_TESTS === "1";

function runUnitTests() {
  const result = spawnSync("node", ["lib/verify-production-owner-readonly.test.mjs"], {
    cwd: root,
    stdio: "inherit",
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

/**
 * @param {import('playwright').Page} page
 */
async function readOwnerAccessTokenFromPage(page) {
  return page.evaluate(async () => {
    const client = globalThis.__mdb_desktop_supabase_client__;
    if (!client?.auth?.getSession) {
      return { ok: false, reason: "desktop_supabase_client_not_ready" };
    }
    const { data, error } = await client.auth.getSession();
    if (error?.message) {
      return { ok: false, reason: "getSession_error" };
    }
    const accessToken = String(data?.session?.access_token || "").trim();
    if (!accessToken) {
      return { ok: false, reason: "no_access_token" };
    }
    return { ok: true, accessToken };
  });
}

async function waitForOwnerSession(page) {
  const deadline = Date.now() + SESSION_WAIT_MS;
  while (Date.now() < deadline) {
    const session = await readOwnerAccessTokenFromPage(page);
    if (session.ok && session.accessToken) {
      return session.accessToken;
    }
    await page.waitForTimeout(SESSION_POLL_MS);
  }
  return null;
}

function printHandoffGate(env) {
  const preflight = assessOwnerVerifierPreflight(env);
  const metadata = assessAccessTokenJwtMetadata(env.VERIFY_OWNER_ACCESS_TOKEN || "");
  const handoffMetadataOk =
    preflight.tokenPresent &&
    metadata.jwtStructureOk &&
    metadata.signatureDecodable &&
    metadata.expired === false;

  console.log(
    JSON.stringify(
      {
        verifyBaseUrl: baseUrl,
        productionProjectRefExpected: PRODUCTION_SUPABASE_PROJECT_REF,
        verifyBaseUrlPresent: Boolean(preflight.baseUrl),
        tokenPresent: preflight.tokenPresent,
        tokenLength: preflight.tokenLength,
        jwtStructureOk: metadata.jwtStructureOk,
        segmentCount: metadata.segmentCount,
        payloadDecodable: metadata.payloadDecodable,
        signatureDecodable: metadata.signatureDecodable,
        expIso: metadata.expIso,
        expired: metadata.expired,
        handoffMetadataOk,
        preflightOk: preflight.ok,
      },
      null,
      2,
    ),
  );

  return preflight.ok && handoffMetadataOk;
}

if (!skipUnitTests) {
  runUnitTests();
}

console.log(`\n10R.43 browser handoff — Production GET-only acceptance`);
console.log(`Target: ${baseUrl} (deployed main includes verifier @ e541e7e)`);
console.log(`\nOwner action: sign in on the Production site in the Firefox window that opens.`);
console.log(`Do not paste tokens into the terminal. Verification starts when a session is detected.\n`);

const browser = await firefox.launch({ headless: false });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
});
const page = await context.newPage();

try {
  await page.goto(`${baseUrl}/?login=1`, { waitUntil: "domcontentloaded", timeout: 120_000 });

  const token = await waitForOwnerSession(page);
  if (!token) {
    console.error(
      "FAIL handoff_timeout — sign in on Production in the browser window, then re-run this script.",
    );
    process.exit(2);
  }

  const env = {
    VERIFY_BASE_URL: baseUrl,
    VERIFY_OWNER_ACCESS_TOKEN: token,
  };

  if (!printHandoffGate(env)) {
    console.error("FAIL handoff_metadata — refresh Production session (sign out/in) and re-run.");
    process.exit(1);
  }

  console.log("\nGET-only Production owner verifier (live):\n");
  const outcome = await runProductionOwnerReadonlyVerifier(env);
  console.log(
    `\nPRODUCTION_OWNER_READONLY_FAILS=${outcome.rows.filter((r) => r.result === "FAIL").length}`,
  );
  console.log(
    `PRODUCTION_OWNER_READONLY_NOT_VERIFIED=${outcome.rows.filter((r) => r.result === "NOT_VERIFIED").length}`,
  );
  process.exit(outcome.exitCode);
} finally {
  await context.close();
  await browser.close();
}