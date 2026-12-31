import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  HelpCircle,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Plus,
  Search,
  Sun,
  X,
} from 'lucide-react';
import type { CanonicalDestinationId, CanonicalLocation } from '../engine/navigationRouter';
import type { User } from 'firebase/auth';
import type { WorkspaceTenant } from '../types/parcel';
import { MarkstoneLogo } from './ui/DesignSystem';

export interface WorkspaceTopNavProps {
  activeWorkspace: WorkspaceTenant;
  activeDestination: CanonicalDestinationId;
  allowedDestinations?: Array<CanonicalDestinationId | { id: CanonicalDestinationId; label?: string }>;
  authUser: User | null;
  darkTheme: boolean;
  pendingSyncCount: number;
  lastCloudSyncUtc?: string | null;
  notificationCount?: number;
  primaryCta?: { label: string; onClick: () => void } | null;
  wideContent?: boolean;
  onToggleWideContent?: () => void;
  onNavigateCanonical: (loc: CanonicalLocation) => void;
  onOpenWorkspaceModal: () => void;
  onOpenAccountModal: () => void;
  onOpenCommandModal: () => void;
  onOpenNotifications?: () => void;
  onOpenHelp?: () => void;
  onToggleTheme: () => void;
}

const ALL_NAV_DESTINATIONS: Array<{
  id: CanonicalDestinationId;
  label: string;
  primary: boolean;
}> = [
  { id: 'dashboard', label: 'Dashboard', primary: true },
  { id: 'map', label: 'Map', primary: true },
  { id: 'projects', label: 'Projects', primary: true },
  { id: 'land', label: 'Land', primary: true },
  { id: 'surveys', label: 'Surveys', primary: true },
  { id: 'reports', label: 'Reports', primary: true },
  { id: 'tools', label: 'Tools', primary: false },
  { id: 'settings', label: 'Settings', primary: false },
];

/**
 * Unified persistent 56px Charcoal (#191F24) workspace top navigation bar.
 * Shared across Map Explorer, Dashboard, Projects, Land, Surveys, Reports, Tools, and Settings
 * so users never experience jarring switching between topbar and sidebar navigation.
 */
export const WorkspaceTopNav: React.FC<WorkspaceTopNavProps> = ({
  activeWorkspace,
  activeDestination,
  allowedDestinations,
  authUser,
  darkTheme,
  pendingSyncCount,
  lastCloudSyncUtc,
  notificationCount = 0,
  primaryCta,
  wideContent,
  onToggleWideContent,
  onNavigateCanonical,
  onOpenWorkspaceModal,
  onOpenAccountModal,
  onOpenCommandModal,
  onOpenNotifications,
  onOpenHelp,
  onToggleTheme,
}) => {
  const [moreNavOpen, setMoreNavOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const moreNavRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (moreNavOpen && moreNavRef.current && !moreNavRef.current.contains(e.target as Node)) {
        setMoreNavOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (moreNavOpen) setMoreNavOpen(false);
        if (mobileNavOpen) setMobileNavOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [moreNavOpen, mobileNavOpen]);

  const allowedSet = new Set<CanonicalDestinationId>(
    allowedDestinations && allowedDestinations.length > 0
      ? allowedDestinations.map((item) => (typeof item === 'string' ? item : item.id))
      : ALL_NAV_DESTINATIONS.map((d) => d.id),
  );
  const primaryItems = ALL_NAV_DESTINATIONS.filter((d) => d.primary && allowedSet.has(d.id));
  const extraItems = ALL_NAV_DESTINATIONS.filter((d) => !d.primary && allowedSet.has(d.id));
  const allAllowedItems = ALL_NAV_DESTINATIONS.filter((d) => allowedSet.has(d.id));

  const isExtraActive = extraItems.some((d) => d.id === activeDestination);

  const storageStatusLabel =
    pendingSyncCount > 0
      ? `Saved locally · ${pendingSyncCount} pending`
      : lastCloudSyncUtc
        ? 'Synced'
        : 'Saved locally';

  const userInitials = (() => {
    const raw = authUser?.displayName || authUser?.email || activeWorkspace.name || 'MS';
    const parts = raw.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return raw.slice(0, 2).toUpperCase();
  })();

  const navigateTo = (dest: CanonicalDestinationId) => {
    setMoreNavOpen(false);
    setMobileNavOpen(false);
    onNavigateCanonical({
      surface: 'workspace',
      workspaceId: activeWorkspace.id,
      destination: dest,
      ...(dest === 'settings' ? { settingsSection: 'general' as const } : {}),
    });
  };

  return (
    <header
      data-testid="workspace-top-nav"
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
      className="ms-nav-bar no-print h-[56px] bg-[var(--msb-navigation)] text-[var(--msb-on-navigation)] px-3 sm:px-5 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-40"
    >
      {/* Left: Mobile Nav Trigger + Brand + Workspace Switcher */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-label="Open workspace navigation"
          aria-expanded={mobileNavOpen}
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        <button
          type="button"
          onClick={() => navigateTo('dashboard')}
          aria-label="Markstone home"
          className="flex items-center shrink-0 cursor-pointer"
        >
          <MarkstoneLogo
            layout="compact"
            treatment="reverse"
            background="dark"
            width={150}
            accessibilityLabel="Markstone home"
          />
        </button>

        <button
          type="button"
          onClick={onOpenWorkspaceModal}
          className="hidden sm:inline-flex items-center gap-1.5 text-[13px] font-medium text-white/90 hover:text-white px-2 py-1.5 hover:bg-white/10 truncate max-w-[175px] cursor-pointer"
          title={`Switch workspace (${activeWorkspace.name})`}
        >
          <span className="truncate">{activeWorkspace.name}</span>
          <ChevronDown className="w-3.5 h-3.5 text-[#D2D5D8] shrink-0" aria-hidden="true" />
        </button>
      </div>

      {/* Center: Persistent Primary Navigation Tabs */}
      <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-5 h-full">
        {primaryItems.map((dest) => {
          const isActive = activeDestination === dest.id;
          return (
            <button
              key={dest.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => navigateTo(dest.id)}
              className={`relative h-full inline-flex items-center text-[13px] whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'text-white font-bold'
                  : 'text-[#D2D5D8] font-medium hover:text-white'
              }`}
            >
              <span>{dest.label}</span>
              {isActive && (
                <span
                  className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--msb-action)]"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}

        {/* Secondary Modules Dropdown (Tools, Settings, Website, Command Search) */}
        <div ref={moreNavRef} className="relative h-full flex items-center">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={moreNavOpen}
            onClick={() => setMoreNavOpen((v) => !v)}
            className={`relative h-full inline-flex items-center gap-1 text-[13px] whitespace-nowrap transition-colors cursor-pointer px-1.5 ${
              isExtraActive
                ? 'text-white font-bold'
                : 'text-[#D2D5D8] font-medium hover:text-white'
            }`}
          >
            <span>More</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            {isExtraActive && (
              <span
                className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--msb-action)]"
                aria-hidden="true"
              />
            )}
          </button>
          {moreNavOpen && (
            <div
              role="menu"
              className="absolute left-0 top-full mt-1 w-56 bg-[var(--msb-surface)] text-[var(--msb-text)] shadow-lg py-1.5 z-50 text-[13px]"
            >
              {extraItems.map((item) => {
                const active = activeDestination === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full px-3.5 py-2 text-left flex items-center justify-between cursor-pointer ${
                      active
                        ? 'bg-[var(--msb-selected)] text-[var(--msb-text)] font-bold'
                        : 'hover:bg-[var(--msb-subtle)]'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <div className="my-1 h-px bg-[var(--msb-divider)]/40" aria-hidden="true" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreNavOpen(false);
                  onOpenCommandModal();
                }}
                className="w-full px-3.5 py-2 text-left flex items-center justify-between hover:bg-[var(--msb-subtle)] cursor-pointer"
              >
                <span>Quick search</span>
                <kbd className="font-mono text-[11px] text-[var(--msb-secondary)]">⌘K</kbd>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMoreNavOpen(false);
                  onNavigateCanonical({
                    surface: 'public',
                    workspaceId: activeWorkspace.id,
                    destination: 'dashboard',
                    publicPage: 'home',
                  });
                }}
                className="w-full px-3.5 py-2 text-left text-[var(--msb-secondary)] hover:bg-[var(--msb-subtle)] hover:text-[var(--msb-text)] cursor-pointer"
              >
                Markstone Website
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* Right: Primary CTA, Sync Status, Content Width, Search, Alerts, Help, Theme, Account */}
      <div className="flex items-center gap-1 shrink-0">
        {primaryCta && activeDestination !== 'map' && (
          <button
            type="button"
            onClick={primaryCta.onClick}
            className="hidden xl:inline-flex items-center gap-1.5 h-8 px-3 text-[12px] font-bold ms-btn-action cursor-pointer whitespace-nowrap mr-1"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{primaryCta.label}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenAccountModal}
          className="hidden xl:inline-flex items-center gap-1.5 text-[12px] text-[#D2D5D8] hover:text-white cursor-pointer px-2 py-1 hover:bg-white/10 whitespace-nowrap"
          title="Storage and sync status"
        >
          <Check className="w-3.5 h-3.5 text-[#B9E5A8] shrink-0" aria-hidden="true" />
          <span>{storageStatusLabel}</span>
        </button>

        {onToggleWideContent && activeDestination !== 'map' && (
          <button
            type="button"
            onClick={onToggleWideContent}
            aria-pressed={Boolean(wideContent)}
            aria-label={wideContent ? 'Use standard content width' : 'Expand content to full width'}
            title={wideContent ? 'Use standard content width' : 'Expand content to full width'}
            className="hidden md:inline-flex items-center justify-center w-9 h-9 text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            {wideContent ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCommandModal}
          aria-label="Global workspace search"
          title="Global search (⌘K)"
          className="inline-flex items-center justify-center w-9 h-9 text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
        </button>

        {onOpenNotifications && (
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={`Notifications (${notificationCount})`}
            title="Workspace alerts"
            className="relative inline-flex items-center justify-center w-9 h-9 text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <Bell className="w-4 h-4" aria-hidden="true" />
            {notificationCount > 0 && (
              <span
                className="absolute top-2 right-2 w-2 h-2 bg-[var(--msb-action)]"
                aria-hidden="true"
              />
            )}
          </button>
        )}

        {onOpenHelp && (
          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Help and keyboard shortcuts"
            title="Keyboard shortcuts & help"
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 text-[#D2D5D8] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          data-testid="explorer-theme-toggle"
          onClick={onToggleTheme}
          aria-label={darkTheme ? 'Switch to light appearance' : 'Switch to dark appearance'}
          title={darkTheme ? 'Switch to light appearance' : 'Switch to dark appearance'}
          className="inline-flex items-center justify-center w-9 h-9 text-white hover:bg-white/10 cursor-pointer"
        >
          {darkTheme ? (
            <Sun className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenAccountModal}
          aria-label="Account and workspace settings"
          className="inline-flex items-center gap-1 px-1.5 py-1 hover:bg-white/10 cursor-pointer"
        >
          <span className="w-8 h-8 bg-[#44484E] text-white text-[12px] font-bold inline-flex items-center justify-center">
            {userInitials}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-[#D2D5D8]" aria-hidden="true" />
        </button>
      </div>

      {/* Mobile / Tablet Navigation Menu (< 1024px) */}
      {mobileNavOpen && (
        <div className="lg:hidden absolute left-0 right-0 top-full bg-[var(--msb-navigation)] text-[var(--msb-on-navigation)] shadow-lg py-2.5 px-3 z-50 space-y-2.5">
          <div className="flex items-center justify-between px-2 py-1 text-[12px] text-[#D2D5D8]">
            <span className="truncate font-semibold">{activeWorkspace.name}</span>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onOpenWorkspaceModal();
              }}
              className="text-[var(--msb-action)] font-bold cursor-pointer"
            >
              Switch workspace
            </button>
          </div>

          {primaryCta && (
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                primaryCta.onClick();
              }}
              className="ms-btn-action w-full h-9 px-3 text-[13px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{primaryCta.label}</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-1">
            {allAllowedItems.map((item) => {
              const isActive = activeDestination === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`px-3 py-2 text-left text-[13px] cursor-pointer ${
                    isActive
                      ? 'bg-white/15 text-white font-bold'
                      : 'text-[#D2D5D8] hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
