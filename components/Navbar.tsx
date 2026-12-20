'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import {
    Banknote,
    Boxes,
    Building,
    CalendarCheck,
    ChevronDown,
    CreditCard,
    FileText,
    LayoutDashboard,
    LogOut,
    MoreHorizontal,
    Package,
    RefreshCw,
    Settings,
    Users,
    WifiOff,
    X,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import { PLANS } from '@/lib/plans';

const isNavItemActive = (pathname: string, href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

// Used every day — always visible, ordered by how often they're used.
const primaryItems = [
    { name: 'Dashboard', shortName: 'Home', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Attendance', shortName: 'Attendance', href: '/attendance', icon: CalendarCheck },
    { name: 'Payments', shortName: 'Payments', href: '/salary', icon: Banknote },
    { name: 'Employees', shortName: 'Employees', href: '/employees', icon: Users },
    { name: 'Sites', shortName: 'Sites', href: '/sites', icon: Building },
];

// Used now and then — behind "More".
const moreItems = [
    { name: 'Materials', href: '/materials', icon: Boxes },
    { name: 'Expenses', href: '/expenses', icon: Package },
    { name: 'Reports', href: '/reports', icon: FileText },
];

// On phones the bottom bar has room for four tabs + More, so Sites moves into the More sheet.
const bottomTabs = primaryItems.slice(0, 4);
const mobileMoreItems = [primaryItems[4], ...moreItems];

/** Closes a popup when the user clicks outside it or presses Escape. */
function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: PointerEvent) => {
            if (ref.current && !ref.current.contains(event.target as Node)) close();
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') close();
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [ref, open, close]);
}

export function Navbar() {
    const pathname = usePathname();
    const { user, logout, isOffline, pendingSyncCount, entitlements } = useApp();
    const [isMoreOpen, setIsMoreOpen] = useState(false);
    const [isAccountOpen, setIsAccountOpen] = useState(false);
    const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false);

    const moreRef = useRef<HTMLLIElement>(null);
    const accountRef = useRef<HTMLDivElement>(null);
    const mobileMoreRef = useRef<HTMLDivElement>(null);

    useDismiss(moreRef, isMoreOpen, () => setIsMoreOpen(false));
    useDismiss(accountRef, isAccountOpen, () => setIsAccountOpen(false));
    useDismiss(mobileMoreRef, isMobileMoreOpen, () => setIsMobileMoreOpen(false));

    const isMoreActive = moreItems.some((item) => isNavItemActive(pathname, item.href));
    const isMobileMoreActive = mobileMoreItems.some((item) => isNavItemActive(pathname, item.href))
        || isNavItemActive(pathname, '/settings');
    const activeMoreItem = moreItems.find((item) => isNavItemActive(pathname, item.href));

    const handleLogout = () => {
        setIsAccountOpen(false);
        setIsMobileMoreOpen(false);
        logout();
    };

    return (
        <>
            <header className="navbar">
                <div className="navbar-left">
                    <Link href="/dashboard" className="navbar-brand" aria-label="FieldMetrik dashboard">
                        <Image src="/fieldmetrik-mark.png" alt="" width={300} height={300} priority />
                        <span className="navbar-brand-text brand-wordmark">
                            <span>Field</span>
                            <span className="brand-wordmark-accent">Metrik</span>
                        </span>
                    </Link>
                </div>

                <nav className="navbar-menu navbar-desktop-only" aria-label="Main navigation">
                    <ul>
                        {primaryItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = isNavItemActive(pathname, item.href);
                            return (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        className={`nav-link-horizontal ${isActive ? 'active' : ''}`}
                                        aria-current={isActive ? 'page' : undefined}
                                    >
                                        <Icon size={18} />
                                        <span>{item.name}</span>
                                    </Link>
                                </li>
                            );
                        })}
                        <li className="nav-more" ref={moreRef}>
                            <button
                                type="button"
                                className={`nav-link-horizontal ${isMoreActive ? 'active' : ''}`}
                                aria-haspopup="menu"
                                aria-expanded={isMoreOpen}
                                onClick={() => setIsMoreOpen((open) => !open)}
                            >
                                <MoreHorizontal size={18} />
                                <span>{activeMoreItem ? activeMoreItem.name : 'More'}</span>
                                <ChevronDown size={15} className={`nav-chevron ${isMoreOpen ? 'open' : ''}`} />
                            </button>
                            {isMoreOpen && (
                                <div className="nav-dropdown" role="menu">
                                    {moreItems.map((item) => {
                                        const Icon = item.icon;
                                        const isActive = isNavItemActive(pathname, item.href);
                                        return (
                                            <Link
                                                key={item.href}
                                                href={item.href}
                                                role="menuitem"
                                                className={`nav-dropdown-item ${isActive ? 'active' : ''}`}
                                                aria-current={isActive ? 'page' : undefined}
                                                onClick={() => setIsMoreOpen(false)}
                                            >
                                                <Icon size={18} />
                                                <span>{item.name}</span>
                                            </Link>
                                        );
                                    })}
                                </div>
                            )}
                        </li>
                    </ul>
                </nav>

                <div className="navbar-right">
                    {isOffline ? (
                        <span className="sync-status-pill sync-status-offline" title="You're offline. Changes will sync automatically once reconnected.">
                            <WifiOff size={14} />
                            <span>Offline{pendingSyncCount > 0 ? `, ${pendingSyncCount} not sent yet` : ''}</span>
                        </span>
                    ) : pendingSyncCount > 0 ? (
                        <span className="sync-status-pill sync-status-syncing" title="Saved on this computer. They will be sent when the server can be reached.">
                            <RefreshCw size={14} className="sync-status-spin" />
                            <span>{pendingSyncCount} not sent yet</span>
                        </span>
                    ) : null}

                    <div className="nav-account" ref={accountRef}>
                        <button
                            type="button"
                            className={`user-profile user-profile-link ${pathname === '/settings' ? 'active' : ''}`}
                            aria-haspopup="menu"
                            aria-expanded={isAccountOpen}
                            aria-label={`Account menu for ${user?.name ?? 'your account'}`}
                            onClick={() => setIsAccountOpen((open) => !open)}
                        >
                            <div className="user-avatar" aria-hidden="true">
                                {user?.name.charAt(0)}
                            </div>
                            <ChevronDown size={15} className={`nav-chevron navbar-desktop-only ${isAccountOpen ? 'open' : ''}`} />
                        </button>
                        {isAccountOpen && (
                            <div className="nav-dropdown nav-dropdown-right" role="menu">
                                <div className="nav-dropdown-header">
                                    <strong>{user?.name}</strong>
                                    <span>{user?.companyName}</span>
                                </div>
                                <Link
                                    href="/settings"
                                    role="menuitem"
                                    className={`nav-dropdown-item ${pathname === '/settings' ? 'active' : ''}`}
                                    onClick={() => setIsAccountOpen(false)}
                                >
                                    <Settings size={18} />
                                    <span>Settings</span>
                                </Link>
                                <Link
                                    href="/upgrade"
                                    role="menuitem"
                                    className={`nav-dropdown-item ${pathname === '/upgrade' ? 'active' : ''}`}
                                    onClick={() => setIsAccountOpen(false)}
                                >
                                    <CreditCard size={18} />
                                    <span>Plan &amp; billing</span>
                                    <span className="nav-plan-badge">{PLANS[entitlements.plan].name}</span>
                                </Link>
                                <button type="button" role="menuitem" className="nav-dropdown-item danger" onClick={handleLogout}>
                                    <LogOut size={18} />
                                    <span>Sign out</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </header>

            {/* Phone: bottom tab bar */}
            <div className="bottom-tabbar-wrap" ref={mobileMoreRef}>
                {isMobileMoreOpen && (
                    <div className="bottom-more-sheet" role="menu" aria-label="More pages">
                        <div className="bottom-more-sheet-header">
                            <span>More</span>
                            <button
                                type="button"
                                className="icon-button"
                                aria-label="Close menu"
                                onClick={() => setIsMobileMoreOpen(false)}
                            >
                                <X size={20} />
                            </button>
                        </div>
                        {mobileMoreItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = isNavItemActive(pathname, item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    role="menuitem"
                                    className={`nav-dropdown-item ${isActive ? 'active' : ''}`}
                                    aria-current={isActive ? 'page' : undefined}
                                    onClick={() => setIsMobileMoreOpen(false)}
                                >
                                    <Icon size={20} />
                                    <span>{item.name}</span>
                                </Link>
                            );
                        })}
                        <Link
                            href="/settings"
                            role="menuitem"
                            className={`nav-dropdown-item ${pathname === '/settings' ? 'active' : ''}`}
                            onClick={() => setIsMobileMoreOpen(false)}
                        >
                            <Settings size={20} />
                            <span>Settings</span>
                        </Link>
                        <Link
                            href="/upgrade"
                            role="menuitem"
                            className={`nav-dropdown-item ${pathname === '/upgrade' ? 'active' : ''}`}
                            onClick={() => setIsMobileMoreOpen(false)}
                        >
                            <CreditCard size={20} />
                            <span>Plan &amp; billing</span>
                            <span className="nav-plan-badge">{PLANS[entitlements.plan].name}</span>
                        </Link>
                        <button type="button" role="menuitem" className="nav-dropdown-item danger" onClick={handleLogout}>
                            <LogOut size={20} />
                            <span>Sign out</span>
                        </button>
                    </div>
                )}
                <nav className="bottom-tabbar" aria-label="Main navigation">
                    {bottomTabs.map((item) => {
                        const Icon = item.icon;
                        const isActive = isNavItemActive(pathname, item.href);
                        return (
                            <Link
                                key={item.href}
                                href={item.href}
                                className={`bottom-tab ${isActive ? 'active' : ''}`}
                                aria-current={isActive ? 'page' : undefined}
                                onClick={() => setIsMobileMoreOpen(false)}
                            >
                                <Icon size={22} />
                                <span>{item.shortName}</span>
                            </Link>
                        );
                    })}
                    <button
                        type="button"
                        className={`bottom-tab ${isMobileMoreActive || isMobileMoreOpen ? 'active' : ''}`}
                        aria-haspopup="menu"
                        aria-expanded={isMobileMoreOpen}
                        onClick={() => setIsMobileMoreOpen((open) => !open)}
                    >
                        <MoreHorizontal size={22} />
                        <span>More</span>
                    </button>
                </nav>
            </div>
        </>
    );
}
