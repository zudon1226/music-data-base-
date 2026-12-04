/**
 * Apply founding-approval requirement to can_upload_creator_content.
 * Usage: node scripts/apply-approved-creator-upload-rls.mjs
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { validateLocalRlsDatabaseTarget } from "./rls-local-database-guard.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = join(root, "supabase/migrations/202609191200_require_approved_creator_upload.sql");

function loadEnv() {
    const env = { ...process.env };
    const envPath = join(root, ".env.local");
    if (!existsSync(envPath)) return env;
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (!match) continue;
        env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
    return env;
}

const env = loadEnv();
const databaseUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL || "";
const guard = validateLocalRlsDatabaseTarget(databaseUrl, env);
if (!guard.allowed) {
    console.error(guard.reason);
    process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
    await client.query(readFileSync(migrationPath, "utf8"));
    const verify = await client.query(`
        select pg_get_functiondef('public.can_upload_creator_content(uuid)'::regprocedure) as def
    `);
    const def = String(verify.rows[0]?.def || "");
    if (!def.includes("founding_members") || !def.includes("approval_status = 'approved'")) {
        console.error("Migration ran but function does not require founding approval.");
        process.exit(1);
    }
    console.log("Migration applied: can_upload_creator_content requires founding approval.");
} finally {
    await client.end().catch(() => {});
}
