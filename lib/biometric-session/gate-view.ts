import type { BiometricEnrollmentScope } from "./types";

export type BiometricGateView = "hidden" | "unlock" | "other_environment";

export function resolveBiometricGateView(input: {
    scope: BiometricEnrollmentScope;
    runtimeLocked: boolean;
    isAuthenticated: boolean;
    otherEnvironmentDismissed: boolean;
}): BiometricGateView {
    if (input.isAuthenticated) {
        return "hidden";
    }
    if (input.scope === "active") {
        return input.runtimeLocked ? "unlock" : "hidden";
    }
    if (input.scope === "other_environment" && !input.otherEnvironmentDismissed) {
        return "other_environment";
    }
    return "hidden";
}
