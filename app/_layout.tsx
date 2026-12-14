import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { Suspense, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import 'react-native-reanimated';

import { DatabaseGate } from '@/components/DatabaseGate';
import { SyncController } from '@/components/SyncController';
import { Text } from '@/components/Themed';
import { useColorScheme } from '@/components/useColorScheme';
import { Button, Loading } from '@/components/ui';
import Colors from '@/constants/Colors';
import { DATABASE_NAME, migrateDatabase } from '@/lib/db';
import { isDatabaseLockedError } from '@/lib/instanceLock';

/** Catches errors thrown while the app starts; explains the database-lock case in plain words. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  const locked = isDatabaseLockedError(error);
  return (
    <View style={styles.errorScreen}>
      <Text style={styles.errorTitle}>{locked ? 'Already open somewhere else' : 'Something went wrong'}</Text>
      <Text muted style={styles.errorBody}>
        {locked
          ? 'The app can only be open in one tab or window at a time. Close the other one, then try again.'
          : error.message}
      </Text>
      <Button title="Try again" onPress={() => void retry()} />
    </View>
  );
}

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
      <DatabaseGate>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
          <SyncController />
          <RootLayoutNav />
        </SQLiteProvider>
      </DatabaseGate>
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
        <Stack.Screen name="sync" options={{ title: 'Sync' }} />
        <Stack.Screen name="github-sync" options={{ title: 'GitHub sync' }} />
        <Stack.Screen name="cloud-sync" options={{ title: 'Cloudflare sync' }} />
        <Stack.Screen name="deck/[deckId]/index" options={{ title: 'Deck' }} />
        <Stack.Screen name="deck/[deckId]/edit" options={{ title: 'Edit deck', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/analytics" options={{ title: 'Analytics' }} />
        <Stack.Screen name="deck/[deckId]/matches" options={{ title: 'Matches' }} />
        <Stack.Screen name="deck/[deckId]/version/new" options={{ title: 'New version', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/version/[versionId]/index" options={{ title: 'Version' }} />
        <Stack.Screen
          name="deck/[deckId]/version/[versionId]/edit"
          options={{ title: 'Edit version', presentation: 'modal' }}
        />
        <Stack.Screen
          name="deck/[deckId]/version/[versionId]/guide/new"
          options={{ title: 'New matchup plan', presentation: 'modal' }}
        />
        <Stack.Screen
          name="deck/[deckId]/version/[versionId]/guide/[entryId]"
          options={{ title: 'Matchup plan', presentation: 'modal' }}
        />
        <Stack.Screen name="deck/[deckId]/match/new" options={{ title: 'Log match', presentation: 'modal' }} />
        <Stack.Screen name="deck/[deckId]/match/[matchId]" options={{ title: 'Match' }} />
        <Stack.Screen name="player/[name]" options={{ title: 'Player' }} />
        <Stack.Screen name="opponent-deck/[name]" options={{ title: 'Opponent deck' }} />
      </Stack>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  errorScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  errorTitle: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  errorBody: { textAlign: 'center', maxWidth: 360 },
});
