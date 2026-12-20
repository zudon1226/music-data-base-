"use client";

import { useEffect, useState } from "react";
import {
    disableBiometricSession,
    enrollBiometricSession,
    readBiometricAvailability,
    readBiometricEnrollmentScope,
} from "@/lib/biometric-session/service";
import { resolveBrowserSupabaseProjectSelection } from "@/lib/supabase-config";
import { getDesktopSupabaseClient } from "@/lib/supabase";

type AvailabilityState = Awaited<ReturnType<typeof readBiometricAvailability>> | null;

export function BiometricSessionSettingsPanel() {
    const [loading, setLoading] = useState(true);
    const [enabled, setEnabled] = useState(false);
    const [otherEnvironment, setOtherEnvironment] = useState(false);
    const [availability, setAvailability] = useState<AvailabilityState>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");

    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            const [avail, scope] = await Promise.all([
                readBiometricAvailability(),
                readBiometricEnrollmentScope(),
            ]);
            if (cancelled) return;
            setAvailability(avail);
            setEnabled(scope === "active");
            setOtherEnvironment(scope === "other_environment");
            setLoading(false);
        };
        void load();
        return () => {
            cancelled = true;
        };
    }, []);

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
            {otherEnvironment ? (
                <p>
                    Biometric unlock on this device is set up for a different Music Data Base environment.
                    It is kept for that environment and can&apos;t be turned on or off here.
                </p>
            ) : null}
            {message ? <p>{message}</p> : null}
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "0.75rem" }}>
                {!enabled && !otherEnvironment && canOffer ? (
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