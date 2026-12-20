#!/usr/bin/env node
/**
 * Offline preflight for the local Android staging workflow. Starts nothing and makes no
 * network requests; prints flag states, project refs and key names only.
 *
 * Exit 0 = staging env, resolvers and app target are isolated from Production.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatPreflightReport, runStagingPreflight } from "../lib/android-staging-isolation.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const result = runStagingPreflight(root, process.env);
for (const line of formatPreflightReport(result)) console.log(line);
process.exit(result.ok ? 0 : 1);
