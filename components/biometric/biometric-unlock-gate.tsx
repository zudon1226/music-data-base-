"use client";

import { useCallback, useEffect, useState } from "react";
import { resolveBiometricGateView, type BiometricGateView } from "@/lib/biometric-session/gate-view";
import {
    disableBiometricSession,
    isBiometricRuntimeLocked,
    readBiometricEnrollmentScope,
    unlockBiometricSession,
} from "@/lib/biometric-session/service";
import { useDesktopAuthState } from "@/lib/desktop-auth-state";
import { getDesktopSupabaseClient } from "@/lib/supabase";

export function BiometricUnlockGate() {
    const { restoreSession, authReady, isAuthenticated } = useDesktopAuthState();
    const [view, setView] = useState<BiometricGateView>("hidden");
    const [otherEnvironmentDismissed, setOtherEnvironmentDismissed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (!authReady) {
            return;
        }
        let cancelled = false;
        const loadVisibility = async () => {
            const scope = await readBiometricEnrollmentScope();
            if (cancelled) return;
            setView(resolveBiometricGateView({
                scope,
                runtimeLocked: isBiometricRuntimeLocked(),
                isAuthenticated,
                otherEnvironmentDismissed,
            }));
        };
        void loadVisibility();
        return () => {
            cancelled = true;
        };
    }, [authReady, isAuthenticated, otherEnvironmentDismissed]);

    const handleUnlock = useCallback(async () => {
        setBusy(true);
        setError("");
        try {
            const supabase = getDesktopSupabaseClient();
            const result = await unlockBiometricSession(supabase);
            if (!result.ok) {
                if (result.code === "project_mismatch") {
                    setView("other_environment");
                    return;
                }
                if (!result.cancelled) {
                    setError(result.message);
                }
                return;
            }
            restoreSession(result.session);
            setView("hidden");
        }
        catch {
            setError("Biometric unlock failed. Try your password instead.");
        }
        finally {
            setBusy(false);
        }
    }, [restoreSession]);

    const handleUsePassword = useCallback(async () => {
        setBusy(true);
        setError("");
        try {
            await disableBiometricSession();
            setView("hidden");
        }
        finally {
            setBusy(false);
        }
    }, []);

    const handleContinueWithPassword = useCallback(() => {
        setError("");
        setOtherEnvironmentDismissed(true);
        setView("hidden");
    }, []);

    if (view === "hidden") {
        return null;
    }

    return (
        <div
            className="mdb-biometric-unlock-gate"
            role="dialog"
            aria-modal="true"
            aria-labelledby="mdb-biometric-unlock-title"
            style={{
                position: "fixed",
                inset: 0,
                zIndex: 100000,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "rgba(0,0,0,0.72)",
                padding: "1.25rem",
            }}
        >
            {view === "other_environment" ? (
                <div className="profile-save" style={{ maxWidth: "24rem", width: "100%" }}>
                    <h2 id="mdb-biometric-unlock-title">Biometric unlock unavailable here</h2>
                    <p>
                        The biometric unlock saved on this device belongs to a different Music Data Base
                        environment, so it can&apos;t be used here.
                    </p>
                    <p>Sign in with your password. The other environment&apos;s biometric unlock stays on this device.</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "1rem" }}>
                        <button onClick={handleContinueWithPassword} type="button">
                            Sign in with password
                        </button>
                    </div>
                </div>
            ) : (
                <div className="profile-save" style={{ maxWidth: "24rem", width: "100%" }}>
                    <h2 id="mdb-biometric-unlock-title">Unlock Music Data Base</h2>
                    <p>Use Face ID, Touch ID, or your device biometrics to restore your signed-in session.</p>
                    {error ? <p role="alert">{error}</p> : null}
                    <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "1rem" }}>
                        <button disabled={busy} onClick={() => void handleUnlock()} type="button">
                            {busy ? "Checking…" : "Unlock with biometrics"}
                        </button>
                        <button disabled={busy} onClick={() => void handleUsePassword()} type="button">
                            Use password instead
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}