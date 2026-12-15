import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Text, useTheme } from './Themed';
import { Button, Loading } from './ui';

/** How long the start-up spinner may show before the page offers a way out. */
export const LAUNCH_PATIENCE_MS = 8000;

/**
 * The start-up spinner with a safety net: if the database, its worker or a
 * script has not come up after LAUNCH_PATIENCE_MS, says so and offers a
 * reload instead of spinning forever (a stale cached script after an
 * update, or a worker that never answered, used to leave the page stuck).
 */
export function LaunchWatchdog({ message }: { message?: string }) {
  const theme = useTheme();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const handle = setTimeout(() => setSlow(true), LAUNCH_PATIENCE_MS);
    return () => clearTimeout(handle);
  }, []);
  if (!slow && !message) return <Loading />;
  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      {message ? null : <Loading />}
      <Text style={styles.title}>{message ? 'The app could not start' : 'Still loading…'}</Text>
      <Text muted style={styles.body}>
        {message ?? 'This is taking longer than it should. Reloading usually fixes it; if the app is open in another tab or window, close that first.'}
      </Text>
      {Platform.OS === 'web' ? <Button title="Reload" onPress={() => window.location.reload()} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  body: { textAlign: 'center', maxWidth: 360 },
});
