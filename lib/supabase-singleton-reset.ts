import type { SupabaseClient } from "@supabase/supabase-js";

const DESKTOP_SUPABASE_CLIENT_KEY = "__mdb_desktop_supabase_client__";

type DesktopSupabaseClientGlobal = typeof globalThis & {
    [DESKTOP_SUPABASE_CLIENT_KEY]?: SupabaseClient;
};

/** Clears the lazy supabase proxy target after biometric storage reconfiguration. */
export function invalidateDesktopSupabaseSingleton() {
    if (typeof window === "undefined") {
        return;
    }
    const scope = globalThis as DesktopSupabaseClientGlobal;
    scope[DESKTOP_SUPABASE_CLIENT_KEY] = undefined;
}