"use client";

import { useCallback, useEffect, useState } from "react";
import {
    disableBiometricSession,
    enrollBiometricSession,
    isBiometricUnlockEnabled,
    readBiometricAvailability,
} from "@/lib/biometric-session/service";
import { resolveBrowserSupabaseProjectSelection } from "@/lib/supabase-config";
import { getDesktopSupabaseClient } from "@/lib/supabase";

type AvailabilityState = Awaited<ReturnType<typeof readBiometricAvailability>> | null;

export function BiometricSessionSettingsPanel() {
    const [loading, setLoading] = useState(true);
    const [enabled, setEnabled] = useState(false);
    const [availability, setAvailability] = useState<AvailabilityState>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    const refresh = useCallback(async () => {
        setLoading(true);
        const [avail, enrolled] = await Promise.all([
            readBiometricAvailability(),
            isBiometricUnlockEnabled(),
        ]);
        setAvailability(avail);
        setEnabled(enrolled);
        setLoading(false);
    }, []);

    useEffect(() => {
        void refresh();
    }, [refresh]);

    if (loading) {
        return null;
    }

    if (!availability?.native) {
        return null;
    }

    const canOffer = availability.hardwareAvailable || availability.deviceIsSecure;

    const handleEnable = async () => {
        setBusy(true);
        setMessage("");
        try {
            const supabase = getDesktopSupabaseClient();
            const projectRef = resolveBrowserSupabaseProjectSelection().projectRef;
            const result = await enrollBiometricSession(supabase, projectRef);
            if (!result.ok) {
                setMessage(result.cancelled ? "" : result.message);
                return;
            }
            setEnabled(true);
            setMessage("Biometric unlock is on. Your session is stored in device secure storage.");
        }
        finally {
            setBusy(false);
        }
    };

    const handleDisable = async () => {
        setBusy(true);
        setMessage("");
        try {
            await disableBiometricSession();
            setEnabled(false);
            setMessage("Biometric unlock disabled. Sign in with your password on next visit.");
        }
        finally {
            setBusy(false);
        }
    };

    return (
        <div className="profile-save">
            <h3>Biometric session unlock</h3>
            <p>
                Optional Face ID, Touch ID, fingerprint, or supported Android face unlock to reopen your
                existing Music Data Base session. This does not replace your password or change billing access.
            </p>
            {!canOffer ? (
                <p>Biometric authentication is not available on this device.</p>
            ) : null}
            {message ? <p>{message}</p> : null}
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "0.75rem" }}>
                {!enabled && canOffer ? (
                    <button disabled={busy} onClick={() => void handleEnable()} type="button">
                        Enable biometric unlock
                    </button>
                ) : null}
                {enabled ? (
                    <button disabled={busy} onClick={() => void handleDisable()} type="button">
                        Disable biometric unlock
                    </button>
                ) : null}
            </div>
        </div>
    );
}