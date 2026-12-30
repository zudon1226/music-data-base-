"use client";

import { Clock3, ShieldX } from "lucide-react";
import { useTranslation } from "../lib/i18n/provider";
import {
    FOUNDING_PENDING_MESSAGE,
    FOUNDING_REJECTED_MESSAGE,
    LISTENER_LAUNCH_WAITLIST_MESSAGE,
    LISTENER_LAUNCH_WAITLIST_TITLE,
    foundingRequestLabel,
    type FoundingApprovalStatus,
    type FoundingRole,
} from "../lib/founding-onboarding";

const ACCOUNT_ACCESS_BLOCKED_MESSAGE =
    "This account cannot open Music Data Base yet. Confirm your email address, then sign in again or contact support.";

type FoundingMemberGateProps = {
    approvalStatus: FoundingApprovalStatus | "blocked" | "waitlist";
    foundingRole: FoundingRole | null;
    displayName?: string;
    blockedMessage?: string;
    onLogout: () => void;
};

export function FoundingMemberGate({
    approvalStatus,
    foundingRole,
    displayName,
    blockedMessage,
    onLogout,
}: FoundingMemberGateProps) {
    const { t } = useTranslation();
    const pending = approvalStatus === "pending";
    const blocked = approvalStatus === "blocked";
    const waitlist = approvalStatus === "waitlist";
    const message = blockedMessage
        || (waitlist
            ? LISTENER_LAUNCH_WAITLIST_MESSAGE
            : pending
                ? FOUNDING_PENDING_MESSAGE
                : blocked
                    ? ACCOUNT_ACCESS_BLOCKED_MESSAGE
                    : FOUNDING_REJECTED_MESSAGE);
    const title = waitlist
        ? LISTENER_LAUNCH_WAITLIST_TITLE
        : pending
            ? t("auth.approvalPending")
            : t("auth.accessNotApproved");
    return (
        <main className="founding-gate-page">
            <section className="founding-gate-panel">
                <div className="founding-gate-mark" aria-hidden="true">
                    {pending || waitlist ? <Clock3 size={22}/> : <ShieldX size={22}/>}
                </div>

                <div className="founding-gate-copy">
                    <h1 className="founding-gate-title">{title}</h1>
                    <p className="founding-gate-description">{message}</p>
                    {foundingRole && !waitlist ? (
                        <p className="founding-gate-meta">{t("auth.assignedRole", { role: foundingRequestLabel(foundingRole) })}</p>
                    ) : null}
                    {displayName ? (
                        <p className="founding-gate-meta founding-gate-user">{t("auth.signedInAs", { name: displayName })}</p>
                    ) : null}
                </div>

                <button className="founding-gate-signout" onClick={onLogout} type="button">
                    {t("auth.signOut")}
                </button>
            </section>

            <style jsx global>{`
              .founding-gate-page {
                box-sizing: border-box;
                min-height: 100dvh;
                min-height: 100vh;
                display: grid;
                place-items: center;
                padding: 12px;
                margin: 0;
                background:
                  linear-gradient(90deg, rgba(3, 8, 5, 0.9), rgba(3, 8, 5, 0.5)),
                  url("/images/mdb-entry-background.jpg");
                background-size: cover;
                background-position: center;
                color: white;
                font-family: Arial, Helvetica, sans-serif;
              }

              .founding-gate-page *,
              .founding-gate-page *::before,
              .founding-gate-page *::after {
                box-sizing: border-box;
              }

              .founding-gate-panel {
                width: min(460px, 100%);
                max-width: 460px;
                margin: 0;
                padding: 16px;
                border: 1px solid var(--mdb-border-gold-subtle);
                border-radius: 8px;
                background: rgba(9, 17, 12, 0.96);
                box-shadow: 0 20px 70px rgba(0, 0, 0, 0.35);
                text-align: center;
              }

              .founding-gate-mark {
                display: grid;
                place-items: center;
                margin: 0 0 8px;
                color: var(--mdb-green);
              }

              .founding-gate-copy {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                margin: 0;
              }

              .founding-gate-title {
                margin: 0;
                font-size: clamp(22px, 5vw, 26px);
                line-height: 1.15;
                font-weight: 900;
              }

              .founding-gate-description {
                margin: 8px 0 0;
                color: var(--mdb-text-muted);
                font-size: 14px;
                line-height: 1.35;
              }

              .founding-gate-meta {
                margin: 8px 0 0;
                color: var(--mdb-text-secondary);
                font-size: 13px;
                line-height: 1.3;
                font-weight: 700;
              }

              .founding-gate-signout {
                min-height: 44px;
                height: 44px;
                border-radius: 8px;
                font: inherit;
                width: 100%;
                margin: 16px 0 0;
                border: 0;
                background: color-mix(in srgb, var(--mdb-green-dark) 45%, var(--mdb-surface-secondary));
                color: white;
                font-weight: 900;
                cursor: pointer;
              }

              @media (max-width: 480px) {
                .founding-gate-page {
                  padding: 10px;
                  align-items: center;
                }

                .founding-gate-panel {
                  width: min(460px, 100%);
                  padding: 14px;
                }
              }
            `}</style>
        </main>
    );
}
