#!/usr/bin/env node
/**
 * Production songs transition verifier with operator env resolution (10S.16).
 * Sources (no secrets logged): MDB_PRODUCTION_* shell vars, clone ../.env.local, repo .env.production.local
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { PRODUCTION_SUPABASE_PROJECT_REF } from "../lib/verify-production-songs-bucket-transition.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cloneRoot = join(root, "..");

function parseEnvFile(path) {
  const env = {};
  if (!existsSync(path)) return env;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^"|"$/g, "");
  }
  return env;
}

function jwtMeta(token) {
  if (!token) return { set: false };
  const synthetic = String(token).includes("synthetic");
  let jwtRef = "";
  let jwtRole = "";
  try {
    const payload = JSON.parse(Buffer.from(String(token).split(".")[1], "base64url").toString("utf8"));
    jwtRef = String(payload.ref || "");
    jwtRole = String(payload.role || "");
  } catch {
    /* ignore */
  }
  return {
    set: true,
    synthetic,
    jwtRef,
    jwtRole,
    productionRef: jwtRef === PRODUCTION_SUPABASE_PROJECT_REF,
  };
}

const files = {
  ...parseEnvFile(join(cloneRoot, ".env.production.local")),
  ...parseEnvFile(join(cloneRoot, ".env.local")),
  ...parseEnvFile(join(root, ".env.production.local")),
};

const merged = {
  NEXT_PUBLIC_SUPABASE_URL:
    process.env.MDB_PRODUCTION_SUPABASE_URL
    || process.env.NEXT_PUBLIC_SUPABASE_URL
    || files.NEXT_PUBLIC_SUPABASE_URL
    || "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY:
    process.env.MDB_PRODUCTION_SUPABASE_ANON_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || files.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || "",
  SUPABASE_SERVICE_ROLE_KEY:
    process.env.MDB_PRODUCTION_SERVICE_ROLE_KEY
    || process.env.SUPABASE_SERVICE_ROLE_KEY
    || files.SUPABASE_SERVICE_ROLE_KEY
    || "",
  VERIFY_OWNER_ACCESS_TOKEN: process.env.VERIFY_OWNER_ACCESS_TOKEN || files.VERIFY_OWNER_ACCESS_TOKEN || "",
  VERIFY_BASE_URL: process.env.VERIFY_BASE_URL || "https://www.digitalmusicdatabase.com",
  EXPECT_SONGS_BUCKET_PRIVATE: process.env.EXPECT_SONGS_BUCKET_PRIVATE || "true",
  PRODUCTION_RESOLVE_PATH_VIA_REST: process.env.PRODUCTION_RESOLVE_PATH_VIA_REST || "true",
};

const svcMeta = jwtMeta(merged.SUPABASE_SERVICE_ROLE_KEY);
const urlOk = merged.NEXT_PUBLIC_SUPABASE_URL.includes(PRODUCTION_SUPABASE_PROJECT_REF);

console.log(
  JSON.stringify({
    id: "operator-env-metadata",
    urlProductionRef: urlOk,
    serviceRole: svcMeta,
    anon: jwtMeta(merged.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    ownerTokenSet: Boolean(String(merged.VERIFY_OWNER_ACCESS_TOKEN).trim()),
  }),
);

if (!urlOk) {
  console.error("BLOCKED: Production Supabase URL missing or wrong ref");
  process.exit(2);
}

const sql = spawnSync(
  "npx",
  [
    "supabase",
    "db",
    "query",
    "--remote=aehuszoadgqtbkxsliyy",
    "--yes",
    "SELECT storage_path FROM public.songs WHERE id='497b9cfd-e752-4060-9528-5134a2ff7f37' LIMIT 1;",
  ],
  { cwd: root, encoding: "utf8", maxBuffer: 2 * 1024 * 1024 },
);

let storagePath = "";
const match = sql.stdout.match(/"storage_path":\s*"([^"]+)"/);
if (match) storagePath = match[1];

const { runProductionSongsBucketTransitionVerifier } = await import(
  "../lib/verify-production-songs-bucket-transition.mjs"
);

const outcome = await runProductionSongsBucketTransitionVerifier(
  { ...process.env, ...merged },
  {
    storagePath,
    expectPrivateBucket: String(merged.EXPECT_SONGS_BUCKET_PRIVATE).toLowerCase() === "true",
  },
);

console.error(
  `\nPRODUCTION_SONGS_BUCKET_TRANSITION_FAILS=${outcome.rows.filter((r) => r.result === "FAIL").length}`,
);
console.error(
  `PRODUCTION_SONGS_BUCKET_TRANSITION_NOT_VERIFIED=${outcome.rows.filter((r) => r.result === "NOT_VERIFIED").length}`,
);
process.exit(outcome.exitCode);