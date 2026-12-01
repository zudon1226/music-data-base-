#!/usr/bin/env node
/**
 * Redacted auth environment summary (no keys or passwords).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describeSupabaseApiKey } from "../lib/supabase-config.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";
const STAGING_REF = "jzlegcbotqfzevtczwhx";

function parseEnvFile(path) {
    const out = {};
    if (!existsSync(path)) return out;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 1) continue;
        out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
    return out;
}

function refFromUrl(url) {
    const m = String(url || "").match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
    return m?.[1] || "missing";
}

function summarize(label, env) {
    const urlRef = refFromUrl(env.NEXT_PUBLIC_SUPABASE_URL);
    const anonMeta = describeSupabaseApiKey(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "");
    const previewFlags =
        [env.MDB_PREVIEW_SUPABASE_ENABLED, env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED]
            .map((v) => String(v || "").toLowerCase())
            .filter((v) => v === "1" || v === "true")
            .length;
    const browserIdentity = env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY || "(default production)";
    const siteUrl = (env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "") || "(unset)";
    console.log(`\n[${label}]`);
    console.log(`  NEXT_PUBLIC_SUPABASE_URL ref: ${urlRef}`);
    console.log(`  anon JWT ref claim: ${anonMeta.projectRef || "n/a"}`);
    console.log(`  preview flags enabled count: ${previewFlags}/2`);
    console.log(`  NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY: ${browserIdentity}`);
    console.log(`  NEXT_PUBLIC_SITE_URL: ${siteUrl}`);
    console.log(`  expected auth database: ${urlRef === STAGING_REF ? "STAGING" : urlRef === PRODUCTION_REF ? "PRODUCTION" : "UNKNOWN"}`);
}

const stagingLocal = parseEnvFile(join(root, ".env.staging.local"));
const prodLocal = parseEnvFile(join(root, ".env.local"));
const siblingProd = parseEnvFile(join(root, "..", "music-data-base-", ".env.local"));

summarize("workspace .env.staging.local (local Preview parity)", stagingLocal);
summarize("workspace .env.local (if present)", prodLocal);
if (Object.keys(siblingProd).length) {
    summarize("sibling music-data-base-/.env.local (if present)", siblingProd);
}

console.log("\nVercel Preview project `music-data-base-pwa-clean-git-baseline-recovered` (from CLI inventory):");
console.log("  vars present: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,");
console.log("  MDB_PREVIEW_SUPABASE_ENABLED, NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED,");
console.log("  NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging (expected)");
console.log(`  → browser auth targets staging ref ${STAGING_REF} when flags complete.`);

console.log("\nProduction site digitalmusicdatabase.com:");
console.log(`  → browser auth targets production ref ${PRODUCTION_REF} (isolated from Preview).`);