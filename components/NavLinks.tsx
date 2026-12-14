import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';

import type { IconName } from './icons';
import { NavItem, NavSection } from './NavItems';

import { GUIDE_URL, ISSUES_URL } from '@/constants/app';
import { APP_VERSION } from '@/lib/changelog';
import { useSyncStatus } from '@/lib/syncManager';
import { syncSummary } from '@/lib/syncStatus';

export type NavTab = '(decks)' | '(players)' | '(opponents)' | '(events)';

/** The tab pages, keyed by their route group in `app/(tabs)`. */
export const NAV_PAGES: { tab: NavTab; icon: IconName; label: string; href: Href; match: (path: string) => boolean }[] = [
  { tab: '(decks)', icon: 'decks', label: 'Decks', href: '/', match: (p) => p === '/' || p.startsWith('/deck') },
  { tab: '(players)', icon: 'players', label: 'Players', href: '/players', match: (p) => p.startsWith('/player') },
  { tab: '(opponents)', icon: 'opponentDecks', label: 'Opponent decks', href: '/opponent-decks', match: (p) => p.startsWith('/opponent-deck') },
  { tab: '(events)', icon: 'events', label: 'Events', href: '/events', match: (p) => p.startsWith('/event') },
];

/** Which tab a path belongs to, for highlighting the current page. */
export function tabForPath(path: string): NavTab | null {
  return NAV_PAGES.find((p) => p.match(path))?.tab ?? null;
}

/**
 * The navigation entries themselves: pages, tools (with live sync status) and
 * help. The wide side rail and the phone menu both render exactly this, so
 * the two can never drift apart. The caller decides how a page is reached and
 * can run something (closing a drawer) before any navigation.
 */
export function NavLinks({
  activeTab,
  onPage,
  beforeNavigate,
}: {
  activeTab: NavTab | null;
  onPage: (page: (typeof NAV_PAGES)[number]) => void;
  beforeNavigate?: () => void;
}) {
  const router = useRouter();
  const sync = useSyncStatus();
  const now = useNow(60_000);
  const go = (href: Href) => {
    beforeNavigate?.();
    router.push(href);
  };
  const open = (url: string) => {
    beforeNavigate?.();
    void Linking.openURL(url);
  };

  return (
    <>
      <NavSection title="Pages">
        {NAV_PAGES.map((page) => (
          <NavItem
            key={page.tab}
            icon={page.icon}
            label={page.label}
            active={page.tab === activeTab}
            onPress={() => {
              beforeNavigate?.();
              onPage(page);
            }}
          />
        ))}
      </NavSection>
      <NavSection title="Tools">
        <NavItem icon="add" label="New deck" onPress={() => go('/deck/new')} />
        <NavItem icon="backup" label="Backup & transfer" onPress={() => go('/backup')} />
        <NavItem icon="sync" label="Account & sync" detail={syncSummary(sync, now)} onPress={() => go('/account')} />
      </NavSection>
      <NavSection title="Help">
        <NavItem icon="guide" label="How to use the app" onPress={() => open(GUIDE_URL)} />
        <NavItem icon="feedback" label="Report an issue or suggestion" onPress={() => open(ISSUES_URL)} />
        <NavItem icon="history" label="Version history" detail={`Version ${APP_VERSION}`} onPress={() => go('/changelog')} />
      </NavSection>
    </>
  );
}

/** The current time, refreshed on an interval, so relative times ("5 min ago") stay honest while mounted. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
