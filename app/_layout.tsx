import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { Suspense, useEffect } from 'react';
import 'react-native-reanimated';

import { SyncController } from '@/components/SyncController';
import { useColorScheme } from '@/components/useColorScheme';
import { Loading } from '@/components/ui';
import Colors from '@/constants/Colors';
import { DATABASE_NAME, migrateDatabase } from '@/lib/db';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: '(tabs)',
};

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return (
    <Suspense fallback={<Loading />}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
        <SyncController />
        <RootLayoutNav />
      </SQLiteProvider>
    </Suspense>
  );
}

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const palette = Colors[colorScheme];
  const base = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: palette.tint,
      background: palette.background,
      card: palette.card,
      text: palette.text,
      border: palette.border,
    },
  };

  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="deck/new" options={{ title: 'New deck', presentation: 'modal' }} />
        <Stack.Screen name="backup" options={{ title: 'Backup & transfer' }} />
        <Stack.Screen name="github-sync" options={{ title: 'GitHub sync' }} />
        <Stack.Screen name="deck/[deckId]/index" options={{ title: 'Deck' }} />
        <Stack.Screen name="deck/[deckId]/edit" options={{ title: 'Edit deck', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/analytics" options={{ title: 'Analytics' }} />
        <Stack.Screen name="deck/[deckId]/matches" options={{ title: 'Matches' }} />
        <Stack.Screen name="deck/[deckId]/version/new" options={{ title: 'New version', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/version/[versionId]/index" options={{ title: 'Version' }} />
        <Stack.Screen name="deck/[deckId]/version/[versionId]/edit" options={{ title: 'Edit version', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/version/[versionId]/guide/new" options={{ title: 'New matchup plan', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/version/[versionId]/guide/[entryId]" options={{ title: 'Matchup plan', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/match/new" options={{ title: 'Log match', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/match/[matchId]" options={{ title: 'Match' }} />
        <Stack.Screen name="player/[name]" options={{ title: 'Player' }} />
        <Stack.Screen name="opponent-deck/[name]" options={{ title: 'Opponent deck' }} />
      </Stack>
    </ThemeProvider>
  );
}
