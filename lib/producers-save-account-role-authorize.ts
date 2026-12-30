import {
    canSelfServiceChangeAccountType,
    loadResolvedAccountCapabilities,
    type ResolvedAccountCapabilities,
} from "@/lib/resolved-account-role";
import { isConfirmedPlatformOwnerUser } from "@/lib/server-supabase";
import type { SupabaseClient } from "@supabase/supabase-js";

export function normalizeProducerAccountType(value: unknown) {
    const cleanValue = String(value || "").trim().toLowerCase();
    if (cleanValue === "admin") return "admin";
    if (cleanValue === "producer") return "producer";
    if (cleanValue === "artist") return "artist";
    return "listener";
}

export type SaveAccountRoleDenial = {
    ok: false;
    httpStatus: number;
    body: { error: string };
};

export type SaveAccountRoleAllowance = {
    ok: true;
    accountType: string;
    isPlatformOwner: boolean;
    ownerEmail: string;
};

export type SaveAccountRoleAuthorization = SaveAccountRoleDenial | SaveAccountRoleAllowance;

export const FOUNDING_MEMBER_SAVE_ACCOUNT_ROLE_DENIED_MESSAGE =
    "Founding roles are assigned by invite and cannot be changed.";

type CapabilityResolver = (userId: string, email: string) => Promise<ResolvedAccountCapabilities>;

/**
 * Authorization gate for POST /api/producers save-account-role — no profile or role writes.
 */
export async function authorizeSaveAccountRoleChange(
    supabase: SupabaseClient,
    userId: string,
    accountTypeRaw: unknown,
    resolveCapabilities: CapabilityResolver = loadResolvedAccountCapabilities,
): Promise<SaveAccountRoleAuthorization> {
    const ownerLookup = await supabase.auth.admin.getUserById(userId).catch(() => null);
    const ownerEmail = ownerLookup?.data?.user?.email || "";
    const isPlatformOwner = isConfirmedPlatformOwnerUser(ownerLookup?.data?.user);

    if (!isPlatformOwner) {
        const foundingMember = await supabase
            .from("founding_members")
            .select("user_id")
            .eq("user_id", userId)
            .maybeSingle();
        if (!foundingMember.error && foundingMember.data?.user_id) {
            return {
                ok: false,
                httpStatus: 403,
                body: { error: FOUNDING_MEMBER_SAVE_ACCOUNT_ROLE_DENIED_MESSAGE },
            };
        }
    }

    const currentCapabilities = await resolveCapabilities(userId, isPlatformOwner ? ownerEmail : "");
    const requestedAccountType = isPlatformOwner ? "admin" : normalizeProducerAccountType(accountTypeRaw);
    const selfService = canSelfServiceChangeAccountType({
        currentPrimaryRole: currentCapabilities.primaryRole,
        nextAccountType: requestedAccountType,
        isPlatformOwner,
        isAdmin: currentCapabilities.isAdmin,
    });
    if (!selfService.ok) {
        return {
            ok: false,
            httpStatus: selfService.status,
            body: { error: selfService.error },
        };
    }

    return {
        ok: true,
        accountType: requestedAccountType,
        isPlatformOwner,
        ownerEmail,
    };
}