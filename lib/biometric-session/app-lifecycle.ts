import { isBiometricSessionPlatform } from "./platform";
import { isBiometricUnlockEnabled, lockBiometricSession } from "./service";

/** Re-lock protected session when the native app moves to background. */
export async function registerBiometricAppLifecycleLock(): Promise<() => void> {
    if (!(await isBiometricSessionPlatform())) {
        return () => undefined;
    }
    const { App } = await import("@capacitor/app");
    const handle = await App.addListener("appStateChange", ({ isActive }) => {
        if (isActive) {
            return;
        }
        void (async () => {
            if (await isBiometricUnlockEnabled()) {
                await lockBiometricSession();
            }
        })();
    });
    return () => {
        void handle.remove();
    };
}