"use client";

import { useCallback, useEffect, useState } from "react";
import {
    disableBiometricSession,
    isBiometricRuntimeLocked,
    isBiometricUnlockEnabled,
    unlockBiometricSession,
} from "@/lib/biometric-session/service";
import { useDesktopAuthState } from "@/lib/desktop-auth-state";
import { getDesktopSupabaseClient } from "@/lib/supabase";

export function BiometricUnlockGate() {
    const { restoreSession, authReady, isAuthenticated } = useDesktopAuthState();
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const refreshVisibility = useCallback(async () => {
        const enrolled = await isBiometricUnlockEnabled();
        setVisible(enrolled && isBiometricRuntimeLocked() && !isAuthenticated);
    }, [isAuthenticated]);

    useEffect(() => {
        if (!authReady) {
            return;
        }
        void refreshVisibility();
    }, [authReady, isAuthenticated, refreshVisibility]);

    const handleUnlock = useCallback(async () => {
        setBusy(true);
        setError("");
        try {
            const supabase = getDesktopSupabaseClient();
            const result = await unlockBiometricSession(supabase);
            if (!result.ok) {
                if (!result.cancelled) {
                    setError(result.message);
                }
                return;
            }
            restoreSession(result.session);
            setVisible(false);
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
            setVisible(false);
        }
        finally {
            setBusy(false);
        }
    }, []);

    if (!visible) {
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
        </div>
    );
}