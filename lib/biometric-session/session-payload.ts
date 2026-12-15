import type { Session } from "@supabase/supabase-js";
import {
    BIOMETRIC_SESSION_PAYLOAD_VERSION,
} from "./constants";
import type { BiometricEnrollmentRecord, BiometricSessionPayload } from "./types";

export function buildSessionPayload(
    session: Session,
    projectRef: string,
    storageKey: string,
): BiometricSessionPayload | null {
    const refreshToken = String(session.refresh_token || "").trim();
    const accessToken = String(session.access_token || "").trim();
    const userId = String(session.user?.id || "").trim();
    if (!refreshToken || !accessToken || !userId || !projectRef || !storageKey) {
        return null;
    }
    return {
        v: BIOMETRIC_SESSION_PAYLOAD_VERSION,
        projectRef,
        storageKey,
        refreshToken,
        accessToken,
        expiresAt: typeof session.expires_at === "number" ? session.expires_at : null,
        userId,
    };
}

export function parseEnrollmentRecord(raw: string | null): BiometricEnrollmentRecord | null {
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as BiometricEnrollmentRecord;
        if (!parsed?.enabled || !parsed.projectRef || !parsed.userId) {
            return null;
        }
        return parsed;
    }
    catch {
        return null;
    }
}

export function parseSessionPayload(raw: string | null): BiometricSessionPayload | null {
    if (!raw) {
        return null;
    }
    try {
        const parsed = JSON.parse(raw) as BiometricSessionPayload;
        if (parsed?.v !== BIOMETRIC_SESSION_PAYLOAD_VERSION) {
            return null;
        }
        if (!parsed.refreshToken || !parsed.accessToken || !parsed.userId || !parsed.storageKey) {
            return null;
        }
        return parsed;
    }
    catch {
        return null;
    }
}

export function payloadToSupabaseSession(payload: BiometricSessionPayload): Session {
    const expiresAt = payload.expiresAt ?? undefined;
    const expiresIn = typeof expiresAt === "number"
        ? Math.max(0, expiresAt - Math.floor(Date.now() / 1000))
        : 3600;
    return {
        access_token: payload.accessToken,
        refresh_token: payload.refreshToken,
        expires_at: expiresAt,
        expires_in: expiresIn,
        token_type: "bearer",
        user: { id: payload.userId } as Session["user"],
    };
}

export function supabaseSessionStorageValue(session: Session) {
    return JSON.stringify({
        currentSession: session,
        expiresAt: session.expires_at ?? null,
    });
}