import { Tabs } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';

import { symbolName } from '@/components/icons';
import { SideNav } from '@/components/SideNav';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useBreakpoint } from '@/hooks/useBreakpoint';

/**
 * The four tabs. Each is a stack (see the shared layout in
 * `(decks,players,opponents,events)`), so the bottom bar or the side rail stays
 * while you are inside a deck, a player or the account.
 */
export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = Colors[colorScheme];
  const bp = useBreakpoint();

  return (
    <Tabs
      tabBar={bp.wide ? (props) => <SideNav {...props} /> : undefined}
      screenOptions={{
        tabBarActiveTintColor: palette.tabIconSelected,
        tabBarInactiveTintColor: palette.tabIconDefault,
        headerShown: false,
        tabBarPosition: bp.wide ? 'left' : 'bottom',
        tabBarStyle: bp.wide ? undefined : { borderTopColor: palette.border, backgroundColor: palette.rail },
      }}>
      <Tabs.Screen
        name="(decks)"
        options={{
          title: 'Decks',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('decks')} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="(players)"
        options={{
          title: 'Players',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('players')} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="(opponents)"
        options={{
          title: 'Opp. decks',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('opponentDecks')} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="(events)"
        options={{
          title: 'Events',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('events')} tintColor={color} size={26} />
          ),
        }}
      />
    </Tabs>
  );
}
