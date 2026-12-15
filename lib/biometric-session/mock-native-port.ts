import type { BiometricAuthOutcome, BiometricAvailability, BiometricNativePort } from "./types";

export type MockBiometricState = {
    platform: BiometricAvailability["platform"];
    hardwareAvailable: boolean;
    deviceIsSecure: boolean;
    secureStore: Map<string, string>;
    authenticateShouldFail: boolean;
    authenticateCancelled: boolean;
    unavailable: boolean;
};

export function createMockBiometricNativePort(
    initial?: Partial<MockBiometricState>,
): { port: BiometricNativePort; state: MockBiometricState } {
    const state: MockBiometricState = {
        platform: "ios",
        hardwareAvailable: true,
        deviceIsSecure: true,
        secureStore: new Map<string, string>(),
        authenticateShouldFail: false,
        authenticateCancelled: false,
        unavailable: false,
        ...initial,
    };

    const port: BiometricNativePort = {
        async getPlatform() {
            return state.platform;
        },
        async checkAvailability() {
            if (state.unavailable) {
                return {
                    platform: state.platform,
                    native: state.platform !== "web",
                    hardwareAvailable: false,
                    biometryType: "none",
                    deviceIsSecure: state.deviceIsSecure,
                    reason: state.unavailable ? "unavailable" : "",
                };
            }
            return {
                platform: state.platform,
                native: state.platform !== "web",
                hardwareAvailable: state.hardwareAvailable,
                biometryType: state.hardwareAvailable ? "mockBiometry" : "none",
                deviceIsSecure: state.deviceIsSecure,
                reason: "",
            };
        },
        async authenticate() {
            if (state.authenticateCancelled) {
                return { ok: false, code: "user_cancel", message: "Cancelled", cancelled: true };
            }
            if (state.authenticateShouldFail) {
                return { ok: false, code: "authentication_failed", message: "Failed" };
            }
            return { ok: true };
        },
        async secureGet(key) {
            return state.secureStore.get(key) ?? null;
        },
        async secureSet(key, value) {
            state.secureStore.set(key, value);
        },
        async secureRemove(key) {
            state.secureStore.delete(key);
        },
    };

    return { port, state };
}

export function assertMockAuthOk(outcome: BiometricAuthOutcome) {
    if (!outcome.ok) {
        throw new Error(outcome.message || outcome.code);
    }
}