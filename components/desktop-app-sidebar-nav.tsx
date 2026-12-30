"use client";

import {
    BarChart3,
    Bell,
    BookOpen,
    Clock3,
    Disc3,
    Film,
    Heart,
    Home,
    ListMusic,
    Megaphone,
    Mic2,
    Music2,
    Smartphone,
    Star,
    Upload,
    UserCircle,
    UserPlus,
    Zap,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import {
    createDesktopNavHandler,
    isFixedLabelNavView,
    listVisibleDesktopNavItems,
    type DesktopNavAccessContext,
    type DesktopNavBlockReason,
    type DesktopNavView,
} from "../lib/desktop-app-navigation";
import { DESKTOP_SIDEBAR_LAYOUT_CSS } from "../lib/desktop-sidebar-layout";
import { DESKTOP_NAV_TRANSLATION_KEYS } from "../lib/i18n/nav-keys";
import { useTranslation } from "../lib/i18n/provider";

const DESKTOP_NAV_ICONS: Record<DesktopNavView, ReactNode> = {
    Home: <Home size={17}/>,
    Marketplace: <Disc3 size={17}/>,
    Podcasts: <Mic2 size={17}/>,
    Mixtapes: <Disc3 size={17}/>,
    Sales: <Upload size={17}/>,
    "License History": <BookOpen size={17}/>,
    Trending: <Zap size={17}/>,
    Beats: <Music2 size={17}/>,
    Artists: <Music2 size={17}/>,
    Videos: <Film size={17}/>,
    Library: <BookOpen size={17}/>,
    Liked: <Heart size={17}/>,
    Following: <UserPlus size={17}/>,
    Playlists: <ListMusic size={17}/>,
    "Artist Dashboard": <BarChart3 size={17}/>,
    "Producer Dashboard": <Disc3 size={17}/>,
    "Podcast Studio": <Mic2 size={17}/>,
    "My Ringtones": <Smartphone size={17}/>,
    "Ringtone Marketplace": <Smartphone size={17}/>,
    "My Purchased Ringtones": <Smartphone size={17}/>,
    "Favorite Ringtones": <Star size={17}/>,
    Sponsor: <Megaphone size={17}/>,
    "Platform Control Center": <BarChart3 size={17}/>,
    "Recently Played": <Clock3 size={17}/>,
    Queue: <ListMusic size={17}/>,
    Profile: <UserCircle size={17}/>,
    Notifications: <Bell size={17}/>,
    "Artist Profile": <UserCircle size={17}/>,
    "Producer Profile": <UserCircle size={17}/>,
};

type DesktopAppSidebarNavProps = {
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

/** DESKTOP ONLY — sidebar buttons use the shared nav router and layout stack. */
export function DesktopAppSidebarNav({
    activeView,
    access,
    onNavigate,
    onOwnerRequired,
    onRingtoneCreatorRequired,
    onRoleRequired,
    showCreatorStudio = false,
    creatorStudioActive = false,
    onCreatorStudio,
}: DesktopAppSidebarNavProps) {
    const { t, locale } = useTranslation();

    // Rebuild every label from the active locale so chrome never keeps mount-time English.
    const localizedItems = useMemo(() => {
        const visibleItems = listVisibleDesktopNavItems(access);
        return visibleItems.map((item) => ({
            view: item.view,
            label: isFixedLabelNavView(item.view)
                ? item.view
                : t(DESKTOP_NAV_TRANSLATION_KEYS[item.view]),
        }));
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

    return (
        <>
            <style jsx global>{DESKTOP_SIDEBAR_LAYOUT_CSS}</style>
            <nav
                key={`desktop-sidebar-nav-${locale}`}
                className="nav desktop-sidebar-nav"
                aria-label={t("nav.mainNavigation")}
                data-locale={locale}
            >
                {showCreatorStudio && onCreatorStudio ? (
                    <button
                        type="button"
                        className={creatorStudioActive ? "active creator-studio-entry-btn" : "creator-studio-entry-btn"}
                        title={t("nav.creatorStudio")}
                        data-creator-studio-entry="sidebar"
                        aria-current={creatorStudioActive ? "page" : undefined}
                        onClick={onCreatorStudio}
                    >
                        <Upload size={17} aria-hidden="true"/>
                        <span>{t("nav.creatorStudio")}</span>
                    </button>
                ) : null}
                {localizedItems.map((item) => (
                    <button
                        key={`${locale}-${item.view}`}
                        type="button"
                        className={activeView === item.view ? "active" : ""}
                        aria-current={activeView === item.view ? "page" : undefined}
                        title={item.label}
                        data-nav-view={item.view}
                        data-nav-label={item.label}
                        onClick={() => handleNavClick(item.view)}
                    >
                        {DESKTOP_NAV_ICONS[item.view]}
                        <span>{item.label}</span>
                    </button>
                ))}
            </nav>
        </>
    );
}
