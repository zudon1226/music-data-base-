/** True when running inside a Capacitor native WebView (not mobile Safari/Chrome alone). */
export function isBrowserEnvironment() {
    return typeof window !== "undefined";
}

export async function readCapacitorNativePlatform(): Promise<boolean> {
    if (!isBrowserEnvironment()) {
        return false;
    }
    try {
        const { Capacitor } = await import("@capacitor/core");
        return Capacitor.isNativePlatform();
    }
    catch {
        return false;
    }
}

/** Biometric unlock is only offered on Capacitor iOS/Android — never in desktop/mobile web. */
export async function isBiometricSessionPlatform(): Promise<boolean> {
    if (!isBrowserEnvironment()) {
        return false;
    }
    return readCapacitorNativePlatform();
}