export { SUPABASE_AUTH_STORAGE_KEY } from "./auth-session";

import {
    createBiometricGatedAuthStorage,
    setBiometricProtectedMode,
} from "./biometric-session/service";

let biometricStorageEnabled: boolean | null = null;

/** Tracks native enrollment without reading protected session payload. */
export function markSupabaseAuthStorageBiometricMode(enabled: boolean) {
    biometricStorageEnabled = enabled;
    setBiometricProtectedMode(enabled);
}

export function isSupabaseAuthStorageBiometricMode() {
    return biometricStorageEnabled === true;
}

/** Supabase auth session storage adapter (web localStorage or native biometric-gated memory). */
export function createSupabaseAuthStorage(): Storage {
    if (typeof window === "undefined") {
        throw new Error("createSupabaseAuthStorage() requires a browser environment");
    }
    if (biometricStorageEnabled === true) {
        return createBiometricGatedAuthStorage();
    }
    return window.localStorage;
}

/** Native boot — call before the first Supabase client is created. */
export async function prepareSupabaseAuthStorageForNativeBoot(): Promise<"web" | "none" | "locked" | "other_environment"> {
    const { isBiometricSessionPlatform } = await import("./biometric-session/platform");
    if (!(await isBiometricSessionPlatform())) {
        markSupabaseAuthStorageBiometricMode(false);
        return "web";
    }
    const { prepareBiometricColdStart, isBiometricUnlockEnabled } = await import("./biometric-session/service");
    const mode = await prepareBiometricColdStart();
    const enrolled = await isBiometricUnlockEnabled();
    markSupabaseAuthStorageBiometricMode(enrolled);
    return mode;
}