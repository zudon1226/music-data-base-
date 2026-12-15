"use client";

import { useEffect, useState, type ReactNode } from "react";
import { invalidateDesktopSupabaseAuthClient } from "@/lib/supabase-auth-client";
import { prepareSupabaseAuthStorageForNativeBoot } from "@/lib/supabase-auth-storage";
import { invalidateDesktopSupabaseSingleton } from "@/lib/supabase-singleton-reset";
import { registerBiometricAppLifecycleLock } from "@/lib/biometric-session/app-lifecycle";

type BootstrapPhase = "pending" | "ready";

export function BiometricSessionBootstrap({ children }: { children: ReactNode }) {
    const [phase, setPhase] = useState<BootstrapPhase>("pending");

    useEffect(() => {
        let active = true;
        let teardownLifecycle: (() => void) | undefined;
        void (async () => {
            await prepareSupabaseAuthStorageForNativeBoot();
            invalidateDesktopSupabaseAuthClient();
            invalidateDesktopSupabaseSingleton();
            teardownLifecycle = await registerBiometricAppLifecycleLock();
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