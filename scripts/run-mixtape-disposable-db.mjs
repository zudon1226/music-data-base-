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

function sh(cmd) {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

function psqlFile(filePath) {
    const sql = fs.readFileSync(filePath, "utf8");
    const run = spawnSync("docker", [
        "exec", "-i", CONTAINER,
        "psql", "-U", "postgres", "-d", DB, "-v", "ON_ERROR_STOP=1",
    ], { input: sql, encoding: "utf8" });
    if (run.status !== 0) {
        throw new Error(`psql failed for ${path.basename(filePath)}:\n${run.stderr || run.stdout}`);
    }
}

function ensureDocker() {
    try {
        sh("docker --version");
    }
    catch {
        console.error("BLOCKER: Docker CLI unavailable.");
        process.exit(2);
    }
}

function startContainer() {
    const exists = spawnSync("docker", ["inspect", CONTAINER], { encoding: "utf8" });
    if (exists.status === 0) {
        sh(`docker start ${CONTAINER}`);
        return;
    }
    sh(`docker run -d --name ${CONTAINER} -e POSTGRES_PASSWORD=${PASS} -p ${PORT}:5432 ${IMAGE}`);
    for (let i = 0; i < 30; i += 1) {
        const ping = spawnSync("docker", ["exec", CONTAINER, "pg_isready", "-U", "postgres"], { encoding: "utf8" });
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
    const dbExists = sh(`docker exec ${CONTAINER} psql -U postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${DB}'"`);
    if (dbExists !== "1") {
        sh(`docker exec ${CONTAINER} psql -U postgres -c "CREATE DATABASE ${DB};"`);
    }
    const idRow = sh(`docker exec ${CONTAINER} psql -U postgres -d ${DB} -tAc "SELECT md5(current_database()::text || '${FINGERPRINT}')"`);
    console.log(`Disposable DB identity: ${idRow.trim()} (${DB} @ localhost:${PORT})`);
    psqlFile(bootstrap);
    psqlFile(phase1);
    psqlFile(phase2);

    const mixtapesOk = sh(`docker exec ${CONTAINER} psql -U postgres -d ${DB} -tAc "SELECT to_regclass('public.mixtapes') IS NOT NULL"`);
    const copyrightOk = sh(`docker exec ${CONTAINER} psql -U postgres -d ${DB} -tAc "SELECT to_regclass('public.copyright_claims') IS NOT NULL"`);
    if (mixtapesOk !== "t" || copyrightOk !== "t") {
        throw new Error("Core mixtape tables missing after migration apply.");
    }

    const djPublish = sh(`docker exec ${CONTAINER} psql -U postgres -d ${DB} -v ON_ERROR_STOP=0 -tAc "
      INSERT INTO auth.users (id) VALUES ('11111111-1111-4111-8111-111111111111') ON CONFLICT DO NOTHING;
      INSERT INTO public.profiles (id, user_id, account_type) VALUES ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','dj') ON CONFLICT DO NOTHING;
      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state)
      VALUES ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','DJ Test','published','dj_continuous','pending','pending_review','clear')
      ON CONFLICT DO NOTHING;
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='22222222-2222-4222-8222-222222222222';
    "`);
    if (djPublish.trim() !== "f") {
        throw new Error(`Expected uncleared DJ mix to be non-public, got: ${djPublish}`);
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