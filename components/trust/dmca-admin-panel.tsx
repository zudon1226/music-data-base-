"use client";

import { useCallback, useEffect, useState } from "react";

type DmcaAdminPanelProps = {
    userId: string;
    accessToken: string;
    fetcher: (path: string, init?: RequestInit) => Promise<Response>;
};

export function DmcaAdminPanel({ userId, accessToken, fetcher }: DmcaAdminPanelProps) {
    const [notices, setNotices] = useState<Record<string, unknown>[]>([]);
    const [error, setError] = useState("");

    const load = useCallback(async () => {
        const response = await fetcher(`/api/dmca/notices?userId=${encodeURIComponent(userId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
        const payload = await response.json().catch(() => ({})) as { notices?: Record<string, unknown>[]; error?: string };
        if (!response.ok) {
            setError(payload.error || "Could not load DMCA notices.");
            return;
        }
        setNotices(payload.notices || []);
    }, [accessToken, fetcher, userId]);

    useEffect(() => {
        void load();
    }, [load]);

    async function reviewNotice(noticeId: string, action: string) {
        setError("");
        const response = await fetcher(`/api/dmca/notices/${noticeId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify({ userId, accessToken, action }),
        });
        const payload = await response.json().catch(() => ({})) as { error?: string };
        if (!response.ok) {
            setError(payload.error || "DMCA review failed.");
            return;
        }
        await load();
    }

    return (
        <section data-dmca-admin-panel="true">
            <h4>Formal DMCA notices</h4>
            <p>Distinct from ordinary copyright claims. Claimant contact is redacted for creators.</p>
            {notices.length === 0 ? <p>No DMCA notices in queue.</p> : (
                <ul>
                    {notices.slice(0, 6).map((notice) => (
                        <li key={String(notice.id)}>
                            <strong>{String(notice.content_type)}</strong> · {String(notice.status)} · {String(notice.notice_kind || "formal_dmca")}
                            <div>
                                <button type="button" onClick={() => void reviewNotice(String(notice.id), "apply_takedown")}>Takedown</button>
                                <button type="button" onClick={() => void reviewNotice(String(notice.id), "restore_content")}>Restore</button>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {error ? <p role="alert">{error}</p> : null}
        </section>
    );
}