/**
 * Music genre labels for upload metadata (excludes marketplace account/browse categories).
 */

export const UPLOAD_CONTENT_KIND_OPTIONS = ["Album", "EP", "Mixtape", "New Releases"] as const;

export const UPLOAD_NON_GENRE_CATEGORY_TOKENS = new Set([
    "beats",
    "artists",
    "producers",
    "producer beats",
    "instrumental",
    "all genres",
]);

export const CORE_MUSIC_GENRE_OPTIONS = [
    "Hip Hop",
    "R&B",
    "Electronic",
    "Reggae",
    "Dancehall",
    "Afrobeat",
    "Trap",
    "Drill",
    "Pop",
    "Soul",
    "Gospel",
    "Jazz",
    "Rock",
    "Latin",
    "Soca",
    "Kompa",
    "Lo-Fi",
    "House",
    "Amapiano",
    "Riddim",
    "Country",
    "Classical",
    "Blues",
    "Funk",
    "Disco",
    "Techno",
    "Dubstep",
    "Grime",
    "Bounce",
    "Zouk",
] as const;

/** Beat/instrumental uploads: genre list only (no Beats/Artists/Producers browse tags). */
export const BEAT_UPLOAD_GENRE_OPTIONS = ["Instrumental", ...CORE_MUSIC_GENRE_OPTIONS] as const;

/** Song/video uploads: standard music genres. */
export const SONG_VIDEO_UPLOAD_GENRE_OPTIONS = [...CORE_MUSIC_GENRE_OPTIONS] as const;

export function isNonGenreMetadataToken(value: string) {
    return UPLOAD_NON_GENRE_CATEGORY_TOKENS.has(value.trim().toLowerCase());
}

/** Preserve historical values on catalog rows while hiding browse-only tokens from pickers. */
export function buildUploadGenreOptionList(existingValues: string[], baseOptions: readonly string[]) {
    const merged = new Set<string>(baseOptions);
    for (const value of existingValues) {
        const trimmed = value.trim();
        if (!trimmed || isNonGenreMetadataToken(trimmed)) {
            continue;
        }
        merged.add(trimmed);
    }
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
}

export function filterMarketplaceGenreOptions(values: string[]) {
    const filtered = values.filter((value) => {
        const trimmed = value.trim();
        if (!trimmed || trimmed === "All Genres") {
            return true;
        }
        return !isNonGenreMetadataToken(trimmed);
    });
    return filtered.length > 0 ? filtered : ["All Genres"];
}