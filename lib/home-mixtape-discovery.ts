/**
 * Home "Mixtapes" shelf. Reads the existing `public.mixtapes` data model through the
 * browser Supabase client, so RLS (`mixtapes_public_read`: published + clear) decides what
 * is visible. Audio lives in the private `mixtapes` bucket and is only reachable through
 * `lib/home-mixtape-playback.ts` and the server-authorized Mixtape playback API.
 */

import { isPublishedMixtape, isPublishedMixtapeTrack, sortMixtapesRecent } from "@/lib/mixtape-discovery";
import { mapMixtapeCategoryRow, mapMixtapeRow, mapMixtapeTrackRow, type Mixtape } from "@/lib/mixtape-types";

export const HOME_MIXTAPE_LIMIT = 12;

export const HOME_MIXTAPE_COLUMNS =
    "id,user_id,title,description,category_id,genre,explicit_content,cover_image_url,status,moderation_state,is_featured,release_date,published_at,play_count,favorite_count,created_at,updated_at";

export const HOME_MIXTAPE_EMPTY_MESSAGE =
    "No mixtapes have been published yet. New DJ mixtapes will appear here as soon as creators release them.";

export const HOME_MIXTAPE_ERROR_MESSAGE = "Mixtapes could not be loaded right now. Please try again later.";

export const HOME_MIXTAPE_LISTENING_NOTE = "Choose a mixtape to see its tracks and play them in the MDB player.";

/** On unless explicitly disabled with NEXT_PUBLIC_HOME_MIXTAPES_ENABLED=false. */
export function isHomeMixtapeSectionEnabled(flag: string | undefined = process.env.NEXT_PUBLIC_HOME_MIXTAPES_ENABLED) {
    return String(flag ?? "").trim().toLowerCase() !== "false";
}

/** Only absolute https covers render; storage paths in the private bucket are never exposed. */
export function homeMixtapeCoverUrl(mixtape: Pick<Mixtape, "coverImageUrl">) {
    const url = String(mixtape.coverImageUrl || "").trim();
    return /^https:\/\//i.test(url) ? url : "";
}

export function buildHomeMixtapeShelf(input: {
    mixtapeRows: ReadonlyArray<Record<string, unknown>>;
    trackRows?: ReadonlyArray<Record<string, unknown>>;
    categoryRows?: ReadonlyArray<Record<string, unknown>>;
    limit?: number;
}): Mixtape[] {
    const categories = new Map(
        (input.categoryRows || []).map(mapMixtapeCategoryRow).filter((category) => category.isActive).map((category) => [category.id, category]),
    );
    const trackCounts = new Map<string, number>();
    for (const row of input.trackRows || []) {
        const track = mapMixtapeTrackRow(row);
        if (!track.mixtapeId || !isPublishedMixtapeTrack(track)) continue;
        trackCounts.set(track.mixtapeId, (trackCounts.get(track.mixtapeId) || 0) + 1);
    }
    const seen = new Set<string>();
    const published = input.mixtapeRows
        .map(mapMixtapeRow)
        .filter((mixtape) => {
            if (!mixtape.id || seen.has(mixtape.id) || !isPublishedMixtape(mixtape)) return false;
            seen.add(mixtape.id);
            return true;
        })
        .map((mixtape) => {
            const category = mixtape.categoryId ? categories.get(mixtape.categoryId) : undefined;
            return {
                ...mixtape,
                categoryLabel: category?.label || mixtape.categoryLabel || "",
                categorySlug: category?.slug || mixtape.categorySlug || "",
                trackCount: trackCounts.get(mixtape.id) || 0,
            };
        });
    const recent = sortMixtapesRecent(published);
    const ordered = [...recent.filter((mixtape) => mixtape.isFeatured), ...recent.filter((mixtape) => !mixtape.isFeatured)];
    return ordered.slice(0, Math.max(0, input.limit ?? HOME_MIXTAPE_LIMIT));
}

type QueryResult = { data: unknown; error: { message?: string } | null };
type MixtapeQueryBuilder = PromiseLike<QueryResult> & {
    select(columns: string): MixtapeQueryBuilder;
    eq(column: string, value: string | boolean): MixtapeQueryBuilder;
    in(column: string, values: string[]): MixtapeQueryBuilder;
    order(column: string, options: { ascending: boolean; nullsFirst?: boolean }): MixtapeQueryBuilder;
    limit(count: number): MixtapeQueryBuilder;
};
export type HomeMixtapeClient = { from(table: string): MixtapeQueryBuilder };

function rows(result: QueryResult) {
    return Array.isArray(result.data) ? (result.data as Record<string, unknown>[]) : [];
}

export async function loadHomeMixtapeShelf(
    client: HomeMixtapeClient,
    limit = HOME_MIXTAPE_LIMIT,
): Promise<{ mixtapes: Mixtape[]; error: string }> {
    try {
        const mixtapeResult = await client
            .from("mixtapes")
            .select(HOME_MIXTAPE_COLUMNS)
            .eq("status", "published")
            .eq("moderation_state", "clear")
            .order("published_at", { ascending: false, nullsFirst: false })
            .limit(limit * 2);
        if (mixtapeResult.error) return { mixtapes: [], error: HOME_MIXTAPE_ERROR_MESSAGE };
        const mixtapeRows = rows(mixtapeResult);
        if (mixtapeRows.length === 0) return { mixtapes: [], error: "" };

        const ids = mixtapeRows.map((row) => String(row.id || "")).filter(Boolean);
        const [trackResult, categoryResult] = await Promise.all([
            client.from("mixtape_tracks").select("id,mixtape_id,status,moderation_state").in("mixtape_id", ids),
            client.from("mixtape_categories").select("id,slug,label,sort_order,is_active").eq("is_active", true),
        ]);
        return {
            mixtapes: buildHomeMixtapeShelf({
                mixtapeRows,
                trackRows: trackResult.error ? [] : rows(trackResult),
                categoryRows: categoryResult.error ? [] : rows(categoryResult),
                limit,
            }),
            error: "",
        };
    }
    catch {
        return { mixtapes: [], error: HOME_MIXTAPE_ERROR_MESSAGE };
    }
}
