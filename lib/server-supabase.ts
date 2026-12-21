import { createClient } from "@supabase/supabase-js";
import {
  readSupabaseLibraryApiKey,
  readSupabaseProjectUrl,
  readSupabaseServiceRoleKey,
} from "./supabase-config";

export const PLATFORM_OWNER_EMAIL = "zudon1226@gmail.com";

export function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    return String(record.message || record.error || JSON.stringify(record));
  }
  return "Unknown server error";
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

export function isPlatformOwnerEmail(email: unknown) {
  return String(email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL;
}

/**
 * Owner privileges require the owner address on an auth user whose email is confirmed,
 * so an unconfirmed signup that reuses the address (e.g. in a fresh project) is not the owner.
 */
export function isConfirmedPlatformOwnerUser(
  user: { email?: string | null; email_confirmed_at?: string | null; confirmed_at?: string | null } | null | undefined,
) {
  if (!user || !isPlatformOwnerEmail(user.email)) return false;
  return Boolean(user.email_confirmed_at || user.confirmed_at);
}

export function getPublicSiteUrl() {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim() || "http://localhost:3000";
}

export function getSupabaseServerClient() {
  const supabaseUrl = readSupabaseProjectUrl();
  const serviceRoleKey = readSupabaseServiceRoleKey();

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** Library list routes: fixed project URL + service_role or anon fallback. */
export function getSupabaseLibraryClient() {
  return createClient(readSupabaseProjectUrl(), readSupabaseLibraryApiKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function isPlatformOwnerUserId(userId: string) {
  if (!userId || !isUuid(userId)) return false;
  try {
    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error) return false;
    return isConfirmedPlatformOwnerUser(data.user);
  } catch {
    return false;
  }
}

export async function safeSelect<T extends Record<string, unknown>>(
  query: PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const { data, error } = await query;
  if (error) {
    const message = getErrorMessage(error).toLowerCase();
    if (message.includes("does not exist") || message.includes("schema cache")) return [];
    throw error;
  }
  return data || [];
}
