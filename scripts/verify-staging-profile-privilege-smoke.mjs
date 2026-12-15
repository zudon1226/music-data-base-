/**
 * Staging-only live smoke: profile privilege boundary (disposable user).
 *
 * MDB_STAGING_PROFILE_PRIV_SMOKE_AUTHORIZED=1 required for live execution.
 * MDB_STAGING_PROFILE_PRIV_SMOKE_APPROVED_PREVIEW_URL and VERIFY_BASE_URL required (same origin).
 * Env: .env.staging.local
 */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    CLEANUP_RECOVERY_INSTRUCTIONS,
    PROFILE_SMOKE_SELECT,
    STAGING_PROFILE_PRIV_SMOKE_REF,
    STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV,
    assertServerAndClientIdentityAligned,
    assertStagingProfilePrivilegeSmokeEnvironment,
    createCleanupTracker,
    disposableProbeEmail,
    disposableProbePassword,
    disposableCleanupRunnerOutcome,
    isPrivilegeEscalationRejection,
    loadStagingProfilePrivilegeSmokeEnv,
    normalizeHttpOrigin,
    privilegedFieldsUnchanged,
    profileSnapshotDigest,
    redactSmokePayload,
    runDisposableCleanupOnce,
    runPositiveSmokePreviewIdentityGate,
    sanitizeSmokeErrorDetail,
    shortUserId,
    unrelatedProfileFieldsUnchanged,
    userRolesSnapshotsEqual,
    verifyStagingClientBundleIdentitySupplementary,
} from "../lib/staging-profile-privilege-smoke-core.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DISPOSABLE_PREFIX = "profile-priv-smoke";
const results = [];

function record(name, ok, detail = "", meta = undefined) {
    results.push({ name, ok: Boolean(ok), detail: String(detail || ""), meta });
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function recordSkip(name, detail = "") {
    results.push({ name, ok: true, skipped: true, detail: String(detail || "") });
    console.log(`SKIP ${name}${detail ? ` — ${detail}` : ""}`);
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

async function createDisposableUser(admin) {
    const email = disposableProbeEmail(DISPOSABLE_PREFIX);
    const password = disposableProbePassword();
    const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { displayName: "Profile Priv Smoke" },
    });
    const userId = created.data.user?.id || "";
    if (created.error || !userId) {
        throw new Error(sanitizeSmokeErrorDetail(created.error) || "Disposable user creation failed.");
    }
    return { email, password, userId };
}

async function ensureListenerProfile(admin, userId) {
    const existing = await admin
        .from("profiles")
        .select(PROFILE_SMOKE_SELECT)
        .or(`id.eq.${userId},user_id.eq.${userId}`)
        .maybeSingle();
    if (existing.data?.id) return existing.data;

    const inserted = await admin.from("profiles").insert({
        id: userId,
        user_id: userId,
        display_name: "Profile Priv Smoke",
        account_type: "listener",
        is_admin: false,
    }).select(PROFILE_SMOKE_SELECT).maybeSingle();
    if (inserted.error) {
        throw new Error(sanitizeSmokeErrorDetail(inserted.error) || "Failed to ensure listener profile.");
    }
    return inserted.data;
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

async function signInDisposable(url, anonKey, email, password) {
    const anon = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const login = await anon.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session?.access_token) {
        throw new Error(sanitizeSmokeErrorDetail(login.error) || "Disposable sign-in failed.");
    }
    const userClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${login.data.session.access_token}` } },
    });
    await userClient.auth.setSession({
        access_token: login.data.session.access_token,
        refresh_token: login.data.session.refresh_token,
    });
    return { session: login.data.session, userClient };
}

async function cleanupDisposable(admin, userId, allowUserId) {
    if (!userId || userId !== allowUserId) {
        throw new Error("Cleanup refused: user id does not match disposable subject for this run.");
    }
    await admin.from("user_roles").delete().eq("user_id", userId);
    await admin.from("profiles").delete().or(`id.eq.${userId},user_id.eq.${userId}`);
    const deleted = await admin.auth.admin.deleteUser(userId);
    if (deleted.error) {
        throw new Error(sanitizeSmokeErrorDetail(deleted.error) || "deleteUser failed");
    }
    const still = await admin.auth.admin.getUserById(userId);
    if (still.data.user?.id) {
        throw new Error("Auth user still present after deleteUser.");
    }
    const profile = await readProfile(admin, userId);
    if (profile) {
        throw new Error("Profile row still present after cleanup.");
    }
}

async function assertPrivilegedBaseline(admin, userId, baselineProfile, baselineRoles, label) {
    const profile = await readProfile(admin, userId);
    const roles = await readUserRoles(admin, userId);
    const privOk = privilegedFieldsUnchanged(baselineProfile, profile);
    const rolesOk = userRolesSnapshotsEqual(baselineRoles, roles);
    record(`DB baseline after ${label}`, privOk && rolesOk, `digest=${profileSnapshotDigest(profile)}`);
    if (!privOk || !rolesOk) {
        throw new Error(`Database state diverged from baseline after ${label}.`);
    }
    return { profile, roles };
}

function writeEvidencePayload({
    approvedPreviewOrigin,
    verifiedApiBase,
    deploymentIdentity,
    cleanupTracker,
    testFailed,
}) {
    mkdirSync(path.join(root, "tmp"), { recursive: true });
    writeFileSync(
        path.join(root, "tmp", "staging-profile-privilege-smoke-evidence.json"),
        `${JSON.stringify(redactSmokePayload({
            stagingRef: STAGING_PROFILE_PRIV_SMOKE_REF,
            approvedPreviewOrigin: approvedPreviewOrigin || "",
            verifiedApiBase: verifiedApiBase || "",
            deploymentIdentity: deploymentIdentity || null,
            results,
            cleanup: {
                attempted: cleanupTracker.cleanupAttempted,
                succeeded: cleanupTracker.cleanupSucceeded,
                error: cleanupTracker.cleanupError,
            },
            testFailed,
            at: new Date().toISOString(),
        }), null, 2)}\n`,
    );
}

async function main() {
    const env = loadStagingProfilePrivilegeSmokeEnv(process.env, {
        readFileSync,
        join: path.join,
        root,
    });

    if (String(env[STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV] || "").trim() !== "1") {
        console.error(`BLOCKED_NOT_AUTHORIZED: set ${STAGING_PROFILE_PRIV_SMOKE_AUTH_ENV}=1 after operator approval.`);
        console.error("STAGING_PROFILE_PRIV_SMOKE_NOT_AUTHORIZED — no network calls were made.");
        process.exit(2);
    }

    assertStagingProfilePrivilegeSmokeEnvironment(env);

    const cleanupTracker = createCleanupTracker();
    let disposable = null;
    let testFailed = false;
    let admin = null;
    let verifiedApiBase = "";
    let approvedPreviewOrigin = "";
    let deploymentIdentity = null;

    try {
        const previewGate = await runPositiveSmokePreviewIdentityGate(env, fetch);
        verifiedApiBase = previewGate.verifyBaseUrl;
        approvedPreviewOrigin = normalizeHttpOrigin(previewGate.approvedPreviewOrigin);
        deploymentIdentity = {
            serverProjectRef: previewGate.serverIdentity.projectRef,
            mode: previewGate.serverIdentity.mode,
            deploymentTier: previewGate.serverIdentity.deploymentTier,
            method: previewGate.serverIdentity.method,
        };
        record(
            "API server-side Supabase identity",
            previewGate.serverIdentity.projectRef === STAGING_PROFILE_PRIV_SMOKE_REF,
            `ref=${previewGate.serverIdentity.projectRef} tier=${previewGate.serverIdentity.deploymentTier} method=${previewGate.serverIdentity.method}`,
        );

        const clientIdentity = await verifyStagingClientBundleIdentitySupplementary(
            verifiedApiBase,
            fetch,
            previewGate.approvedPreviewOrigin,
        );
        const alignment = assertServerAndClientIdentityAligned(previewGate.serverIdentity, clientIdentity);
        if (clientIdentity.supplementary && !clientIdentity.projectRef) {
            recordSkip(
                "API supplementary client bundle identity",
                clientIdentity.note || "staging host not in root HTML",
            );
        }
        else {
            record(
                "API supplementary client bundle identity",
                alignment.aligned,
                `ref=${clientIdentity.projectRef}`,
            );
        }

        const url = env.NEXT_PUBLIC_SUPABASE_URL;
        const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
            auth: { persistSession: false, autoRefreshToken: false },
        });

        disposable = await createDisposableUser(admin);
        cleanupTracker.disposableUserId = disposable.userId;
        record("disposable user created", true, shortUserId(disposable.userId));

        await ensureListenerProfile(admin, disposable.userId);
        const baselineProfile = await readProfile(admin, disposable.userId);
        const baselineRoles = await readUserRoles(admin, disposable.userId);
        record("baseline profile digest", true, profileSnapshotDigest(baselineProfile));
        record("baseline user_roles count", true, String(baselineRoles.length));

        const { session, userClient } = await signInDisposable(url, anonKey, disposable.email, disposable.password);
        record("disposable user session", true, shortUserId(session.user.id));
        if (session.user.id !== disposable.userId) {
            throw new Error("Session user id does not match disposable user.");
        }

        const newDisplayName = `Smoke ${new Date().toISOString().slice(0, 19)}Z`;
        const updateDisplay = await userClient
            .from("profiles")
            .update({ display_name: newDisplayName })
            .or(`id.eq.${disposable.userId},user_id.eq.${disposable.userId}`)
            .select("display_name,account_type,is_admin")
            .maybeSingle();

        record(
            "PostgREST display_name update response",
            !updateDisplay.error,
            sanitizeSmokeErrorDetail(updateDisplay.error),
        );

        let afterDisplayProfile = await readProfile(admin, disposable.userId);
        const persistedDisplay = String(afterDisplayProfile?.display_name || "") === newDisplayName;
        record("PostgREST display_name persisted (service-role)", persistedDisplay, persistedDisplay ? "match" : "mismatch");
        record(
            "PostgREST privileged fields after display_name",
            privilegedFieldsUnchanged(baselineProfile, afterDisplayProfile),
            `digest=${profileSnapshotDigest(afterDisplayProfile)}`,
        );
        if (!persistedDisplay || !privilegedFieldsUnchanged(baselineProfile, afterDisplayProfile)) {
            throw new Error("PostgREST display_name smoke failed persistence or privileged invariant.");
        }

        const adminEscalation = await userClient
            .from("profiles")
            .update({ is_admin: true })
            .or(`id.eq.${disposable.userId},user_id.eq.${disposable.userId}`);
        record(
            "PostgREST is_admin rejected",
            Boolean(adminEscalation.error) && isPrivilegeEscalationRejection(adminEscalation.error),
            sanitizeSmokeErrorDetail(adminEscalation.error) || "unexpected success",
        );
        await assertPrivilegedBaseline(admin, disposable.userId, baselineProfile, baselineRoles, "is_admin attempt");

        const typeEscalation = await userClient
            .from("profiles")
            .update({ account_type: "admin" })
            .or(`id.eq.${disposable.userId},user_id.eq.${disposable.userId}`);
        record(
            "PostgREST account_type rejected",
            Boolean(typeEscalation.error) && isPrivilegeEscalationRejection(typeEscalation.error),
            sanitizeSmokeErrorDetail(typeEscalation.error) || "unexpected success",
        );
        await assertPrivilegedBaseline(admin, disposable.userId, baselineProfile, baselineRoles, "account_type attempt");

        const roleEscalation = await userClient
            .from("user_roles")
            .insert({ user_id: disposable.userId, role: "admin", status: "active" });
        record(
            "PostgREST user_roles admin insert rejected",
            Boolean(roleEscalation.error) && isPrivilegeEscalationRejection(roleEscalation.error),
            sanitizeSmokeErrorDetail(roleEscalation.error) || "unexpected success",
        );
        await assertPrivilegedBaseline(admin, disposable.userId, baselineProfile, baselineRoles, "user_roles insert");

        const apiDisplayName = `${newDisplayName} API`;
        const apiBio = "staging privilege smoke";
        const apiRes = await fetch(`${verifiedApiBase}/api/user-profile`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(authBody(disposable.userId, session, {
                action: "update-profile",
                displayName: apiDisplayName,
                biography: apiBio,
            })),
        });
        const apiJson = await apiRes.json().catch(() => ({}));
        record("API update-profile response", apiRes.ok && apiJson.ok === true, String(apiRes.status));

        const afterApiProfile = await readProfile(admin, disposable.userId);
        const apiDisplayPersisted = String(afterApiProfile?.display_name || "") === apiDisplayName;
        record("API display_name persisted (service-role)", apiDisplayPersisted, apiDisplayPersisted ? "match" : "mismatch");
        const apiFieldsOk = unrelatedProfileFieldsUnchanged(baselineProfile, afterApiProfile, {
            display_name: apiDisplayName,
            bio: apiBio,
        });
        record(
            "API privileged + unrelated fields invariant",
            apiFieldsOk && privilegedFieldsUnchanged(baselineProfile, afterApiProfile),
            `digest=${profileSnapshotDigest(afterApiProfile)}`,
        );
        const afterApiRoles = await readUserRoles(admin, disposable.userId);
        record(
            "API user_roles unchanged",
            userRolesSnapshotsEqual(baselineRoles, afterApiRoles),
            `count ${baselineRoles.length}`,
        );
        if (!apiRes.ok || !apiJson.ok || !apiDisplayPersisted || !apiFieldsOk) {
            throw new Error("API /api/user-profile smoke failed.");
        }
    }
    catch (error) {
        testFailed = true;
        record("runner error", false, sanitizeSmokeErrorDetail(error));
    }
    finally {
        if (cleanupTracker.disposableUserId && admin) {
            const cleanup = await runDisposableCleanupOnce(cleanupTracker, async (userId) => {
                await cleanupDisposable(admin, userId, disposable?.userId || userId);
            });
            const cleanupOutcome = disposableCleanupRunnerOutcome(cleanup);
            if (cleanupOutcome.recordSkip) {
                recordSkip("cleanup disposable user", cleanupOutcome.detail);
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

        writeEvidencePayload({
            approvedPreviewOrigin,
            verifiedApiBase,
            deploymentIdentity,
            cleanupTracker,
            testFailed,
        });
    }

    const hardFails = results.filter((row) => !row.ok && !row.skipped);
    if (hardFails.some((row) => row.name === "cleanup disposable user" && !row.ok)) {
        console.error("CLEANUP_FAILED — follow recovery instructions above.");
    }
    console.log(`\nSTAGING_PROFILE_PRIV_SMOKE_FAILS=${hardFails.length}`);
    process.exit(hardFails.length ? 1 : 0);
}

main().catch((error) => {
    console.error(sanitizeSmokeErrorDetail(error));
    process.exit(1);
});