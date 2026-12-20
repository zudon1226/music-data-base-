"use client";

import { useMemo, useState, useEffect } from "react";
import { Check, RefreshCw, UserCheck, UserX } from "lucide-react";
import type { FoundingRole } from "../lib/founding-onboarding";
import { foundingRequestLabel, foundingStatusRoleLabel } from "../lib/founding-onboarding";

type FoundingMemberAdminRow = {
    user_id: string;
    founding_role: FoundingRole;
    request_role?: FoundingRole;
    approval_status: "pending" | "approved" | "rejected";
    display_name: string | null;
    joined_at: string;
    email?: string;
    username?: string;
    roleLabel?: string;
    isFoundingCohort?: boolean;
    isBetaAccess?: boolean;
};

type FoundingOnboardingAdminPanelProps = {
    userId: string;
    accessToken: string;
    refreshToken: string;
};

function authBody(userId: string, accessToken: string, refreshToken: string, extra: Record<string, unknown> = {}) {
    return {
        ...extra,
        userId,
        sessionUserId: userId,
        accessToken,
        sessionAccessToken: accessToken,
        refreshToken,
        sessionRefreshToken: refreshToken,
    };
}

function memberPrimaryLabel(member: FoundingMemberAdminRow) {
    return member.display_name || member.username || member.email || member.user_id;
}

function memberRequestLabel(member: FoundingMemberAdminRow) {
    return member.roleLabel
        || foundingStatusRoleLabel(member.founding_role, member.approval_status);
}

export function FoundingOnboardingAdminPanel({
    userId,
    accessToken,
    refreshToken,
}: FoundingOnboardingAdminPanelProps) {
    const [members, setMembers] = useState<FoundingMemberAdminRow[]>([]);
    const [pendingMembers, setPendingMembers] = useState<FoundingMemberAdminRow[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [busyAction, setBusyAction] = useState("");
    const [listenerEmail, setListenerEmail] = useState("");
    const [listenerGrantMessage, setListenerGrantMessage] = useState("");

    const groupedMembers = useMemo(() => {
        const pending = pendingMembers.length > 0
            ? pendingMembers
            : members.filter((member) => member.approval_status === "pending");
        return {
            pending,
            approved: members.filter((member) => member.approval_status === "approved" && member.isFoundingCohort),
            rejected: members.filter((member) => member.approval_status === "rejected"),
            betaAccess: members.filter((member) => member.isBetaAccess),
        };
    }, [members, pendingMembers]);

    useEffect(() => {
        if (!userId || !accessToken) return;
        void loadData();
    }, [userId, accessToken]);

    async function loadData() {
        setLoading(true);
        setError("");
        try {
            const headers = { Authorization: `Bearer ${accessToken}` };
            const memberRes = await fetch(`/api/launch/founding-members?userId=${encodeURIComponent(userId)}`, { headers });
            const memberJson = await memberRes.json().catch(() => ({}));
            if (!memberRes.ok) throw new Error(memberJson.error || "Failed to load founding members.");
            const nextMembers = (memberJson.members || []) as FoundingMemberAdminRow[];
            const nextPending = Array.isArray(memberJson.pending)
                ? memberJson.pending as FoundingMemberAdminRow[]
                : nextMembers.filter((member) => member.approval_status === "pending");
            setMembers(nextMembers);
            setPendingMembers(nextPending);
        }
        catch (loadError) {
            setError(loadError instanceof Error ? loadError.message : "Failed to load founding onboarding data.");
        }
        finally {
            setLoading(false);
        }
    }

    async function reviewMember(memberUserId: string, action: "approve" | "reject") {
        setBusyAction(`${action}-${memberUserId}`);
        setError("");
        try {
            const response = await fetch("/api/launch/founding-members", {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(authBody(userId, accessToken, refreshToken, { memberUserId, action })),
            });
            const json = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(json.error || `Member ${action} failed.`);
            await loadData();
        }
        catch (reviewError) {
            setError(reviewError instanceof Error ? reviewError.message : `Member ${action} failed.`);
        }
        finally {
            setBusyAction("");
        }
    }

    async function grantListenerAccess() {
        const memberEmail = listenerEmail.trim();
        if (!memberEmail) return;
        setBusyAction("grant-listener");
        setError("");
        setListenerGrantMessage("");
        try {
            const response = await fetch("/api/launch/founding-members", {
                method: "PATCH",
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(authBody(userId, accessToken, refreshToken, {
                    action: "grant_listener_access",
                    memberEmail,
                })),
            });
            const json = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(json.error || "Listener access grant failed.");
            setListenerGrantMessage(json.alreadyApproved
                ? "This Listener already has app access."
                : "Listener app access granted.");
            setListenerEmail("");
            await loadData();
        }
        catch (grantError) {
            setError(grantError instanceof Error ? grantError.message : "Listener access grant failed.");
        }
        finally {
            setBusyAction("");
        }
    }

    return (
        <section className="stability-panel founding-onboarding-panel">
            <div className="panel-title-row">
                <h3>Beta Onboarding &amp; Approvals</h3>
                <span>{groupedMembers.pending.length} pending</span>
            </div>

            <div className="founding-onboarding-actions">
                <button className="mdb-action-btn mdb-action-btn--secondary" onClick={() => void loadData()} type="button" disabled={loading || !accessToken}>
                    <RefreshCw size={15}/>
                    {loading ? "Loading..." : "Refresh Onboarding"}
                </button>
            </div>

            {error ? <div className="upload-error"><p>{error}</p></div> : null}

            <div className="founding-onboarding-grid">
                <article className="founding-onboarding-card">
                    <h4>Grant Listener Access</h4>
                    <p>App access for an existing Listener account. No upload, studio, or admin access.</p>
                    <label>
                        <span>Listener email</span>
                        <input
                            type="email"
                            autoComplete="off"
                            value={listenerEmail}
                            onChange={(event) => setListenerEmail(event.target.value)}
                        />
                    </label>
                    {listenerGrantMessage ? <p role="status">{listenerGrantMessage}</p> : null}
                    <button
                        className="mdb-action-btn mdb-action-btn--primary"
                        onClick={() => void grantListenerAccess()}
                        type="button"
                        disabled={Boolean(busyAction) || !listenerEmail.trim()}
                    >
                        <UserCheck size={15}/>
                        {busyAction === "grant-listener" ? "Granting..." : "Grant Listener Access"}
                    </button>
                </article>

                <article className="founding-onboarding-card">
                    <h4>Pending Approvals</h4>
                    {groupedMembers.pending.length === 0 ? <p>No pending creator requests.</p> : (
                        <div className="founding-onboarding-list">
                            {groupedMembers.pending.map((member) => (
                                <div className="founding-onboarding-row" key={member.user_id}>
                                    <div>
                                        <strong>{memberPrimaryLabel(member)}</strong>
                                        <span>{foundingRequestLabel(member.request_role || member.founding_role)}</span>
                                        {member.email ? <span>{member.email}</span> : null}
                                    </div>
                                    <div className="founding-onboarding-row-actions">
                                        <button
                                            className="mdb-action-btn mdb-action-btn--primary"
                                            onClick={() => void reviewMember(member.user_id, "approve")}
                                            type="button"
                                            disabled={Boolean(busyAction)}
                                        >
                                            <UserCheck size={14}/> Approve
                                        </button>
                                        <button
                                            className="mdb-action-btn mdb-action-btn--danger"
                                            onClick={() => void reviewMember(member.user_id, "reject")}
                                            type="button"
                                            disabled={Boolean(busyAction)}
                                        >
                                            <UserX size={14}/> Reject
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </article>
            </div>

            <div className="founding-onboarding-columns">
                <article className="founding-onboarding-card">
                    <h4>Approved Members</h4>
                    {groupedMembers.approved.map((member) => (
                        <div className="founding-onboarding-row" key={member.user_id}>
                            <div>
                                <strong>{memberPrimaryLabel(member)}</strong>
                                <span><Check size={12}/> {memberRequestLabel(member)}{member.email ? ` · ${member.email}` : ""}</span>
                            </div>
                        </div>
                    ))}
                </article>

                <article className="founding-onboarding-card">
                    <h4>Rejected</h4>
                    {groupedMembers.rejected.length === 0 ? <p>No rejected requests.</p> : null}
                    {groupedMembers.rejected.map((member) => (
                        <div className="founding-onboarding-row" key={member.user_id}>
                            <strong>{memberPrimaryLabel(member)}</strong>
                            <span>rejected</span>
                        </div>
                    ))}
                </article>
            </div>

            <style jsx>{`
              .founding-onboarding-panel {
                display: grid;
                gap: 16px;
              }
              .founding-onboarding-grid,
              .founding-onboarding-columns {
                display: grid;
                gap: 14px;
              }
              .founding-onboarding-columns {
                grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
              }
              .founding-onboarding-card {
                display: grid;
                gap: 10px;
                padding: 14px;
                border-radius: 14px;
                background: color-mix(in srgb, var(--mdb-surface-raised) 72%, transparent);
                border: 1px solid var(--mdb-border-gold-subtle);
              }
              .founding-onboarding-card h4,
              .founding-onboarding-card strong {
                margin: 0;
              }
              .founding-onboarding-card label {
                display: grid;
                gap: 6px;
              }
              .founding-onboarding-list,
              .founding-onboarding-row {
                display: grid;
                gap: 8px;
              }
              .founding-onboarding-row {
                grid-template-columns: 1fr auto;
                align-items: center;
                gap: 10px;
                padding: 8px 0;
                border-top: 1px solid var(--mdb-border-gold-subtle);
              }
              .founding-onboarding-row span {
                display: block;
                color: #94a3b8;
                font-size: 12px;
              }
              .founding-onboarding-row-actions,
              .founding-onboarding-actions {
                display: flex;
                gap: 8px;
                flex-wrap: wrap;
              }
              .founding-onboarding-row-actions button,
              .founding-onboarding-actions button,
              .founding-onboarding-card > button {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                min-height: 36px;
              }
            `}</style>
        </section>
    );
}
