import type { Session } from "@supabase/supabase-js";

export type BiometricEnrollmentRecord = {
    enabled: boolean;
    projectRef: string;
    userId: string;
    enrolledAt: string;
};

/** `other_environment`: an enrollment exists on this install for a different Supabase project. */
export type BiometricEnrollmentScope = "none" | "active" | "other_environment";

export type BiometricSessionPayload = {
    v: typeof import("./constants").BIOMETRIC_SESSION_PAYLOAD_VERSION;
    projectRef: string;
    storageKey: string;
    refreshToken: string;
    accessToken: string;
    expiresAt: number | null;
    userId: string;
};

export type BiometricAvailability = {
    platform: "web" | "ios" | "android" | "unknown";
    native: boolean;
    hardwareAvailable: boolean;
    biometryType: string;
    deviceIsSecure: boolean;
    reason: string;
};

export type BiometricAuthOutcome =
    | { ok: true }
    | { ok: false; code: string; message: string; cancelled?: boolean };

export type BiometricNativePort = {
    getPlatform(): Promise<BiometricAvailability["platform"]>;
    checkAvailability(): Promise<BiometricAvailability>;
    authenticate(reason: string, allowDeviceCredential: boolean): Promise<BiometricAuthOutcome>;
    secureGet(key: string): Promise<string | null>;
    secureSet(key: string, value: string): Promise<void>;
    secureRemove(key: string): Promise<void>;
};

export type BiometricUnlockResult =
    | { ok: true; session: Session }
    | { ok: false; code: string; message: string; cancelled?: boolean };

export type BiometricEnrollResult =
    | { ok: true }
    | { ok: false; code: string; message: string; cancelled?: boolean };