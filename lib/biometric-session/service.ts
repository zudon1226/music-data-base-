import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { resolveSupabaseAuthStorageKey } from "../auth-session";
import { resolveBrowserSupabaseProjectSelection } from "../supabase-config";
import { isBiometricSessionPlatform } from "./platform";
import {
    BIOMETRIC_ENROLLMENT_STORAGE_KEY,
    BIOMETRIC_ENROLL_REASON,
    BIOMETRIC_SESSION_STORAGE_KEY,
    BIOMETRIC_UNLOCK_REASON,
} from "./constants";
import { createCapacitorBiometricNativePort } from "./native-adapters";
import {
    buildSessionPayload,
    parseEnrollmentRecord,
    parseSessionPayload,
    payloadToSupabaseSession,
    supabaseSessionStorageValue,
} from "./session-payload";
import type {
    BiometricEnrollResult,
    BiometricNativePort,
    BiometricUnlockResult,
    BiometricAvailability,
    BiometricEnrollmentRecord,
    BiometricEnrollmentScope,
} from "./types";

let activePort: BiometricNativePort | null = null;
let enrollmentCache: BiometricEnrollmentRecord | null | undefined;
let biometricProtectedMode = false;
let runtimeLocked = false;
let memoryAuthStore = new Map<string, string>();
let memoryUnlocked = true;

export function configureBiometricNativePort(port: BiometricNativePort | null) {
    activePort = port;
    enrollmentCache = undefined;
}

export function resetBiometricSessionRuntimeForTests() {
    activePort = null;
    enrollmentCache = undefined;
    biometricProtectedMode = false;
    runtimeLocked = false;
    memoryAuthStore = new Map();
    memoryUnlocked = true;
}

export function setBiometricProtectedMode(enabled: boolean) {
    biometricProtectedMode = enabled;
}

export function isBiometricProtectedMode() {
    return biometricProtectedMode;
}

async function resolvePort(): Promise<BiometricNativePort | null> {
    if (activePort) {
        return activePort;
    }
    if (!(await isBiometricSessionPlatform())) {
        return null;
    }
    activePort = createCapacitorBiometricNativePort();
    return activePort;
}

/**
 * Secure storage is per app install, but one install can load builds for different Supabase
 * projects (Production vs. staging). Stored tokens must only ever be replayed against the
 * project they were issued by. When the active project cannot be resolved, prior behavior holds.
 */
function enrollmentMatchesActiveProject(enrollment: BiometricEnrollmentRecord) {
    let activeRef = "";
    try {
        activeRef = resolveBrowserSupabaseProjectSelection().projectRef;
    }
    catch {
        return true;
    }
    return !activeRef || activeRef === enrollment.projectRef;
}

function classifyEnrollment(enrollment: BiometricEnrollmentRecord | null): BiometricEnrollmentScope {
    if (!enrollment?.enabled) {
        return "none";
    }
    return enrollmentMatchesActiveProject(enrollment) ? "active" : "other_environment";
}

export function isBiometricMemoryUnlocked() {
    return memoryUnlocked;
}

export function isBiometricRuntimeLocked() {
    return runtimeLocked;
}

export function readBiometricMemoryAuthStore() {
    return memoryAuthStore;
}

export function createBiometricGatedAuthStorage(): Storage {
    const proxy: Storage = {
        get length() {
            return memoryAuthStore.size;
        },
        clear() {
            memoryAuthStore.clear();
        },
        getItem(key: string) {
            if (!memoryUnlocked) {
                return null;
            }
            return memoryAuthStore.get(key) ?? null;
        },
        key(index: number) {
            return [...memoryAuthStore.keys()][index] ?? null;
        },
        removeItem(key: string) {
            memoryAuthStore.delete(key);
            void persistProtectedSessionFromMemory();
        },
        setItem(key: string, value: string) {
            if (!memoryUnlocked) {
                return;
            }
            memoryAuthStore.set(key, value);
            void persistProtectedSessionFromMemory();
        },
    };
    return proxy;
}

async function persistProtectedSessionFromMemory() {
    const port = await resolvePort();
    const enrollment = await readEnrollment();
    if (!port || !enrollment?.enabled || !memoryUnlocked || !enrollmentMatchesActiveProject(enrollment)) {
        return;
    }
    const storageKey = resolveSupabaseAuthStorageKey();
    const raw = memoryAuthStore.get(storageKey);
    if (!raw) {
        return;
    }
    try {
        const parsed = JSON.parse(raw) as { currentSession?: Session } | Session;
        const candidate = "currentSession" in parsed ? parsed.currentSession : parsed;
        if (!candidate || typeof candidate !== "object" || !("refresh_token" in candidate)) {
            return;
        }
        const session = candidate as Session;
        if (!session.refresh_token) {
            return;
        }
        const payload = buildSessionPayload(session, enrollment.projectRef, storageKey);
        if (!payload) {
            return;
        }
        await port.secureSet(BIOMETRIC_SESSION_STORAGE_KEY, JSON.stringify(payload));
    }
    catch {
        // Never log session material.
    }
}

export function stripPlaintextSupabaseAuthFromWebStorage() {
    if (typeof window === "undefined") {
        return;
    }
    for (const storage of [window.localStorage, window.sessionStorage]) {
        for (let index = storage.length - 1; index >= 0; index -= 1) {
            const key = storage.key(index);
            if (key?.startsWith("sb-")) {
                storage.removeItem(key);
            }
        }
    }
}

export function hydrateMemoryFromSession(session: Session) {
    const storageKey = resolveSupabaseAuthStorageKey();
    memoryAuthStore.set(storageKey, supabaseSessionStorageValue(session));
    memoryUnlocked = true;
    runtimeLocked = false;
}

export async function readBiometricAvailability(): Promise<BiometricAvailability> {
    const port = await resolvePort();
    if (!port) {
        return {
            platform: "web",
            native: false,
            hardwareAvailable: false,
            biometryType: "none",
            deviceIsSecure: false,
            reason: "web_only",
        };
    }
    return port.checkAvailability();
}

export async function readEnrollment(): Promise<BiometricEnrollmentRecord | null> {
    if (enrollmentCache !== undefined) {
        return enrollmentCache;
    }
    const port = await resolvePort();
    if (!port) {
        enrollmentCache = null;
        return null;
    }
    const raw = await port.secureGet(BIOMETRIC_ENROLLMENT_STORAGE_KEY);
    enrollmentCache = parseEnrollmentRecord(raw);
    return enrollmentCache;
}

/** Reads only the enrollment record; never the stored session payload. */
export async function readBiometricEnrollmentScope(): Promise<BiometricEnrollmentScope> {
    return classifyEnrollment(await readEnrollment());
}

/** True only for an enrollment that belongs to the active Supabase project. */
export async function isBiometricUnlockEnabled(): Promise<boolean> {
    return (await readBiometricEnrollmentScope()) === "active";
}

/**
 * Another environment's enrollment leaves this one unlocked: nothing here is biometric-protected,
 * and the foreign enrollment and session payload are left untouched.
 */
export async function prepareBiometricColdStart(): Promise<"none" | "locked" | "web" | "other_environment"> {
    const port = await resolvePort();
    if (!port) {
        return "web";
    }
    const scope = classifyEnrollment(await readEnrollment());
    if (scope !== "active") {
        memoryUnlocked = true;
        runtimeLocked = false;
        return scope === "other_environment" ? "other_environment" : "none";
    }
    runtimeLocked = true;
    memoryUnlocked = false;
    memoryAuthStore.clear();
    stripPlaintextSupabaseAuthFromWebStorage();
    return "locked";
}

export async function lockBiometricSession() {
    const enabled = await isBiometricUnlockEnabled();
    if (!enabled) {
        return;
    }
    runtimeLocked = true;
    memoryUnlocked = false;
    memoryAuthStore.clear();
    stripPlaintextSupabaseAuthFromWebStorage();
}

export async function enrollBiometricSession(
    supabase: SupabaseClient,
    projectRef: string,
): Promise<BiometricEnrollResult> {
    const port = await resolvePort();
    if (!port) {
        return { ok: false, code: "web_only", message: "Biometric unlock is only available in the mobile app." };
    }
    const existing = await readEnrollment();
    if (existing?.enabled && (existing.projectRef !== projectRef || !enrollmentMatchesActiveProject(existing))) {
        return {
            ok: false,
            code: "project_mismatch",
            message: "Biometric unlock on this device is set up for a different Music Data Base environment.",
        };
    }
    const availability = await port.checkAvailability();
    if (!availability.hardwareAvailable && !availability.deviceIsSecure) {
        return { ok: false, code: "unavailable", message: "Biometric authentication is not available on this device." };
    }
    const auth = await port.authenticate(BIOMETRIC_ENROLL_REASON, true);
    if (!auth.ok) {
        return { ok: false, code: auth.code, message: auth.message, cancelled: auth.cancelled };
    }
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session?.refresh_token || !session.access_token) {
        return { ok: false, code: "no_session", message: "Sign in with your password before enabling biometric unlock." };
    }
    const userId = String(session.user?.id || "").trim();
    const storageKey = resolveSupabaseAuthStorageKey();
    const payload = buildSessionPayload(session, projectRef, storageKey);
    if (!payload) {
        return { ok: false, code: "invalid_session", message: "Could not prepare session for biometric unlock." };
    }
    const enrollment: BiometricEnrollmentRecord = {
        enabled: true,
        projectRef,
        userId,
        enrolledAt: new Date().toISOString(),
    };
    await port.secureSet(BIOMETRIC_ENROLLMENT_STORAGE_KEY, JSON.stringify(enrollment));
    await port.secureSet(BIOMETRIC_SESSION_STORAGE_KEY, JSON.stringify(payload));
    enrollmentCache = enrollment;
    hydrateMemoryFromSession(session);
    stripPlaintextSupabaseAuthFromWebStorage();
    return { ok: true };
}

export async function unlockBiometricSession(
    supabase: SupabaseClient,
): Promise<BiometricUnlockResult> {
    const port = await resolvePort();
    if (!port) {
        return { ok: false, code: "web_only", message: "Biometric unlock is not available on web." };
    }
    const enrollment = await readEnrollment();
    if (!enrollment?.enabled) {
        return { ok: false, code: "not_enrolled", message: "Biometric unlock is not enabled." };
    }
    if (!enrollmentMatchesActiveProject(enrollment)) {
        return {
            ok: false,
            code: "project_mismatch",
            message: "Biometric unlock was set up for a different Music Data Base environment. Sign in with your password.",
        };
    }
    const auth = await port.authenticate(BIOMETRIC_UNLOCK_REASON, true);
    if (!auth.ok) {
        return { ok: false, code: auth.code, message: auth.message, cancelled: auth.cancelled };
    }
    const raw = await port.secureGet(BIOMETRIC_SESSION_STORAGE_KEY);
    const payload = parseSessionPayload(raw);
    if (!payload) {
        await disableBiometricSession();
        return { ok: false, code: "missing_payload", message: "Stored session is missing. Sign in with your password." };
    }
    if (payload.projectRef !== enrollment.projectRef || payload.userId !== enrollment.userId) {
        await disableBiometricSession();
        return { ok: false, code: "enrollment_mismatch", message: "Biometric enrollment no longer matches this account." };
    }
    const { data, error } = await supabase.auth.setSession({
        access_token: payload.accessToken,
        refresh_token: payload.refreshToken,
    });
    if (error || !data.session?.access_token) {
        await disableBiometricSession();
        return {
            ok: false,
            code: "session_revoked",
            message: "Session expired or was revoked. Sign in with your password.",
        };
    }
    const session = data.session;
    const updatedPayload = buildSessionPayload(session, enrollment.projectRef, payload.storageKey);
    if (updatedPayload) {
        await port.secureSet(BIOMETRIC_SESSION_STORAGE_KEY, JSON.stringify(updatedPayload));
    }
    hydrateMemoryFromSession(session);
    stripPlaintextSupabaseAuthFromWebStorage();
    return { ok: true, session };
}

export async function disableBiometricSession(): Promise<void> {
    const port = await resolvePort();
    enrollmentCache = null;
    memoryUnlocked = true;
    runtimeLocked = false;
    memoryAuthStore.clear();
    if (!port) {
        return;
    }
    await port.secureRemove(BIOMETRIC_SESSION_STORAGE_KEY);
    await port.secureRemove(BIOMETRIC_ENROLLMENT_STORAGE_KEY);
}

export async function clearBiometricProtectedMaterial() {
    await disableBiometricSession();
}

export async function restoreSessionAfterPasswordLogin(
    session: Session,
): Promise<void> {
    const enabled = await isBiometricUnlockEnabled();
    if (!enabled) {
        return;
    }
    hydrateMemoryFromSession(session);
    stripPlaintextSupabaseAuthFromWebStorage();
    await persistProtectedSessionFromMemory();
}