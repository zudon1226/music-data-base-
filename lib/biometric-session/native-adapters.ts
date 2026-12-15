import type { BiometricAuthOutcome, BiometricAvailability, BiometricNativePort } from "./types";

function mapBiometryType(raw: unknown) {
    return typeof raw === "string" ? raw : "unknown";
}

/** Production native port — lazy-loads Capacitor plugins (native shell only). */
export function createCapacitorBiometricNativePort(): BiometricNativePort {
    return {
        async getPlatform() {
            const { Capacitor } = await import("@capacitor/core");
            const platform = Capacitor.getPlatform();
            if (platform === "ios" || platform === "android") {
                return platform;
            }
            return "unknown";
        },
        async checkAvailability() {
            const platform = await this.getPlatform();
            if (platform === "unknown") {
                return {
                    platform: "unknown",
                    native: false,
                    hardwareAvailable: false,
                    biometryType: "none",
                    deviceIsSecure: false,
                    reason: "not_native",
                };
            }
            const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
            const info = await BiometricAuth.checkBiometry();
            return {
                platform,
                native: true,
                hardwareAvailable: Boolean(info.isAvailable),
                biometryType: mapBiometryType(info.biometryType),
                deviceIsSecure: Boolean(info.deviceIsSecure),
                reason: info.reason || "",
            } satisfies BiometricAvailability;
        },
        async authenticate(reason, allowDeviceCredential) {
            try {
                const { BiometricAuth } = await import("@aparajita/capacitor-biometric-auth");
                await BiometricAuth.authenticate({
                    reason,
                    allowDeviceCredential,
                });
                return { ok: true } satisfies BiometricAuthOutcome;
            }
            catch (error) {
                const err = error as { code?: string; message?: string };
                const code = String(err?.code || "authentication_failed");
                const message = String(err?.message || "Biometric authentication failed");
                const cancelled = code === "userCancel" || code === "user_cancel" || code === "systemCancel";
                return { ok: false, code, message, cancelled };
            }
        },
        async secureGet(key) {
            const { SecureStorage } = await import("@aparajita/capacitor-secure-storage");
            const value = await SecureStorage.get(key);
            if (value === null || value === undefined) {
                return null;
            }
            if (typeof value === "string") {
                return value;
            }
            return JSON.stringify(value);
        },
        async secureSet(key, value) {
            const { SecureStorage } = await import("@aparajita/capacitor-secure-storage");
            await SecureStorage.set(key, value);
        },
        async secureRemove(key) {
            const { SecureStorage } = await import("@aparajita/capacitor-secure-storage");
            await SecureStorage.remove(key);
        },
    };
}