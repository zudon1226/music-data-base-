/**
 * Apply ONLY 202612301830_content_producer_credits.sql to Staging.
 *
 * Requires: MDB_STAGING_PRODUCER_CREDITS_MIGRATION_AUTHORIZED=1
 * Env: .env.staging.local with DATABASE_URL for jzlegcbotqfzevtczwhx (never Production).
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const AUTH_ENV = "MDB_STAGING_PRODUCER_CREDITS_MIGRATION_AUTHORIZED";
const MIGRATION_FILE = "202612301830_content_producer_credits.sql";

function loadStagingEnv() {
    const envPath = path.join(root, ".env.staging.local");
    if (!existsSync(envPath)) throw new Error("missing .env.staging.local");
    const env = { ...process.env };
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (!m) continue;
        env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
    return env;
}

if (process.env[AUTH_ENV] !== "1") {
    console.error(`Blocked: set ${AUTH_ENV}=1 after owner authorization.`);
    process.exit(2);
}

const env = loadStagingEnv();
const databaseUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL || "";
if (!databaseUrl.toLowerCase().includes(STAGING_REF)) {
    console.error(`Blocked: DATABASE_URL must reference Staging ref ${STAGING_REF}.`);
    process.exit(2);
}
if (databaseUrl.toLowerCase().includes("aehuszoadgqtbkxsliyy")) {
    console.error("Blocked: Production ref detected.");
    process.exit(2);
}

const sql = readFileSync(path.join(root, "supabase/migrations", MIGRATION_FILE), "utf8");
const client = new pg.Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
    await client.query("begin");
    await client.query(sql);
    await client.query("commit");
    console.log(`Applied ${MIGRATION_FILE} to Staging (${STAGING_REF}).`);
} catch (error) {
    await client.query("rollback").catch(() => {});
    console.error("Migration failed:", error instanceof Error ? error.message : error);
    process.exit(1);
} finally {
    await client.end().catch(() => {});
}