import { getErrorMessage } from "@/lib/server-supabase";

export type LaunchTableProbe = {
    name: string;
    ok: boolean;
    message: string;
};

type PostgrestProbeResponse = {
    error: unknown;
    status?: number;
    statusText?: string;
    count?: number | null;
};

/**
 * Classify PostgREST / Postgres errors for launch table probes.
 * Fail closed when the relation is missing or not exposed to the API schema.
 */
export function classifyLaunchTableProbe(
    tableName: string,
    probe: PostgrestProbeResponse,
): LaunchTableProbe {
    const { error, status } = probe;
    if (error) {
        const record = error as { code?: string };
        const code = String(record.code || "");
        const message = getErrorMessage(error);
        const lower = message.toLowerCase();
        const missing =
            code === "PGRST205"
            || code === "42P01"
            || lower.includes("does not exist")
            || lower.includes("could not find the table")
            || lower.includes("schema cache");
        return {
            name: tableName,
            ok: false,
            message: missing
                ? `Missing table or API exposure: ${message}`
                : message,
        };
    }
    if (typeof status === "number" && status >= 400) {
        return {
            name: tableName,
            ok: false,
            message: `Launch table probe HTTP ${status}${probe.statusText ? ` ${probe.statusText}` : ""}`,
        };
    }
    return {
        name: tableName,
        ok: true,
        message: "Ready",
    };
}

type LaunchTableSelectQuery = {
    limit: (count: number) => PromiseLike<PostgrestProbeResponse>;
};

export async function probeLaunchTable(
    supabase: {
        from: (table: string) => {
            select: (columns: string) => LaunchTableSelectQuery;
        };
    },
    tableName: string,
): Promise<LaunchTableProbe> {
    // Non-HEAD select: missing relations surface PGRST205 on Production (HEAD + count alone did not).
    const probe = await supabase.from(tableName).select("id").limit(1);
    return classifyLaunchTableProbe(tableName, probe);
}