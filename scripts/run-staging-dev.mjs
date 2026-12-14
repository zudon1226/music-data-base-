import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stagingEnvPath = [
    join(root, ".env.staging.local"),
    join(root, "..", ".env.staging.local"),
].find(existsSync);

if (!stagingEnvPath) {
    console.error("Missing .env.staging.local (expected in app root or parent clone root).");
    process.exit(1);
}

const env = { ...process.env, VERCEL_ENV: "preview", VERCEL: "1", PORT: process.env.PORT || "3010" };
for (const line of readFileSync(stagingEnvPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
}

const child = spawn("npm", ["run", "dev", "--", "-p", env.PORT], { env, cwd: root, stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 0));