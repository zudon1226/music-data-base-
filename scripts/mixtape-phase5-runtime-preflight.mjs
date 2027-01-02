#!/usr/bin/env node
/**
 * Read-only environment report for disposable mixtape DB work.
 * Does not modify host security settings.
 */
import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";

function tryCmd(cmd) {
    try {
        return { ok: true, output: execSync(cmd, { encoding: "utf8" }).trim() };
    }
    catch (error) {
        const e = error;
        return { ok: false, output: String(e.stderr || e.stdout || e.message || error).trim() };
    }
}

const id = tryCmd("id");
const dockerVersion = tryCmd("docker --version");
const dockerInfo = tryCmd("docker info 2>&1 | head -5");
const sudoDocker = spawnSync("sudo", ["-n", "docker", "info"], { encoding: "utf8" });
const sock = fs.existsSync("/var/run/docker.sock");
let sockStat = "";
try {
    sockStat = execSync("ls -la /var/run/docker.sock", { encoding: "utf8" }).trim();
}
catch {
    sockStat = "unavailable";
}
const dockerGroup = tryCmd("getent group docker");
const podman = tryCmd("podman --version");
const psql = tryCmd("psql --version");
const supabase = tryCmd("supabase --version");

const blockers = [];
const dockerDenied = !dockerInfo.ok || /permission denied/i.test(dockerInfo.output);
if (dockerDenied) {
    blockers.push("docker_daemon_socket_denied");
}
if (sudoDocker.status !== 0) {
    blockers.push("passwordless_sudo_docker_unavailable");
}
if (!psql.ok) {
    blockers.push("no_host_postgresql_client");
}
if (!podman.ok) {
    blockers.push("podman_not_installed");
}

const report = {
    user: id.output,
    dockerCli: dockerVersion.output,
    dockerDaemon: dockerInfo.output,
    dockerSocket: sockStat,
    dockerGroup,
    passwordlessSudoDocker: sudoDocker.status === 0,
    podman: podman.output || podman.ok,
    psql: psql.output || null,
    supabaseCli: supabase.output || null,
    simplestSafePath: blockers.includes("docker_daemon_socket_denied")
        ? "Operator adds user to docker group (requires re-login) OR runs scripts with: DOCKER_BIN='sudo docker' (interactive sudo password)."
        : "node scripts/run-mixtape-disposable-db.mjs",
    blockers,
};

console.log(JSON.stringify(report, null, 2));
if (blockers.length && blockers.every((b) => b !== "docker_daemon_socket_denied")) {
    process.exit(0);
}
if (blockers.includes("docker_daemon_socket_denied")) {
    console.error("mixtape-phase5-runtime-preflight: BLOCKED on docker socket (see report).");
    process.exit(2);
}
console.log("mixtape-phase5-runtime-preflight: OK");