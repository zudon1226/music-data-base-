/**
 * Browser download for same-origin `/api/audio` catalog delivery URLs (private songs bucket).
 */

import type { Session } from "@supabase/supabase-js";
import { readAccessTokenFromSession } from "@/lib/client-api-auth";
import { isCatalogAudioApiDeliveryUrl } from "@/lib/catalog-audio-delivery-url";
import { isSalesDownloadApiUrl, parseSalesDownloadApiUrl } from "@/lib/sales-download-url";

function triggerBrowserFileDownload(blob: Blob, filename: string) {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

function filenameFromPath(apiUrl: string) {
    try {
        if (isSalesDownloadApiUrl(apiUrl)) {
            return "track.mp3";
        }
        const params = new URL(apiUrl, "https://local.invalid").searchParams;
        const rawPath = params.get("path") || "";
        const base = rawPath.split("/").filter(Boolean).pop() || "track";
        return base.includes(".") ? base : `${base}.mp3`;
    }
    catch {
        return "track.mp3";
    }
}

export async function downloadAuthenticatedMediaApiUrl(input: {
    apiUrl: string;
    session: Session | null | undefined;
}) {
    const apiUrl = String(input.apiUrl || "").trim();
    const isCatalog = isCatalogAudioApiDeliveryUrl(apiUrl);
    const isSales = isSalesDownloadApiUrl(apiUrl);
    if (!isCatalog && !isSales) {
        return { ok: false as const, error: "Not an authenticated media download URL." };
    }
    if (isSales) {
        const parsed = parseSalesDownloadApiUrl(apiUrl);
        if (!parsed.ok) {
            return { ok: false as const, error: parsed.error };
        }
    }
    const token = readAccessTokenFromSession(input.session);
    const headers: Record<string, string> = {};
    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(apiUrl, {
        method: "GET",
        headers,
        credentials: "same-origin",
        cache: "no-store",
    });
    if (!response.ok) {
        const body = await response.json().catch(() => ({})) as Record<string, unknown>;
        return {
            ok: false as const,
            status: response.status,
            error: String(body.error || "Audio download failed."),
        };
    }
    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("application/json")) {
        const body = await response.json().catch(() => ({})) as Record<string, unknown>;
        return {
            ok: false as const,
            status: response.status,
            error: String(body.error || "Audio download returned JSON."),
        };
    }
    const disposition = String(response.headers.get("content-disposition") || "");
    const filenameMatch = disposition.match(/filename\*?=(?:UTF-8''|")?([^";]+)/i);
    const suggestedName = filenameMatch
        ? decodeURIComponent(filenameMatch[1].replace(/"/g, "").trim())
        : filenameFromPath(apiUrl);
    const blob = await response.blob();
    triggerBrowserFileDownload(blob, suggestedName);
    return { ok: true as const };
}

/** @deprecated Use downloadAuthenticatedMediaApiUrl */
export async function downloadCatalogAudioApiUrl(input: {
    apiUrl: string;
    session: Session | null | undefined;
}) {
    return downloadAuthenticatedMediaApiUrl(input);
}