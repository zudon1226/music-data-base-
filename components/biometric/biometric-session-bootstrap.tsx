"use client";

import { useEffect, useState, type ReactNode } from "react";
import { invalidateDesktopSupabaseAuthClient } from "@/lib/supabase-auth-client";
import {
    markSupabaseAuthStorageBiometricMode,
    prepareSupabaseAuthStorageForNativeBoot,
} from "@/lib/supabase-auth-storage";
import { invalidateDesktopSupabaseSingleton } from "@/lib/supabase-singleton-reset";
import { registerBiometricAppLifecycleLock } from "@/lib/biometric-session/app-lifecycle";

type BootstrapPhase = "pending" | "ready";

export function BiometricSessionBootstrap({ children }: { children: ReactNode }) {
    const [phase, setPhase] = useState<BootstrapPhase>("pending");

    useEffect(() => {
        let active = true;
        let teardownLifecycle: (() => void) | undefined;
        void (async () => {
            try {
                await prepareSupabaseAuthStorageForNativeBoot();
            }
            catch {
                // A missing or failing native plugin must not leave a blank app: fall back to password sign-in.
                markSupabaseAuthStorageBiometricMode(false);
            }
            invalidateDesktopSupabaseAuthClient();
            invalidateDesktopSupabaseSingleton();
            try {
                teardownLifecycle = await registerBiometricAppLifecycleLock();
            }
            catch {
                teardownLifecycle = undefined;
            }
            if (!active) {
                teardownLifecycle?.();
                return;
            }
            setPhase("ready");
        })();
        return () => {
            active = false;
            teardownLifecycle?.();
        };
    }, []);

    if (phase === "pending") {
        return null;
    }

    return children;
}