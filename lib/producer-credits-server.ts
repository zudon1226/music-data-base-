import type { SupabaseClient } from "@supabase/supabase-js";
import {
    isProducerCreditsColumnError,
    legacyFieldsFromProducerCredits,
    normalizeProducerCreditsInput,
    producerCreditsColumnFallbackBlocked,
    producerCreditsRequireJsonbColumn,
    PRODUCER_CREDITS_JSONB_REQUIRED_MESSAGE,
    serializeProducerCreditsForStorage,
    type ProducerCreditEntry,
} from "@/lib/producer-credits";

export {
    producerCreditsColumnFallbackBlocked,
    producerCreditsRequireJsonbColumn,
    PRODUCER_CREDITS_JSONB_REQUIRED_MESSAGE,
};

function getErrorMessage(error: unknown) {
    if (error instanceof Error) {
        return error.message;
    }
    return String(error);
}

export function readProducerCreditsBody(body: Record<string, unknown>) {
    const raw = body.producerCredits ?? body.producer_credits;
    return normalizeProducerCreditsInput(raw);
}

export async function resolveRegisteredProducerDisplayName(
    supabase: SupabaseClient,
    producerProfileId: string,
): Promise<string | null> {
    const { data, error } = await supabase
        .from("producer_profiles")
        .select("id,name,display_name")
        .eq("id", producerProfileId)
        .maybeSingle();
    if (error || !data) {
        return null;
    }
    const record = data as Record<string, unknown>;
    return String(record.display_name || record.name || "").trim() || null;
}

export async function enrichProducerCreditsFromRegistry(
    supabase: SupabaseClient,
    credits: ProducerCreditEntry[],
) {
    const enriched: ProducerCreditEntry[] = [];
    for (const credit of credits) {
        if (credit.producerProfileId) {
            const registered = await resolveRegisteredProducerDisplayName(supabase, credit.producerProfileId);
            enriched.push({
                producerProfileId: credit.producerProfileId,
                displayName: registered || credit.displayName,
            });
            continue;
        }
        enriched.push(credit);
    }
    return serializeProducerCreditsForStorage(enriched);
}

export function applyLegacyProducerFieldsFromCredits(
    row: Record<string, unknown>,
    credits: ProducerCreditEntry[],
) {
    const legacy = legacyFieldsFromProducerCredits(credits);
    row.producer = legacy.producer;
    row.producer_id = legacy.producer_id;
    row.producer_credits = serializeProducerCreditsForStorage(credits);
    return row;
}

export function stripProducerCreditsColumn(row: Record<string, unknown>) {
    delete row.producer_credits;
}

export function isProducerCreditsInsertError(error: unknown) {
    return isProducerCreditsColumnError(getErrorMessage(error));
}
