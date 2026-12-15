import {
    describeSupabaseRuntimeIdentity,
    resolveServerSupabaseProjectSelection,
} from "./supabase-config";

export type SupabaseServerIdentityPayload = {
    ok: true;
    serverProjectRef: string;
    mode: string;
    deploymentTier: string;
};

/**
 * Read-only server runtime identity for smoke gates and launch diagnostics.
 * Uses the same resolver chain as getSupabaseServerClient() — no Supabase client I/O.
 */
export function buildSupabaseServerIdentityPayload(): SupabaseServerIdentityPayload {
    const selection = resolveServerSupabaseProjectSelection();
    const identity = describeSupabaseRuntimeIdentity();
    return {
        ok: true,
        serverProjectRef: selection.projectRef,
        mode: selection.mode,
        deploymentTier: identity.deploymentTier,
    };
}