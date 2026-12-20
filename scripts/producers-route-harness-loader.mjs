import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PRODUCERS_HARNESS_USER_ID = "11111111-1111-4111-8111-111111111111";
export const PRODUCERS_HARNESS_OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
/** Harness-only request persona (read by mocked server-supabase; not used in application code). */
export const PRODUCERS_HARNESS_PERSONA_LISTENER = "listener";
export const PRODUCERS_HARNESS_PERSONA_FOUNDING_LISTENER = "founding_listener";
export const PRODUCERS_HARNESS_PERSONA_PLATFORM_OWNER = "platform_owner";
export const PRODUCERS_HARNESS_PERSONA_UNCONFIRMED_OWNER_EMAIL = "unconfirmed_owner_email";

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
    if (!globalThis.__mdbProducersRouteProbe) {
        globalThis.__mdbProducersRouteProbe = { writes: [] };
    }
    return globalThis.__mdbProducersRouteProbe;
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
            return {
                select: () => ({
                    maybeSingle: async () => ({ data: row, error: null }),
                    single: async () => ({ data: row, error: null }),
                }),
                error: null,
            };
        },
    };
    return builder;
}

const mocks = new Map([
    ["/lib/server-supabase.ts", `
const USER_ID = ${JSON.stringify(PRODUCERS_HARNESS_USER_ID)};
function probe() {
  if (!globalThis.__mdbProducersRouteProbe) globalThis.__mdbProducersRouteProbe = { writes: [] };
  return globalThis.__mdbProducersRouteProbe;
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
      return {
        select: () => ({
          maybeSingle: async () => ({ data: row, error: null }),
          single: async () => ({ data: row, error: null }),
        }),
        error: null,
      };
    },
  };
  return builder;
}
export const PLATFORM_OWNER_EMAIL = "zudon1226@gmail.com";
function readHarnessPersona() {
  const cfg = globalThis.__mdbProducersRouteHarness;
  if (cfg && typeof cfg.persona === "string") return cfg.persona;
  return ${JSON.stringify("listener")};
}
export function getErrorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error || "Unknown server error");
}
export function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || "").trim());
}
export function isPlatformOwnerEmail(email) {
  return String(email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL;
}
export function isConfirmedPlatformOwnerUser(user) {
  if (!user || !isPlatformOwnerEmail(user.email)) return false;
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}
export async function isPlatformOwnerUserId() { return false; }
export function getPublicSiteUrl() { return "http://127.0.0.1:3000"; }
export function getSupabaseLibraryClient() { return getSupabaseServerClient(); }
export function getSupabaseServerClient() {
  return {
    from(table) {
      if (table === "profiles") {
        return chain(table, { data: { account_type: "listener", is_admin: false, display_name: "Listener" }, error: null });
      }
      if (table === "user_roles") {
        return chain(table, { data: [], error: null });
      }
      if (table === "founding_members") {
        const foundingData = readHarnessPersona() === ${JSON.stringify("founding_listener")}
          ? { user_id: USER_ID }
          : null;
        return chain(table, { data: foundingData, error: null });
      }
      if (table === "producer_profiles") {
        return chain(table, { data: null, error: null });
      }
      return chain(table, { data: null, error: null });
    },
    auth: {
      admin: {
        getUserById: async () => {
          const persona = readHarnessPersona();
          const ownerAddress = persona === ${JSON.stringify("platform_owner")}
            || persona === ${JSON.stringify("unconfirmed_owner_email")};
          const email = ownerAddress ? PLATFORM_OWNER_EMAIL : "listener@example.com";
          const email_confirmed_at = persona === ${JSON.stringify("unconfirmed_owner_email")}
            ? null
            : "2020-01-01T00:00:00.000Z";
          return {
            data: { user: { id: USER_ID, email, email_confirmed_at, user_metadata: {} } },
            error: null,
          };
        },
        updateUserById: async () => ({ data: { user: { id: USER_ID } }, error: null }),
      },
    },
  };
}
export async function safeSelect() { return []; }
`],
    ["/lib/request-auth.ts", `
const USER_ID = ${JSON.stringify(PRODUCERS_HARNESS_USER_ID)};
export const ACCESS_TOKEN_BODY_KEYS = ["accessToken", "sessionAccessToken", "access_token"];
export const REFRESH_TOKEN_BODY_KEYS = ["refreshToken", "sessionRefreshToken", "refresh_token"];
export function getRecordString(record, keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}
export function getSessionTokensFromRecord(record) {
  return {
    accessToken: getRecordString(record, ACCESS_TOKEN_BODY_KEYS),
    refreshToken: getRecordString(record, REFRESH_TOKEN_BODY_KEYS),
  };
}
export function getBearerToken(request) {
  const authorization = request.headers.get("authorization") || "";
  const parts = authorization.split(/\\s+/);
  return parts[1] || "";
}
export async function resolveStrictRequestUserId() { return { userId: USER_ID, error: "" }; }
export async function resolveRequestUserId() { return { userId: USER_ID, error: "" }; }
export async function requireMatchingUserId(request, _route, claimedUserId, options = {}) {
  const bearer = request.headers.get("authorization") || "";
  const tokenInBody = String(options.accessToken || "").trim();
  if (!bearer.trim() && !tokenInBody) {
    return { ok: false, status: 401, error: "Missing or invalid Authorization bearer token." };
  }
  const clean = String(claimedUserId || "").trim();
  if (!clean) {
    return { ok: false, status: 401, error: "Missing user id." };
  }
  if (clean !== USER_ID) {
    return { ok: false, status: 403, error: "Authorization bearer token user does not match requested user id." };
  }
  return { ok: true, userId: USER_ID };
}
export async function optionalMatchingUserId() { return { userId: USER_ID, error: "" }; }
`],
    ["/lib/admin-auth.ts", `
export function isMissingFoundingSetup() { return false; }
export async function isAdminUserId() { return false; }
export async function requireAdminUserId() { return { ok: false, status: 403, error: "Admin permission is required." }; }
export async function requireAuthenticatedPlatformOwner() { return { ok: false, status: 403, error: "harness" }; }
`],
    ["/lib/admin-auth-users.ts", `
export async function findAdminUserByEmail() { return null; }
`],
    ["/lib/supabase-config.ts", `
export function readSupabaseProjectUrl() { return "https://example.supabase.co"; }
export function readSupabaseAnonKey() { return "anon-test-key"; }
export const PREVIEW_STAGING_SUPABASE_PROJECT_REF = "harness-staging-ref";
export function resolveServerSupabaseProjectSelection() {
  return { mode: "production", projectRef: "harness-production-ref", projectUrl: "https://example.supabase.co" };
}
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
            url: `${pathToFileURL(path.join(root, "scripts/producers-route-harness-loader.mjs")).href}#next-server-shim`,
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