/**
 * Ensures browser auth client selection matches anon JWT ref under staging env.
 * Run with staging env loaded (see scripts/compare-staging-direct-auth.mjs).
 */
import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const {
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    describeSupabaseRuntimeIdentity,
    extractSupabaseProjectRefFromKey,
    readSupabaseAnonKey,
    resolveBrowserSupabaseProjectSelection,
} = createTsJiti()("./supabase-config.ts");

const stagingRef = PREVIEW_STAGING_SUPABASE_PROJECT_REF;
const browser = resolveBrowserSupabaseProjectSelection();
const anonRef = extractSupabaseProjectRefFromKey(readSupabaseAnonKey()) || "";
const identity = describeSupabaseRuntimeIdentity();

assert.equal(browser.projectRef, stagingRef, "browser project ref must be staging");
assert.equal(anonRef, stagingRef, "anon key ref must match staging browser lock");
assert.equal(identity.projectRef, stagingRef, "runtime project ref must be staging");

console.log("supabase-auth-client-surface.test.mjs passed", {
    browserMode: browser.mode,
    projectRef: browser.projectRef,
    authHost: new URL(browser.projectUrl).hostname,
    anonMatchesProject: anonRef === browser.projectRef,
});