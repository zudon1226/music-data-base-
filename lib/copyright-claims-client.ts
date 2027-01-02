/**
 * Server-backed copyright claims (replaces localStorage prototype when migrations are applied).
 */

export type CopyrightClaimsFetcher = (
    input: RequestInfo | URL,
    init?: RequestInit,
) => Promise<Response>;

export async function fetchCopyrightClaimsForUser(
    fetcher: CopyrightClaimsFetcher,
    userId: string,
    accessToken: string,
) {
    const response = await fetcher(`/api/copyright/claims?userId=${encodeURIComponent(userId)}`, {
        method: "GET",
        headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
        },
    });
    const payload = await response.json().catch(() => ({})) as { claims?: unknown[]; error?: string };
    if (!response.ok) {
        throw new Error(payload.error || "Could not load copyright claims.");
    }
    return Array.isArray(payload.claims) ? payload.claims : [];
}