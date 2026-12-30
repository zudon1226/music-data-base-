/**
 * Read-only Staging backfill impact estimates for producer_credits migration.
 * Uses .env.staging.local (jzlegcbotqfzevtczwhx only). Never logs secrets.
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";

function loadStagingEnv() {
    const envPath = path.join(root, ".env.staging.local");
    const map = {};
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
        if (!m) continue;
        map[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
    }
    return map;
}

async function countLikelyBackfill(supabase, table, filterHuman) {
    const { count, error } = await supabase.from(table).select("id", { count: "exact", head: true }).or(filterHuman);
    return { table, count: error ? null : count, error: error ? error.message : null };
}

async function main() {
    const env = loadStagingEnv();
    const url = env.NEXT_PUBLIC_SUPABASE_URL || "";
    const ref = url.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1] || "";
    if (ref !== STAGING_REF) {
        console.error(JSON.stringify({ ok: false, error: "staging_ref_mismatch", ref: ref || "missing" }));
        process.exit(1);
    }
    const key = env.SUPABASE_SERVICE_ROLE_KEY || "";
    if (!key) {
        console.error(JSON.stringify({ ok: false, error: "missing_service_role" }));
        process.exit(1);
    }
    const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const estimates = [];
    estimates.push(await countLikelyBackfill(supabase, "songs", "producer.neq.,producer_id.not.is.null"));
    estimates.push(await countLikelyBackfill(supabase, "videos", "producer_name.neq.,producer_id.not.is.null,producer_profile_id.not.is.null"));
    estimates.push(await countLikelyBackfill(supabase, "albums", "producer_name.neq.,producer_id.not.is.null,producer_profile_id.not.is.null"));
    estimates.push(await countLikelyBackfill(supabase, "producer_beats", "producer_name.neq.,producer_id.not.is.null"));
    console.log(JSON.stringify({ ok: true, stagingRef: STAGING_REF, estimates }, null, 2));
}

main().catch((error) => {
    console.error(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    process.exit(1);
});