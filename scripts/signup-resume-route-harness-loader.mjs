import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SIGNUP_HARNESS_USER_ID = "11111111-1111-4111-8111-111111111111";
const ARTIST_MARKER = "mdb_signup_account_type=artist";

function isFile(filePath) {
    try {
        return statSync(filePath).isFile();
    } catch {
        return false;
    }
}

function resolveLocal(specifier, parentURL) {
    let base = "";
    if (specifier.startsWith("@/")) {
        base = path.join(root, specifier.slice(2));
    } else if (specifier.startsWith("./") || specifier.startsWith("../")) {
        const parent = parentURL ? fileURLToPath(parentURL) : root;
        base = path.resolve(path.dirname(parent), specifier);
    } else {
        return null;
    }
    const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}.mts`, `${base}.js`, `${base}.mjs`];
    for (const candidate of candidates) {
        if (existsSync(candidate) && isFile(candidate)) return pathToFileURL(candidate).href;
    }
    return null;
}

function probe() {
    if (!globalThis.__mdbSignupResumeRouteProbe) {
        globalThis.__mdbSignupResumeRouteProbe = { writes: [] };
    }
    return globalThis.__mdbSignupResumeRouteProbe;
}

function transpileTypeScriptModule(filePath) {
    const source = readFileSync(filePath, "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            esModuleInterop: true,
            jsx: ts.JsxEmit.ReactJSX,
        },
        fileName: filePath,
    });
    return outputText;
}

function chain(table, readResult = { data: null, error: null }) {
    const builder = {
        select() { return builder; },
        eq() { return builder; },
        or() { return builder; },
        in() { return builder; },
        order() { return builder; },
        limit() { return builder; },
        maybeSingle: async () => readResult,
        single: async () => readResult,
        then(resolve, reject) { return Promise.resolve(readResult).then(resolve, reject); },
        insert(row) {
            probe().writes.push({ op: "insert", table, row });
            return builder;
        },
        update(row) {
            probe().writes.push({ op: "update", table, row });
            return builder;
        },
        delete() {
            probe().writes.push({ op: "delete", table });
            return builder;
        },
        upsert(row) {
            probe().writes.push({ op: "upsert", table, row });
            return { select: () => ({ maybeSingle: async () => ({ data: row, error: null }) }), error: null };
        },
    };
    return builder;
}

const foundingMember = {
    user_id: SIGNUP_HARNESS_USER_ID,
    approval_status: "approved",
    invite_id: null,
    social_link: ARTIST_MARKER,
    display_name: "Pending Legal",
};

const mocks = new Map([
    ["/lib/legal-acceptance-service.ts", `
export async function listUserLegalAcceptances() {
  return [];
}
export async function recordLegalAcceptances() {
  return { ok: false, status: 400, error: "harness" };
}
`],
    ["/lib/server-supabase.ts", `
const USER_ID = ${JSON.stringify(SIGNUP_HARNESS_USER_ID)};
function probe() {
  if (!globalThis.__mdbSignupResumeRouteProbe) globalThis.__mdbSignupResumeRouteProbe = { writes: [] };
  return globalThis.__mdbSignupResumeRouteProbe;
}
function chain(table, readResult = { data: null, error: null }) {
  const builder = {
    select() { return builder; },
    eq() { return builder; },
    or() { return builder; },
    in() { return builder; },
    order() { return builder; },
    limit() { return builder; },
    maybeSingle: async () => readResult,
    single: async () => readResult,
    then(resolve, reject) { return Promise.resolve(readResult).then(resolve, reject); },
    insert(row) { probe().writes.push({ op: "insert", table, row }); return builder; },
    update(row) { probe().writes.push({ op: "update", table, row }); return builder; },
    delete() { probe().writes.push({ op: "delete", table }); return builder; },
    upsert(row) {
      probe().writes.push({ op: "upsert", table, row });
      return { select: () => ({ maybeSingle: async () => ({ data: row, error: null }) }), error: null };
    },
  };
  return builder;
}
export const PLATFORM_OWNER_EMAIL = "zudon1226@gmail.com";
export function getErrorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error || "Unknown server error");
}
export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || "").trim());
}
export function isPlatformOwnerEmail() { return false; }
export async function isPlatformOwnerUserId() { return false; }
export function getSupabaseServerClient() {
  return {
    from(table) {
      if (table === "profiles") {
        return chain("profiles", { data: { account_type: "listener", display_name: "Pending Legal" }, error: null });
      }
      if (table === "founding_members") {
        return chain("founding_members", { data: ${JSON.stringify(foundingMember)}, error: null });
      }
      if (table === "user_roles") {
        return chain("user_roles", { data: [], error: null });
      }
      return chain(table, { data: null, error: null });
    },
    auth: {
      admin: {
        getUserById: async () => ({
          data: {
            user: {
              id: USER_ID,
              email: "artist@example.com",
              email_confirmed_at: "2026-01-01T00:00:00.000Z",
              user_metadata: { requestedAccountType: "artist" },
            },
          },
          error: null,
        }),
        updateUserById: async () => ({ error: null }),
      },
    },
    rpc: async () => ({ data: { ok: false }, error: null }),
  };
}
`],
    ["/lib/request-auth.ts", `
const USER_ID = ${JSON.stringify(SIGNUP_HARNESS_USER_ID)};
export function getSessionTokensFromRecord(record) {
  return {
    accessToken: String(record?.accessToken || record?.access_token || "").trim(),
    refreshToken: String(record?.refreshToken || record?.refresh_token || "").trim(),
  };
}
export async function requireMatchingUserId(_request, _route, claimedUserId) {
  const clean = String(claimedUserId || "").trim();
  if (clean !== USER_ID) {
    return { ok: false, status: 403, error: "Authorization bearer token user does not match requested user id." };
  }
  return { ok: true, userId: USER_ID };
}
export async function resolveStrictRequestUserId() { return { userId: USER_ID, error: "" }; }
export async function resolveRequestUserId() { return { userId: USER_ID, error: "" }; }
`],
    ["/lib/admin-auth.ts", `
export function isMissingFoundingSetup() { return false; }
export async function isAdminUserId() { return false; }
`],
    ["/lib/admin-auth-users.ts", `
export async function findAdminUserByEmail() { return null; }
`],
]);

const NEXT_SERVER_SHIM = `
export class NextResponse {
  static json(body, init = {}) {
    const status = init.status ?? 200;
  const headers = { "content-type": "application/json", ...(init.headers || {}) };
    return new Response(JSON.stringify(body), { status, headers });
  }
}
export class NextRequest extends Request {}
`;

export async function resolve(specifier, context, nextResolve) {
    if (specifier === "next/server") {
        return {
            url: `${pathToFileURL(path.join(root, "scripts/signup-resume-route-harness-loader.mjs")).href}#next-server-shim`,
            shortCircuit: true,
        };
    }
    const mapped = resolveLocal(specifier, context.parentURL);
    if (!mapped) return nextResolve(specifier, context);
    return { url: mapped, shortCircuit: true };
}

export async function load(url, context, nextLoad) {
    if (String(url).includes("#next-server-shim")) {
        return { format: "module", source: NEXT_SERVER_SHIM, shortCircuit: true };
    }
    const normalized = url.replace(/\\/g, "/");
    for (const [suffix, source] of mocks) {
        if (normalized.endsWith(suffix)) {
            return { format: "module", source, shortCircuit: true };
        }
    }
    if (!String(url).startsWith("file:")) return nextLoad(url, context);
    const filePath = fileURLToPath(url);
    if (/\.(tsx?|mts)$/i.test(filePath)) {
        return {
            format: "module",
            source: transpileTypeScriptModule(filePath),
            shortCircuit: true,
        };
    }
    return nextLoad(url, context);
}