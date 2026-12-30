import { spawnSync } from "node:child_process";

export const CONTAINER = "mdb-mixtape-disposable-pg";
export const PORT = Number(process.env.MIXTAPE_DISPOSABLE_PG_PORT || 55432);
export const DB = "mdb_mixtape_disposable";
export const FINGERPRINT = "mdb-mixtape-disposable-v1";
const FORBIDDEN_PORTS = new Set([54322, 54321, 5432]);

const DOCKER = (process.env.DOCKER_BIN || "docker").trim().split(/\s+/);

export function dockerSh(args) {
    const run = spawnSync(DOCKER[0], [...DOCKER.slice(1), ...args], { encoding: "utf8" });
    if (run.status !== 0) {
        throw new Error(run.stderr || run.stdout || `docker command failed: ${args.join(" ")}`);
    }
    return (run.stdout || "").trim();
}

export function dockerPsql(sql, { db = DB, onErrorStop = true, tuplesOnly = false, user = "postgres" } = {}) {
    const psqlArgs = ["-U", user, "-d", db, "-v", `ON_ERROR_STOP=${onErrorStop ? 1 : 0}`];
    if (tuplesOnly) psqlArgs.push("-t", "-A");
    const run = spawnSync(DOCKER[0], [
        ...DOCKER.slice(1),
        "exec", "-i", CONTAINER,
        "psql", ...psqlArgs,
    ], { input: sql, encoding: "utf8" });
    return {
        ok: run.status === 0,
        stdout: (run.stdout || "").trim(),
        stderr: (run.stderr || "").trim(),
        status: run.status ?? 1,
    };
}

export function assertDisposableIsolation() {
    if (CONTAINER !== "mdb-mixtape-disposable-pg") {
        throw new Error(`Refusing non-disposable container name: ${CONTAINER}`);
    }
    if (DB !== "mdb_mixtape_disposable") {
        throw new Error(`Refusing non-disposable database name: ${DB}`);
    }
    if (FORBIDDEN_PORTS.has(PORT)) {
        throw new Error(`Refusing port ${PORT} (overlaps local Supabase / default Postgres).`);
    }
    const image = dockerSh(["inspect", CONTAINER, "--format", "{{.Config.Image}}"]);
    if (!/postgres/i.test(image)) {
        throw new Error(`Container image is not Postgres: ${image}`);
    }
}

export function disposableDbIdentity() {
    return dockerSh([
        "exec", CONTAINER, "psql", "-U", "postgres", "-d", DB, "-tAc",
        `SELECT md5(current_database()::text || '${FINGERPRINT}')`,
    ]);
}

export const RLS_PROBE_USER = "mixtape_rls_probe";
export const RLS_PROBE_PASSWORD = "mixtape_disposable_rls_only";

export function resetDisposableDatabase() {
    dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB}' AND pid <> pg_backend_pid();`]);
    dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
        `DROP DATABASE IF EXISTS ${DB};`]);
    dockerSh(["exec", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c",
        `CREATE DATABASE ${DB};`]);
}