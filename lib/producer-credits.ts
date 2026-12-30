/**
 * Producer display credits on catalog content (not ownership, payouts, or account creation).
 * Persists as jsonb `producer_credits` when migration is applied; legacy `producer` / `producer_id`
 * mirror the first registered or display credit for backward-compatible queries.
 */

export type ProducerCreditEntry = {
    producerProfileId: string | null;
    displayName: string;
};

export type ProducerCreditsParseResult =
    | { ok: true; credits: ProducerCreditEntry[] }
    | { ok: false; error: string };

const MAX_PRODUCER_CREDITS = 12;
const MAX_DISPLAY_NAME_LENGTH = 120;

function isUuid(value: string) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim());
}

function cleanDisplayName(value: unknown) {
    return String(value ?? "").trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function isProducerCreditsColumnError(message: string) {
    const normalized = message.toLowerCase();
    return normalized.includes("producer_credits") && (
        normalized.includes("column")
        || normalized.includes("schema cache")
        || normalized.includes("could not find")
    );
}

export function emptyProducerCredits(): ProducerCreditEntry[] {
    return [];
}

export function creditsFromLegacyFields(producer: unknown, producerId: unknown): ProducerCreditEntry[] {
    const name = cleanDisplayName(producer);
    const id = cleanDisplayName(producerId);
    if (!name && !id) {
        return [];
    }
    return [{
        producerProfileId: id && isUuid(id) ? id : null,
        displayName: name || "Producer",
    }];
}

export function parseProducerCreditRecord(raw: unknown): ProducerCreditEntry | null {
    if (!raw || typeof raw !== "object") {
        return null;
    }
    const record = raw as Record<string, unknown>;
    const producerProfileIdRaw = cleanDisplayName(
        record.producerProfileId ?? record.producer_profile_id ?? record.producerId ?? record.producer_id,
    );
    const producerProfileId = producerProfileIdRaw && isUuid(producerProfileIdRaw) ? producerProfileIdRaw : null;
    const displayName = cleanDisplayName(record.displayName ?? record.display_name ?? record.name);
    if (!displayName && !producerProfileId) {
        return null;
    }
    return {
        producerProfileId,
        displayName: displayName || "Producer",
    };
}

export function parseProducerCreditsFromRow(row: Record<string, unknown> | null | undefined): ProducerCreditEntry[] {
    if (!row) {
        return [];
    }
    const raw = row.producer_credits ?? row.producerCredits;
    if (Array.isArray(raw)) {
        const parsed = raw.map(parseProducerCreditRecord).filter((entry): entry is ProducerCreditEntry => Boolean(entry));
        if (parsed.length > 0) {
            return parsed;
        }
    }
    return creditsFromLegacyFields(row.producer ?? row.producer_name, row.producer_id ?? row.producer_profile_id);
}

export function normalizeProducerCreditsInput(
    raw: unknown,
    resolveRegisteredName?: (producerProfileId: string) => string | null,
): ProducerCreditsParseResult {
    if (raw === undefined || raw === null) {
        return { ok: true, credits: [] };
    }
    if (!Array.isArray(raw)) {
        return { ok: false, error: "producerCredits must be an array." };
    }
    if (raw.length > MAX_PRODUCER_CREDITS) {
        return { ok: false, error: `At most ${MAX_PRODUCER_CREDITS} producer credits are allowed.` };
    }
    const credits: ProducerCreditEntry[] = [];
    for (const item of raw) {
        const parsed = parseProducerCreditRecord(item);
        if (!parsed) {
            continue;
        }
        if (parsed.producerProfileId && resolveRegisteredName) {
            const registeredName = cleanDisplayName(resolveRegisteredName(parsed.producerProfileId));
            if (registeredName) {
                parsed.displayName = registeredName;
            }
        }
        if (!parsed.displayName) {
            return { ok: false, error: "Each producer credit needs a display name." };
        }
        const duplicate = credits.some(
            (existing) =>
                (existing.producerProfileId && existing.producerProfileId === parsed.producerProfileId)
                || existing.displayName.toLowerCase() === parsed.displayName.toLowerCase(),
        );
        if (duplicate) {
            continue;
        }
        credits.push(parsed);
    }
    return { ok: true, credits };
}

export function legacyFieldsFromProducerCredits(credits: ProducerCreditEntry[]): {
    producer: string;
    producer_id: string | null;
} {
    if (credits.length === 0) {
        return { producer: "", producer_id: null };
    }
    const primary =
        credits.find((entry) => entry.producerProfileId)
        || credits[0];
    return {
        producer: primary.displayName,
        producer_id: primary.producerProfileId,
    };
}

export function formatProducerCreditsLabel(credits: ProducerCreditEntry[]): string {
    const names = credits.map((entry) => entry.displayName).filter(Boolean);
    if (names.length === 0) {
        return "";
    }
    if (names.length === 1) {
        return names[0];
    }
    if (names.length === 2) {
        return `${names[0]} & ${names[1]}`;
    }
    return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`;
}

export function serializeProducerCreditsForStorage(credits: ProducerCreditEntry[]): ProducerCreditEntry[] {
    return credits.map((entry) => ({
        producerProfileId: entry.producerProfileId && isUuid(entry.producerProfileId) ? entry.producerProfileId : null,
        displayName: cleanDisplayName(entry.displayName) || "Producer",
    }));
}

export const PRODUCER_CREDITS_JSONB_REQUIRED_MESSAGE =
    "Saving multiple producer credits requires the producer_credits database column. Apply the pending migration on this environment, or save a single producer credit only.";

/** Without jsonb, only the first credit is mirrored to legacy producer columns. */
export function producerCreditsRequireJsonbColumn(credits: ProducerCreditEntry[]): boolean {
    return credits.length > 1;
}

export function producerCreditsColumnFallbackBlocked(
    row: Record<string, unknown>,
): { blocked: true; error: string } | { blocked: false } {
    const credits = Array.isArray(row.producer_credits)
        ? (row.producer_credits as ProducerCreditEntry[])
        : [];
    if (producerCreditsRequireJsonbColumn(credits)) {
        return { blocked: true, error: PRODUCER_CREDITS_JSONB_REQUIRED_MESSAGE };
    }
    return { blocked: false };
}