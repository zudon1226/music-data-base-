#!/usr/bin/env node
/**
 * Local disposable Postgres for mixtape migration verification only.
 * Does not touch Staging or Production.
 *
 * Usage: node scripts/run-mixtape-disposable-db.mjs
 * Env: MIXTAPE_DISPOSABLE_PG_PORT (default 55432)
 */
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const bootstrap = path.join(root, "scripts/mixtape-disposable-db/bootstrap-minimal.sql");
const phase1 = path.join(root, "supabase/migrations/202611181000_mixtape_phase1_foundation.sql");
const phase2 = path.join(root, "supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql");
const phase4 = path.join(root, "supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql");
const CONTAINER = "mdb-mixtape-disposable-pg";
const IMAGE = "postgres:16-alpine";
const PORT = Number(process.env.MIXTAPE_DISPOSABLE_PG_PORT || 55432);
const PASS = "mixtape_disposable_only";
const DB = "mdb_mixtape_disposable";
const FINGERPRINT = "mdb-mixtape-disposable-v1";
/** Operator override when socket requires group/sudo, e.g. DOCKER_BIN="sudo docker" */
const DOCKER = (process.env.DOCKER_BIN || "docker").trim().split(/\s+/);

function sh(cmd) {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function dockerSh(args) {
    const run = spawnSync(DOCKER[0], [...DOCKER.slice(1), ...args], { encoding: "utf8" });
    if (run.status !== 0) {
        throw new Error(run.stderr || run.stdout || `docker command failed: ${args.join(" ")}`);
    }
    return (run.stdout || "").trim();
}

function psqlFile(filePath) {
    const sql = fs.readFileSync(filePath, "utf8");
    const run = spawnSync(DOCKER[0], [
        ...DOCKER.slice(1),
        "exec", "-i", CONTAINER,
        "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=1",
    ], { input: sql, encoding: "utf8" });
    if (run.status !== 0) {
        throw new Error(`psql failed for ${path.basename(filePath)}:\n${run.stderr || run.stdout}`);
    }
}

function ensureDocker() {
    const run = spawnSync(DOCKER[0], [...DOCKER.slice(1), "info"], { encoding: "utf8" });
    const combined = `${run.stderr || ""}${run.stdout || ""}`;
    if (run.status !== 0 || combined.includes("permission denied")) {
        console.error("BLOCKER: Docker daemon unavailable. Set DOCKER_BIN if needed (e.g. sudo docker).");
        console.error(combined.trim() || "docker info failed");
        process.exit(2);
    }
}

function startContainer() {
    const exists = spawnSync(DOCKER[0], [...DOCKER.slice(1), "inspect", CONTAINER], { encoding: "utf8" });
    if (exists.status === 0) {
        dockerSh(["start", CONTAINER]);
        return;
    }
    dockerSh(["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PASS}`, "-p", `${PORT}:5432`, IMAGE]);
    for (let i = 0; i < 30; i += 1) {
        const ping = spawnSync(DOCKER[0], [...DOCKER.slice(1), "exec", CONTAINER, "pg_isready", "-U", "postgres"], { encoding: "utf8" });
        if (ping.status === 0) return;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    }
    throw new Error("Postgres container did not become ready.");
}

function main() {
    ensureDocker();
    for (const file of [bootstrap, phase1, phase2, phase4]) {
        if (!fs.existsSync(file)) throw new Error(`Missing migration file: ${file}`);
    }
    startContainer();
    const dbExists = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname='${DB}'`]);
    if (dbExists !== "1") {
        dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-c", `CREATE DATABASE ${DB};`]);
    }
    const idRow = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", `SELECT md5(current_database()::text || '${FINGERPRINT}')`]);
    console.log(`Disposable DB identity: ${idRow.trim()} (${DB} @ localhost:${PORT})`);
    psqlFile(bootstrap);
    psqlFile(phase1);
    psqlFile(phase2);
    psqlFile(phase4);

    const mixtapesOk = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", "SELECT to_regclass('public.mixtapes') IS NOT NULL"]);
    const copyrightOk = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", "SELECT to_regclass('public.copyright_claims') IS NOT NULL"]);
    const dmcaEventsOk = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", "SELECT to_regclass('public.dmca_notice_events') IS NOT NULL"]);
    if (dmcaEventsOk !== "t") {
        throw new Error("Phase 4 tables missing after migration apply.");
    }
    if (mixtapesOk !== "t" || copyrightOk !== "t") {
        throw new Error("Core mixtape tables missing after migration apply.");
    }

    const djPublish = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=0", "-tAc", `
      INSERT INTO auth.users (id) VALUES ('11111111-1111-4111-8111-111111111111') ON CONFLICT DO NOTHING;
      INSERT INTO public.profiles (id, user_id, account_type) VALUES ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','dj') ON CONFLICT DO NOTHING;
      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state)
      VALUES ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','DJ Test','published','dj_continuous','pending','pending_review','clear')
      ON CONFLICT DO NOTHING;
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='22222222-2222-4222-8222-222222222222';
    `]);
    if (djPublish.trim() !== "f") {
        throw new Error(`Expected uncleared DJ mix to be non-public, got: ${djPublish}`);
    }

    const expiredBasis = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=0", "-tAc", `
      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state, allow_public_streaming, rights_basis_code)
      VALUES ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','DJ Expired','published','dj_continuous','cleared','pending_review','clear',true,'expired')
      ON CONFLICT (id) DO UPDATE SET rights_basis_code='expired', copyright_review_status='cleared', allow_public_streaming=true, status='published';
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='33333333-3333-4333-8333-333333333333';
    `]);
    if (expiredBasis.trim() !== "f") {
        throw new Error(`Expected expired rights_basis DJ mix to be non-public, got: ${expiredBasis}`);
    }

    const clearedSynthetic = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=0", "-tAc", `
      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state, allow_public_streaming, rights_basis_code)
      VALUES ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','DJ Cleared Fixture','published','dj_continuous','cleared','rights_holder_authorized','clear',true,'synthetic_test_fixture')
      ON CONFLICT (id) DO UPDATE SET rights_basis_code='synthetic_test_fixture', copyright_review_status='cleared', allow_public_streaming=true, status='published', moderation_state='clear';
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='44444444-4444-4444-8444-444444444444';
    `]);
    if (clearedSynthetic.trim() !== "t") {
        throw new Error(`Expected synthetic cleared fixture to be listable, got: ${clearedSynthetic}`);
    }

    const failRun = spawnSync(DOCKER[0], [...DOCKER.slice(1), "exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=1"], {
        input: "SELECT 1;\nSELECT 1/0;\nSELECT 2;\n",
        encoding: "utf8",
    });
    if (failRun.status === 0) {
        throw new Error("Migration failure recovery: expected psql to abort on divide-by-zero.");
    }
    const afterFail = dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc", "SELECT to_regclass('public.mixtapes') IS NOT NULL"]);
    if (afterFail !== "t") {
        throw new Error("Migration failure recovery: core schema missing after failed statement batch.");
    }

    console.log("run-mixtape-disposable-db.mjs PASS");
}

try {
    main();
}
catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}