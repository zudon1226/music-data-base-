/**
 * Read-only Staging preflight for 202612301830_content_producer_credits.sql
 * Target ref: jzlegcbotqfzevtczwhx only. Never logs secrets.
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const MIGRATION = "202612301830_content_producer_credits.sql";
const TABLES = ["songs", "videos", "albums", "producer_beats"];

function loadStagingEnv() {
    const envPath = path.join(root, ".env.staging.local");
    if (!existsSync(envPath)) {
        throw new Error("missing .env.staging.local");
    }
    const env = { ...process.env };
    for (const line of readFileSync(envPath, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
        if (!m) continue;
        env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
    return env;
}

function assertStagingDatabaseUrl(databaseUrl) {
    const lower = databaseUrl.toLowerCase();
    if (!lower.includes(STAGING_REF)) {
        throw new Error(`database_url_ref_mismatch expected=${STAGING_REF}`);
    }
    if (lower.includes("aehuszoadgqtbkxsliyy")) {
        throw new Error("production_ref_blocked");
    }
}

async function columnInfo(client, table) {
    const res = await client.query(`
    select column_name, data_type, is_nullable, column_default
    from information_schema.columns
    where table_schema = 'public' and table_name = $1
      and column_name in ('producer', 'producer_id', 'producer_name', 'producer_profile_id', 'producer_credits')
    order by column_name
  `, [table]);
    return res.rows;
}

async function videosLegacyColumnSet(client) {
    const res = await client.query(`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = 'videos'
      and column_name in ('producer', 'producer_id', 'producer_name', 'producer_profile_id')
  `);
    const names = new Set(res.rows.map((r) => r.column_name));
    return {
        hasProducerName: names.has("producer_name"),
        hasProducerProfileId: names.has("producer_profile_id"),
    };
}

async function backfillCandidateCount(client, table, videosLegacy) {
    const queries = {
        songs: `
      select count(*)::int as n from public.songs
      where (producer_credits is null or producer_credits = '[]'::jsonb)
        and (coalesce(trim(producer), '') <> '' or producer_id is not null)
    `,
        videos: (() => {
            const display = videosLegacy?.hasProducerName
                ? "coalesce(trim(coalesce(producer_name, producer)), '')"
                : "coalesce(trim(producer), '')";
            const idClause = videosLegacy?.hasProducerProfileId
                ? "producer_id is not null or producer_profile_id is not null"
                : "producer_id is not null";
            return `
      select count(*)::int as n from public.videos
      where (producer_credits is null or producer_credits = '[]'::jsonb)
        and (${display} <> '' or ${idClause})
    `;
        })(),
        albums: `
      select count(*)::int as n from public.albums
      where (producer_credits is null or producer_credits = '[]'::jsonb)
        and (
          coalesce(trim(producer_name), '') <> ''
          or producer_id is not null
          or producer_profile_id is not null
        )
    `,
        producer_beats: `
      select count(*)::int as n from public.producer_beats
      where (producer_credits is null or producer_credits = '[]'::jsonb)
        and (coalesce(trim(producer_name), '') <> '' or producer_id is not null)
    `,
    };
    const q = queries[table];
    if (!q) return null;
    try {
        const res = await client.query(q);
        return { count: res.rows[0]?.n ?? 0, columnExists: true };
    }
    catch (error) {
        if (/producer_credits/.test(String(error.message))) {
            const estimate = await resSafeCountWithoutCreditsColumn(client, table, videosLegacy);
            return { count: estimate, columnExists: false, pendingColumn: true };
        }
        throw error;
    }
}

async function resSafeCountWithoutCreditsColumn(client, table, videosLegacy) {
    const videoWhere = videosLegacy?.hasProducerName
        ? `coalesce(trim(coalesce(producer_name, producer)), '') <> '' or producer_id is not null${videosLegacy?.hasProducerProfileId ? " or producer_profile_id is not null" : ""}`
        : `coalesce(trim(producer), '') <> '' or producer_id is not null`;
    const legacy = {
        songs: `select count(*)::int as n from public.songs where coalesce(trim(producer), '') <> '' or producer_id is not null`,
        videos: `select count(*)::int as n from public.videos where ${videoWhere}`,
        albums: `select count(*)::int as n from public.albums where coalesce(trim(producer_name), '') <> '' or producer_id is not null or producer_profile_id is not null`,
        producer_beats: `select count(*)::int as n from public.producer_beats where coalesce(trim(producer_name), '') <> '' or producer_id is not null`,
    };
    const res = await client.query(legacy[table]);
    return res.rows[0]?.n ?? null;
}

async function migrationHistory(client) {
    const res = await client.query(`
    select version, name
    from supabase_migrations.schema_migrations
    where version like '202612%'
    order by version desc
    limit 10
  `).catch(() => ({ rows: [] }));
    return res.rows;
}

async function supabasePreflight(env) {
    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const producerCreditsColumnPresent = {};
    const backfill = {};
    for (const table of TABLES) {
        const probe = await supabase.from(table).select("id,producer_credits").limit(1);
        const missing = probe.error && /producer_credits|column|schema cache/i.test(probe.error.message);
        producerCreditsColumnPresent[table] = !missing;
        if (missing) {
            const legacy = await legacyCountViaSupabase(supabase, table);
            backfill[table] = { count: legacy, columnExists: false, pendingColumn: true };
        }
        else {
            backfill[table] = { count: null, columnExists: true, note: "use_pg_for_exact_backfill_predicate" };
        }
    }
    return { producerCreditsColumnPresent, backfillCandidateCounts: backfill, transport: "supabase_rest" };
}

async function legacyCountViaSupabase(supabase, table) {
    const filters = {
        songs: async () => {
            const a = await supabase.from("songs").select("id", { count: "exact", head: true }).not("producer", "is", null);
            if (a.error) return null;
            return a.count ?? 0;
        },
        videos: async () => {
            const attempts = [
                () => supabase.from("videos").select("id", { count: "exact", head: true }).or("producer.not.is.null,producer_id.not.is.null,producer_profile_id.not.is.null"),
                () => supabase.from("videos").select("id", { count: "exact", head: true }).not("producer", "is", null),
            ];
            for (const run of attempts) {
                const r = await run();
                if (!r.error) return r.count ?? 0;
            }
            return null;
        },
        albums: async () => {
            const r = await supabase.from("albums").select("id", { count: "exact", head: true }).or("producer_name.not.is.null,producer_id.not.is.null,producer_profile_id.not.is.null");
            return r.error ? null : (r.count ?? 0);
        },
        producer_beats: async () => {
            const r = await supabase.from("producer_beats").select("id", { count: "exact", head: true }).or("producer_name.not.is.null,producer_id.not.is.null");
            return r.error ? null : (r.count ?? 0);
        },
    };
    return filters[table] ? await filters[table]() : null;
}

async function main() {
    const env = loadStagingEnv();
    const url = env.NEXT_PUBLIC_SUPABASE_URL || "";
    const ref = url.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1] || "";
    if (ref !== STAGING_REF) {
        console.log(JSON.stringify({ ok: false, error: "supabase_url_ref_mismatch", ref: ref || "missing" }));
        process.exit(1);
    }
    if (!env.SUPABASE_SERVICE_ROLE_KEY) {
        console.log(JSON.stringify({ ok: false, error: "missing_service_role" }));
        process.exit(1);
    }

    const migrationSql = readFileSync(path.join(root, "supabase/migrations", MIGRATION), "utf8");
    const sqlAudit = {
        altersOnlyProducerCredits: (() => {
            const body = migrationSql.replace(/^\s*--.*$/gm, "");
            return !/^\s*(create\s+policy|grant\s|revoke\s)/im.test(body)
                && !/\buser_roles\b/.test(body)
                && !/\bauth\.users\b/.test(body);
        })(),
        hasFourAlters: TABLES.every((t) => migrationSql.includes(`alter table public.${t}`)),
        defaultEmptyArray: migrationSql.includes("default '[]'::jsonb"),
        backfillUpdates: (migrationSql.match(/^update public\./gm) || []).length,
    };

    const databaseUrl = env.DATABASE_URL || env.SUPABASE_DB_URL || env.POSTGRES_URL || "";
    let pgBlock = null;
    if (databaseUrl) {
        try {
            assertStagingDatabaseUrl(databaseUrl);
            const client = new pg.Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } });
            await client.connect();
            try {
                const schema = {};
                const backfill = {};
                const videosLegacy = await videosLegacyColumnSet(client);
                for (const table of TABLES) {
                    schema[table] = await columnInfo(client, table);
                    backfill[table] = await backfillCandidateCount(client, table, table === "videos" ? videosLegacy : undefined);
                }
                const history = await migrationHistory(client);
                pgBlock = {
                    transport: "postgres",
                    videosLegacyColumns: videosLegacy,
                    producerCreditsColumnPresent: Object.fromEntries(TABLES.map((t) => [
                        t,
                        schema[t].some((c) => c.column_name === "producer_credits"),
                    ])),
                    legacyColumns: schema,
                    backfillCandidateCounts: backfill,
                    recentMigrationHistory: history,
                    migrationAlreadyInHistory: history.some((row) => String(row.version).includes("202612301830")),
                };
            }
            finally {
                await client.end().catch(() => {});
            }
        }
        catch (error) {
            pgBlock = { transport: "postgres_failed", error: error instanceof Error ? error.message : String(error) };
        }
    }

    const restBlock = await supabasePreflight(env);

    console.log(JSON.stringify({
        ok: true,
        stagingRef: STAGING_REF,
        migrationFile: MIGRATION,
        migrationSqlAudit: sqlAudit,
        postgres: pgBlock,
        supabaseRest: restBlock,
        rollbackNote: "docs/audits/phase-10s90-producer-credits-rollback.md",
    }, null, 2));
}

main().catch((error) => {
    console.log(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    process.exit(1);
});