import { requireAuthenticatedSalesUser } from "@/lib/sales-auth";
import { normalizeSalesItemType, normalizeSalesLicenseType, resolveSalesCatalogItem } from "@/lib/sales-catalog";
import {
    authorizeSalesCatalogDownload,
    resolveSalesItemTrustedStoragePath,
} from "@/lib/sales-download-entitlement";
import {
    getSongAudioContentType,
    resolveSongAudioStorageDownload,
} from "@/lib/song-audio-storage-download";
import { getErrorMessage } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeDownloadFilename(title: string, storagePath: string) {
    const fromPath = storagePath.split("/").filter(Boolean).pop() || "";
    const extension = fromPath.includes(".") ? fromPath.split(".").pop() : "mp3";
    const base = String(title || "track")
        .replace(/[^\w\s.-]+/g, "")
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 80) || "track";
    return `${base}.${extension || "mp3"}`;
}

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const itemTypeRaw = normalizeSalesItemType(searchParams.get("itemType"));
        const itemId = String(searchParams.get("itemId") || "").trim();
        const licenseType = normalizeSalesLicenseType(searchParams.get("licenseType")) || "";

        if (!itemTypeRaw) {
            return Response.json({ error: "Invalid sales item type.", code: "INVALID_ITEM" }, { status: 400 });
        }
        const itemType = itemTypeRaw;

        const auth = await requireAuthenticatedSalesUser(request, "/api/sales/download", "");
        if (!auth.ok) {
            return Response.json({ error: auth.error, code: "UNAUTHORIZED" }, { status: auth.status });
        }

        const entitlement = await authorizeSalesCatalogDownload({
            userId: auth.userId,
            itemId,
            itemType,
            licenseType,
        });
        if (!entitlement.ok) {
            return Response.json(
                { error: entitlement.error, code: entitlement.code },
                { status: entitlement.status },
            );
        }

        const catalog = await resolveSalesCatalogItem({
            itemId,
            itemType,
            licenseType: itemType === "beat" ? licenseType : undefined,
        });
        const title = catalog.ok ? catalog.item.title : "track";

        const storage = await resolveSalesItemTrustedStoragePath({
            itemId,
            itemType: itemType!,
        });
        if (!storage.ok) {
            return Response.json(
                { error: storage.error, code: "code" in storage ? storage.code : "MISSING_PATH" },
                { status: storage.status },
            );
        }

        const resolved = await resolveSongAudioStorageDownload(storage.storagePath);
        if ("error" in resolved) {
            console.error("[api/sales/download] storage download failed:", {
                itemId,
                itemType,
                storagePath: storage.storagePath,
                error: resolved.error,
            });
            return Response.json(
                { error: resolved.error, code: resolved.code || "AUDIO_FETCH_FAILED" },
                { status: resolved.status || 500 },
            );
        }

        const filename = safeDownloadFilename(title, resolved.storagePath);
        return new Response(resolved.data.stream(), {
            headers: {
                "Content-Type": resolved.contentType || getSongAudioContentType(resolved.storagePath),
                "Content-Disposition": `attachment; filename="${filename.replace(/"/g, "")}"`,
                "Cache-Control": "private, no-store",
            },
        });
    }
    catch (error) {
        console.error("[api/sales/download] failed:", error);
        return Response.json(
            { error: error instanceof Error ? error.message : getErrorMessage(error) },
            { status: 500 },
        );
    }
}