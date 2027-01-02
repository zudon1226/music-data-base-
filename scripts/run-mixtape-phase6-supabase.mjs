#!/usr/bin/env node
/**
 * Start isolated MDB Mixtape Phase 6 Supabase (Auth, Storage, PostgREST, RLS).
 * Does not touch port 54322 AI-Video-Studio stack or Staging/Production.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
    assertPhase6Isolation,
    PHASE6_PROJECT_ID,
    PHASE6_WORKDIR,
    REPO_ROOT,
    runSupabase,
    supabaseStatusJson,
    writePhase6Env,
} from "./mixtape-phase6-supabase-lib.mjs";

const SCHEMA_FILES = [
    path.join(REPO_ROOT, "scripts/mixtape-phase6-supabase/bootstrap-public.sql"),
    path.join(REPO_ROOT, "supabase/migrations/202611181000_mixtape_phase1_foundation.sql"),
    path.join(REPO_ROOT, "supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql"),
    path.join(REPO_ROOT, "supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql"),
    path.join(REPO_ROOT, "scripts/mixtape-phase6-supabase/mixtape-app-schema-align.sql"),
    path.join(REPO_ROOT, "scripts/mixtape-phase6-supabase/profile-privilege-lock-minimal.sql"),
    path.join(REPO_ROOT, "scripts/mixtape-disposable-db/post-migrate-api-grants.sql"),
    path.join(PHASE6_WORKDIR, "supabase/seed.sql"),
    path.join(REPO_ROOT, "scripts/mixtape-phase6-supabase/storage-mixtapes-boundary.sql"),
];

function applyMixtapeSchema() {
    const container = `supabase_db_${PHASE6_PROJECT_ID}`;
    for (const file of SCHEMA_FILES) {
        if (!fs.existsSync(file)) throw new Error(`Missing schema file: ${file}`);
        const sql = fs.readFileSync(file, "utf8");
        const run = spawnSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], {
            input: sql,
            encoding: "utf8",
        });
        if (run.status !== 0) {
            throw new Error(`Schema apply failed for ${path.basename(file)}:\n${run.stderr || run.stdout}`);
        }
        console.log(`Applied ${path.basename(file)}`);
    }
    const probe = spawnSync("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-tAc", "SELECT to_regclass('public.mixtapes') IS NOT NULL"], {
        encoding: "utf8",
    });
    if ((probe.stdout || "").trim() !== "t") {
        throw new Error("mixtapes table missing after Phase 6 schema apply");
    }
}

function main() {
    assertPhase6Isolation();
    console.log(`Phase 6 isolation OK: project=${PHASE6_PROJECT_ID} workdir=${PHASE6_WORKDIR}`);
    console.log("Starting Supabase stack…");
    runSupabase(["start"], { inherit: true });
    console.log("Applying mixtape-qualified schema (not full historical migration chain)…");
    applyMixtapeSchema();
    const status = supabaseStatusJson();
    const env = writePhase6Env(status);
    console.log(`Phase 6 env written: ${env.apiUrl}`);
    console.log("run-mixtape-phase6-supabase.mjs PASS");
}

try {
    main();
} catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}