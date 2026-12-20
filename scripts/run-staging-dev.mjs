import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatPreflightReport, runStagingPreflight } from "../lib/android-staging-isolation.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const preflight = runStagingPreflight(root, process.env);
for (const line of formatPreflightReport(preflight)) console.log(line);
if (!preflight.ok) {
    console.error("Staging preflight failed; dev server not started.");
    process.exit(1);
}

const { command, args, env } = preflight.plan;
const child = spawn(command, args, { env, cwd: root, stdio: "inherit", shell: process.platform === "win32" });
child.on("exit", (code) => process.exit(code ?? 0));
