"use client";

import { useCallback, useEffect, useState } from "react";
import { loadCreatorUploadAgreementAccepted } from "@/lib/creator-upload-agreement-client";

type FetchFn = (path: string, init?: RequestInit & { requireAuth?: boolean }) => Promise<Response>;

type Options = {
    enabled?: boolean;
};

type AgreementStatus = {
    ready: boolean;
    accepted: boolean;
};

function idleAgreementStatus(shouldFetch: boolean): AgreementStatus {
    if (!shouldFetch) {
        return { ready: true, accepted: true };
    }
    return { ready: false, accepted: false };
}

export function useCreatorUploadAgreementStatus(userId: string, fetchFn: FetchFn, options: Options = {}) {
    const enabled = options.enabled !== false;
    const shouldFetch = Boolean(enabled && userId);

    const [status, setStatus] = useState<AgreementStatus>(() => idleAgreementStatus(shouldFetch));
    const [fetchEpoch, setFetchEpoch] = useState(0);
    const [syncKey, setSyncKey] = useState(() => `${shouldFetch}:${userId}`);

    const nextSyncKey = `${shouldFetch}:${userId}`;
    if (nextSyncKey !== syncKey) {
        setSyncKey(nextSyncKey);
        setStatus(idleAgreementStatus(shouldFetch));
        setFetchEpoch(0);
    }

    useEffect(() => {
        if (!shouldFetch) {
            return;
        }
        let cancelled = false;
        (async () => {
            try {
                const ok = await loadCreatorUploadAgreementAccepted(fetchFn, userId);
                if (!cancelled) {
                    setStatus({ ready: true, accepted: ok });
                }
            }
            catch {
                if (!cancelled) {
                    setStatus({ ready: true, accepted: false });
                }
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [shouldFetch, userId, fetchFn, fetchEpoch]);

    const reload = useCallback(() => {
        if (!shouldFetch) {
            setStatus(idleAgreementStatus(false));
            return;
        }
        setStatus(idleAgreementStatus(true));
        setFetchEpoch((epoch) => epoch + 1);
    }, [shouldFetch]);

    const submitBlocked = Boolean(shouldFetch && status.ready && !status.accepted);
    const submitBlockedPending = Boolean(shouldFetch && !status.ready);

    return {
        accepted: status.accepted,
        ready: status.ready,
        reload,
        submitBlocked,
        submitBlockedPending,
    };
}