import { Tabs } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';

import { symbolName } from '@/components/icons';
import { MobileHeader } from '@/components/MobileHeader';
import { SideNav } from '@/components/SideNav';
import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { useBreakpoint } from '@/hooks/useBreakpoint';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = Colors[colorScheme];
  const bp = useBreakpoint();
  const headerShown = useClientOnlyValue(false, true);

  return (
    <Tabs
      tabBar={bp.wide ? (props) => <SideNav {...props} /> : undefined}
      screenOptions={{
        tabBarActiveTintColor: palette.tabIconSelected,
        tabBarInactiveTintColor: palette.tabIconDefault,
        // Wide screens get the side rail and a page title inside each screen.
        headerShown: headerShown && !bp.wide,
        header: (props) => <MobileHeader {...props} />,
        tabBarPosition: bp.wide ? 'left' : 'bottom',
        tabBarStyle: bp.wide ? undefined : { borderTopColor: palette.border, backgroundColor: palette.rail },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Decks',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('decks')} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="players"
        options={{
          title: 'Players',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('players')} tintColor={color} size={26} />
          ),
        }}
      />
      <Tabs.Screen
        name="opponent-decks"
        options={{
          title: 'Opp. decks',
          tabBarIcon: ({ color }) => (
            <SymbolView name={symbolName('opponentDecks')} tintColor={color} size={26} />
          ),
        }}
      />
    </Tabs>
  );
}
