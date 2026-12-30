"use client";

import {
    BarChart3,
    BookOpen,
    Clock3,
    Disc3,
    Heart,
    Home,
    ListMusic,
    Mic2,
    Smartphone,
    Star,
    Upload,
    UserCircle,
    UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import {
    createDesktopNavHandler,
    isFixedLabelNavView,
    listVisibleMobileNavItems,
    mobileNavShortLabel,
    type DesktopNavAccessContext,
    type DesktopNavBlockReason,
    type DesktopNavView,
} from "../lib/desktop-app-navigation";
import { DESKTOP_NAV_TRANSLATION_KEYS } from "../lib/i18n/nav-keys";
import { useTranslation } from "../lib/i18n/provider";

const MOBILE_NAV_ICONS: Partial<Record<DesktopNavView, ReactNode>> = {
    Home: <Home size={16} aria-hidden="true" />,
    Marketplace: <Disc3 size={16} aria-hidden="true" />,
    Podcasts: <Mic2 size={16} aria-hidden="true" />,
    Mixtapes: <Disc3 size={16} aria-hidden="true" />,
    Sales: <Upload size={16} aria-hidden="true" />,
    Library: <BookOpen size={16} aria-hidden="true" />,
    Liked: <Heart size={16} aria-hidden="true" />,
    Following: <UserPlus size={16} aria-hidden="true" />,
    Playlists: <ListMusic size={16} aria-hidden="true" />,
    "Artist Dashboard": <BarChart3 size={16} aria-hidden="true" />,
    "Producer Dashboard": <Disc3 size={16} aria-hidden="true" />,
    "Podcast Studio": <Mic2 size={16} aria-hidden="true" />,
    "My Ringtones": <Smartphone size={16} aria-hidden="true" />,
    "Ringtone Marketplace": <Smartphone size={16} aria-hidden="true" />,
    "My Purchased Ringtones": <Smartphone size={16} aria-hidden="true" />,
    "Favorite Ringtones": <Star size={16} aria-hidden="true" />,
    "Platform Control Center": <BarChart3 size={16} aria-hidden="true" />,
    "Recently Played": <Clock3 size={16} aria-hidden="true" />,
    Queue: <ListMusic size={16} aria-hidden="true" />,
    Profile: <UserCircle size={16} aria-hidden="true" />,
};

type MobileAppHorizontalNavProps = {
    activeView: DesktopNavView;
    access: DesktopNavAccessContext;
    onNavigate: (nextView: DesktopNavView) => void;
    onOwnerRequired: () => void;
    onRingtoneCreatorRequired?: () => void;
    onRoleRequired?: (reason: DesktopNavBlockReason) => void;
    showCreatorStudio?: boolean;
    creatorStudioActive?: boolean;
    onCreatorStudio?: () => void;
};

export function MobileAppHorizontalNav({
    activeView,
    access,
    onNavigate,
    onOwnerRequired,
    onRingtoneCreatorRequired,
    onRoleRequired,
    showCreatorStudio = false,
    creatorStudioActive = false,
    onCreatorStudio,
}: MobileAppHorizontalNavProps) {
    const { t } = useTranslation();
    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const activeRef = useRef<HTMLButtonElement | null>(null);

    const items = useMemo(() => {
        return listVisibleMobileNavItems(access).map((item) => {
            const fullLabel = isFixedLabelNavView(item.view)
                ? item.view
                : t(DESKTOP_NAV_TRANSLATION_KEYS[item.view]);
            return {
                view: item.view,
                label: mobileNavShortLabel(item.view, fullLabel),
                fullLabel,
            };
        });
    }, [access, t]);

    const handleNavClick = useMemo(
        () => createDesktopNavHandler({
            access,
            navigate: onNavigate,
            onOwnerRequired,
            onRingtoneCreatorRequired,
            onRoleRequired,
        }),
        [access, onNavigate, onOwnerRequired, onRingtoneCreatorRequired, onRoleRequired],
    );

    useEffect(() => {
        const node = activeRef.current;
        const scroller = scrollerRef.current;
        if (!node || !scroller) return;
        // Never use element page-scroll centering here. On Android WebView it
        // moves overflow-y ancestors (.content / document) when account roles
        // arrive and items.length changes — that is the post-launch page jump.
        const scrollerRect = scroller.getBoundingClientRect();
        const nodeRect = node.getBoundingClientRect();
        const delta = (nodeRect.left + nodeRect.width / 2) - (scrollerRect.left + scrollerRect.width / 2);
        if (Math.abs(delta) < 1) return;
        const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
        const nextLeft = Math.max(0, Math.min(maxLeft, scroller.scrollLeft + delta));
        scroller.scrollTo({ left: nextLeft, behavior: "auto" });
    }, [activeView, items.length]);

    return (
        <nav
            className="mobile-horizontal-nav"
            aria-label="Primary navigation"
            data-mobile-horizontal-nav="true"
        >
            <div
                className="mobile-horizontal-nav-scroller"
                ref={scrollerRef}
                role="list"
            >
                {showCreatorStudio && onCreatorStudio ? (
                    <button
                        className={creatorStudioActive ? "mobile-nav-pill is-active" : "mobile-nav-pill"}
                        data-creator-studio-entry="mobile"
                        onClick={onCreatorStudio}
                        role="listitem"
                        title={t("nav.creatorStudio")}
                        type="button"
                        aria-current={creatorStudioActive ? "page" : undefined}
                    >
                        <Upload size={16} aria-hidden="true" />
                        <span>{t("nav.creatorStudio")}</span>
                    </button>
                ) : null}
                {items.map((item) => {
                    const active = item.view === activeView;
                    return (
                        <button
                            key={item.view}
                            ref={active ? activeRef : undefined}
                            className={active ? "mobile-nav-pill is-active" : "mobile-nav-pill"}
                            data-nav-view={item.view}
                            data-active={active ? "true" : "false"}
                            onClick={() => handleNavClick(item.view)}
                            role="listitem"
                            title={item.fullLabel}
                            type="button"
                            aria-current={active ? "page" : undefined}
                        >
                            {MOBILE_NAV_ICONS[item.view] || <Disc3 size={16} aria-hidden="true" />}
                            <span>{item.label}</span>
                        </button>
                    );
                })}
            </div>
        </nav>
    );
}
