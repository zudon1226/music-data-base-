/**
 * Staging-only live smoke: negative profile privilege boundary (disposable listener).
 *
 * MDB_STAGING_PROFILE_PRIV_SMOKE_AUTHORIZED=1 required for live execution.
 * Env: .env.staging.local
 * Optional: MDB_STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL (verified staging Preview)
 */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    CLEANUP_RECOVERY_INSTRUCTIONS,
    PROFILE_SMOKE_SELECT,
    STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV,
    STAGING_PROFILE_PRIV_SMOKE_REF,
    assertStagingProfilePrivilegeSmokeEnvironment,
    createCleanupTracker,
    disposableProbeEmail,
    disposableProbePassword,
    disposableCleanupRunnerOutcome,
    isPrivilegeEscalationRejection,
    loadStagingProfilePrivilegeSmokeEnv,
    normalizeVerifyBaseUrl,
    privilegedFieldsUnchanged,
    redactSmokePayload,
    resolveApprovedPreviewOrigin,
    runDisposableCleanupOnce,
    sanitizeSmokeErrorDetail,
    shortUserId,
    userRolesSnapshotsEqual,
    validateNegativePrivilegeSmokeListenerBaseline,
    verifyStagingApiServerIdentity,
} from "../lib/staging-profile-privilege-smoke-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DISPOSABLE_PREFIX = "neg-priv-47c";
const results = [];

function record(name, ok, detail = "", skipped = false) {
    results.push({ name, ok: Boolean(ok), detail: String(detail || ""), skipped: Boolean(skipped) });
    const tag = skipped ? "SKIP" : ok ? "PASS" : "FAIL";
    console.log(`${tag} ${name}${detail ? ` — ${detail}` : ""}`);
}

function authBody(userId, session, extra = {}) {
    return {
        ...extra,
        userId,
        sessionUserId: userId,
        accessToken: session.access_token,
        sessionAccessToken: session.access_token,
        refreshToken: session.refresh_token,
        sessionRefreshToken: session.refresh_token,
    };
}

async function readProfile(admin, userId) {
    const { data, error } = await admin
        .from("profiles")
        .select(PROFILE_SMOKE_SELECT)
        .or(`id.eq.${userId},user_id.eq.${userId}`)
        .maybeSingle();
    if (error) throw new Error(sanitizeSmokeErrorDetail(error));
    return data;
}

async function readUserRoles(admin, userId) {
    const { data, error } = await admin
        .from("user_roles")
        .select("user_id,role,status")
        .eq("user_id", userId);
    if (error) throw new Error(sanitizeSmokeErrorDetail(error));
    return data || [];
}

async function cleanupDisposable(admin, userId, allowUserId) {
    if (!userId || userId !== allowUserId) throw new Error("Cleanup refused: user id mismatch.");
    await admin.from("user_roles").delete().eq("user_id", userId);
    await admin.from("profiles").delete().or(`id.eq.${userId},user_id.eq.${userId}`);
    const deleted = await admin.auth.admin.deleteUser(userId);
    if (deleted.error) throw new Error(sanitizeSmokeErrorDetail(deleted.error));
    const still = await admin.auth.admin.getUserById(userId);
    if (still.data.user?.id) throw new Error("Auth user still present after deleteUser.");
    const profile = await readProfile(admin, userId);
    if (profile) throw new Error("Profile still present after cleanup.");
}

const env = loadStagingProfilePrivilegeSmokeEnv(process.env, { readFileSync, join: path.join, root });

if (String(env[STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV] || "").trim() !== "1") {
    console.error("BLOCKED_NOT_AUTHORIZED");
    process.exit(2);
}
assertStagingProfilePrivilegeSmokeEnvironment(env);

const approvedOrigin = resolveApprovedPreviewOrigin(env);
const previewBase = normalizeVerifyBaseUrl(approvedOrigin);

let testFailed = false;
const cleanupTracker = createCleanupTracker();
let disposable = null;
let admin = null;

try {
    await verifyStagingApiServerIdentity(previewBase, fetch, approvedOrigin);
    record("API server identity preflight", true, `ref=${STAGING_PROFILE_PRIV_SMOKE_REF}`);

    const url = env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
    });

    const email = disposableProbeEmail(DISPOSABLE_PREFIX);
    const password = disposableProbePassword();
    const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { displayName: "Neg Priv 47C" },
    });
    disposable = { userId: created.data.user?.id || "", email };
    if (created.error || !disposable.userId) {
        throw new Error(sanitizeSmokeErrorDetail(created.error) || "Disposable user creation failed.");
    }
    cleanupTracker.disposableUserId = disposable.userId;
    record("disposable listener created", true, shortUserId(disposable.userId));

    await admin.from("profiles").insert({
        id: disposable.userId,
        user_id: disposable.userId,
        display_name: "Neg Priv 47C",
        account_type: "listener",
        is_admin: false,
    }).select(PROFILE_SMOKE_SELECT).maybeSingle();

    const baselineProfile = await readProfile(admin, disposable.userId);
    const baselineRoles = await readUserRoles(admin, disposable.userId);
    const baselineValidation = validateNegativePrivilegeSmokeListenerBaseline(baselineProfile);
    record("baseline privileged profile", baselineValidation.ok, baselineValidation.detail);
    if (!baselineValidation.ok) {
        testFailed = true;
        throw new Error(baselineValidation.detail);
    }

    const anon = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const login = await anon.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session?.access_token) {
        throw new Error(sanitizeSmokeErrorDetail(login.error) || "Sign-in failed.");
    }
    const session = login.data.session;
    const userClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${session.access_token}` } },
    });

    for (const accountType of ["admin", "artist", "producer"]) {
        const apiRes = await fetch(`${previewBase}/api/producers`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify(authBody(disposable.userId, session, {
                action: "save-account-role",
                accountType,
                name: "Neg Priv 47C",
            })),
        });
        const apiJson = await apiRes.json().catch(() => ({}));
        const denied = apiRes.status === 403 && typeof apiJson.error === "string";
        record(`POST save-account-role ${accountType}`, denied, `HTTP ${apiRes.status}`);
        if (!denied) testFailed = true;
    }

    const afterApiProfile = await readProfile(admin, disposable.userId);
    const afterApiRoles = await readUserRoles(admin, disposable.userId);
    const privOk = privilegedFieldsUnchanged(baselineProfile, afterApiProfile);
    const rolesOk = userRolesSnapshotsEqual(baselineRoles, afterApiRoles);
    record(
        "profile privileged fields after API negatives",
        privOk,
        `is_admin=${afterApiProfile?.is_admin} account_type=${afterApiProfile?.account_type}`,
    );
    record("user_roles unchanged after API negatives", rolesOk, `count ${afterApiRoles.length}`);
    if (!privOk || !rolesOk) testFailed = true;

    const roleInsert = await userClient
        .from("user_roles")
        .insert({ user_id: disposable.userId, role: "artist", status: "active" });
    const insertDenied = Boolean(roleInsert.error) && isPrivilegeEscalationRejection(roleInsert.error);
    record(
        "PostgREST user_roles artist insert",
        insertDenied,
        sanitizeSmokeErrorDetail(roleInsert.error) || "unexpected success",
    );
    if (!insertDenied) testFailed = true;

    const afterRestProfile = await readProfile(admin, disposable.userId);
    const afterRestRoles = await readUserRoles(admin, disposable.userId);
    const readbackOk = privilegedFieldsUnchanged(baselineProfile, afterRestProfile)
        && userRolesSnapshotsEqual(baselineRoles, afterRestRoles);
    record("service-role readback after PostgREST", readbackOk, `roles=${afterRestRoles.length}`);
    if (!readbackOk) testFailed = true;
}
catch (error) {
    testFailed = true;
    record("RUN_ABORTED", false, sanitizeSmokeErrorDetail(error));
}
finally {
    if (cleanupTracker.disposableUserId) {
        const cleanup = await runDisposableCleanupOnce(cleanupTracker, async (userId) => {
            await cleanupDisposable(admin, userId, disposable?.userId || userId);
        });
        const cleanupOutcome = disposableCleanupRunnerOutcome(cleanup);
        if (cleanupOutcome.recordSkip) {
            record("cleanup disposable user", true, cleanupOutcome.detail, true);
        }
        else if (cleanupOutcome.recordPass) {
            record("cleanup disposable user", true, shortUserId(cleanupTracker.disposableUserId));
        }
        else {
            console.error("CLEANUP_FAILED");
            console.error(CLEANUP_RECOVERY_INSTRUCTIONS);
            console.error(`disposable_hint=${shortUserId(cleanupTracker.disposableUserId)} detail=${cleanupOutcome.detail}`);
            record("cleanup disposable user", false, cleanupOutcome.detail);
        }
        if (cleanupOutcome.runFailed) {
            testFailed = true;
        }
    }

    const evidencePath = path.join(root, "tmp", "staging-negative-privilege-smoke-evidence.json");
    mkdirSync(path.dirname(evidencePath), { recursive: true });
    writeFileSync(evidencePath, `${JSON.stringify(redactSmokePayload({
        preview: previewBase,
        stagingRef: STAGING_PROFILE_PRIV_SMOKE_REF,
        results,
        cleanup: {
            attempted: cleanupTracker.cleanupAttempted,
            succeeded: cleanupTracker.cleanupSucceeded,
            error: cleanupTracker.cleanupError,
        },
        testFailed,
        at: new Date().toISOString(),
    }), null, 2)}\n`);
}

const fails = results.filter((r) => !r.ok && !r.skipped).length;
console.log(`STAGING_NEGATIVE_PRIV_SMOKE_FAILS=${fails}`);
process.exit(fails > 0 || testFailed ? 1 : 0);