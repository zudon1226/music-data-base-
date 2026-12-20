/**
 * Static contract: support_tickets reconciliation migration must preserve owner-scoped RLS.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sql = readFileSync(
    join(root, "supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql"),
    "utf8",
);

const required = [
    "grant select, insert, update on table public.support_tickets to authenticated",
    "create policy owners_insert",
    "with check (user_id = auth.uid())",
    "create policy owners_read",
    "using (user_id = auth.uid())",
    "create policy platform_admin_full_access",
    "public.is_platform_admin()",
    "support_ticket_number_seq",
    "grant usage, select on sequence public.support_ticket_number_seq to authenticated",
];

let failed = 0;
for (const snippet of required) {
    const ok = sql.includes(snippet);
    console.log(`${ok ? "PASS" : "FAIL"} migration contains: ${snippet}`);
    if (!ok) failed += 1;
}

if (failed) {
    console.error(`\n${failed} support_tickets migration contract assertion(s) failed.`);
    process.exit(1);
}

console.log("\nsupport_tickets DB contract tests passed.");