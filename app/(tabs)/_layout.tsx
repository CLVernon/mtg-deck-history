import { SymbolView } from 'expo-symbols';
import { Tabs } from 'expo-router';

import { symbolName } from '@/components/icons';
import { useClientOnlyValue } from '@/components/useClientOnlyValue';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const palette = Colors[colorScheme];

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: palette.tabIconSelected,
        tabBarInactiveTintColor: palette.tabIconDefault,
        headerShown: useClientOnlyValue(false, true),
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
