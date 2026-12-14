import { Stack } from 'expo-router';
import type { ComponentProps } from 'react';

import { MobileHeader } from '@/components/MobileHeader';
import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import { useBreakpoint } from '@/hooks/useBreakpoint';

/**
 * Each tab is a stack, and this one layout serves all four (the folder name
 * lists the groups). Every sub page (a deck, a player, the account…) exists
 * in every tab, so opening one keeps the tab bar or side rail in place and
 * the back button returns to where you were. The first screen of each tab
 * gets the phone header with the menu; sub pages get a back button and
 * their title. Modals (new deck, edit, log match) live in the root stack.
 */
type ScreenOptions = Exclude<NonNullable<ComponentProps<typeof Stack.Screen>['options']>, (...args: never[]) => unknown>;
type HeaderProps = Parameters<NonNullable<ScreenOptions['header']>>[0];

export const unstable_settings = {
  anchor: 'index',
  players: { anchor: 'players' },
  opponents: { anchor: 'opponent-decks' },
  events: { anchor: 'events' },
};

export default function TabStackLayout() {
  const bp = useBreakpoint();
  const headerShown = useClientOnlyValue(false, true);
  // Wide screens show the side rail and a PageHeader inside each tab page instead of a header.
  const first = { headerShown: headerShown && !bp.wide, header: (props: HeaderProps) => <MobileHeader {...props} /> };

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal', headerShown }}>
      <Stack.Screen name="index" options={{ title: 'Decks', ...first }} />
      <Stack.Screen name="players" options={{ title: 'Players', ...first }} />
      <Stack.Screen name="opponent-decks" options={{ title: 'Opponent decks', ...first }} />
      <Stack.Screen name="events" options={{ title: 'Events', ...first }} />
      <Stack.Screen name="backup" options={{ title: 'Backup & transfer' }} />
      <Stack.Screen name="account" options={{ title: 'Account' }} />
      <Stack.Screen name="changelog" options={{ title: 'Version history' }} />
      <Stack.Screen name="deck/[deckId]/index" options={{ title: 'Deck' }} />
      <Stack.Screen name="deck/[deckId]/analytics" options={{ title: 'Analytics' }} />
      <Stack.Screen name="deck/[deckId]/matches" options={{ title: 'Matches' }} />
      <Stack.Screen name="deck/[deckId]/version/[versionId]/index" options={{ title: 'Version' }} />
      <Stack.Screen name="deck/[deckId]/match/[matchId]" options={{ title: 'Match' }} />
      <Stack.Screen name="player/[name]" options={{ title: 'Player' }} />
      <Stack.Screen name="opponent-deck/[name]" options={{ title: 'Opponent deck' }} />
      <Stack.Screen name="event/[name]" options={{ title: 'Event' }} />
    </Stack>
  );
}
