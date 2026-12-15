import { openDatabaseAsync } from 'expo-sqlite';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { LaunchWatchdog } from './LaunchWatchdog';
import { Text, useTheme } from './Themed';
import { Button } from './ui';

import { DATABASE_NAME } from '@/lib/db';
import { claimInstance, isDatabaseLockedError, YIELD_PAGE } from '@/lib/instanceLock';

// Up to 6 s for the previous instance to reach the hand-off page and let go of the file.
const OPEN_ATTEMPTS = 12;
const RETRY_MS = 500;

/**
 * Web only: makes sure this is the one instance using the database before the
 * SQLite provider mounts. A newer instance takes over; an older one is sent
 * to the hand-off page. If the file is still locked after a few tries (for
 * example a browser without Web Locks), explains instead of crashing.
 */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'ready' | 'locked' | 'superseded' | 'failed'>(
    Platform.OS === 'web' ? 'checking' : 'ready'
  );
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const theme = useTheme();

  useEffect(() => {
    if (Platform.OS !== 'web' || state === 'ready') return;
    let cancelled = false;
    (async () => {
      await claimInstance(() => {
        setState('superseded');
        const base = (process.env.EXPO_BASE_URL ?? '').replace(/\/+$/, '');
        window.location.replace(`${base}/${YIELD_PAGE}`);
      });
      for (let i = 0; i < OPEN_ATTEMPTS && !cancelled; i++) {
        try {
          const db = await openDatabaseAsync(DATABASE_NAME);
          await db.closeAsync();
          if (!cancelled) setState('ready');
          return;
        } catch (e) {
          if (!isDatabaseLockedError(e)) {
            // Anything else (a worker or script that failed to load, storage refused) must not
            // leave the spinner running: say what happened and offer a reload.
            if (!cancelled) {
              setFailure(e instanceof Error ? e.message : String(e));
              setState('failed');
            }
            return;
          }
          // The previous instance may still be releasing its file handles.
          await new Promise((r) => setTimeout(r, RETRY_MS));
        }
      }
      if (!cancelled) setState('locked');
    })().catch((e: unknown) => {
      if (!cancelled) {
        setFailure(e instanceof Error ? e.message : String(e));
        setState('failed');
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  if (state === 'ready') return <>{children}</>;
  if (state === 'failed') return <LaunchWatchdog message={`Could not open the database: ${failure}`} />;
  if (state === 'locked') {
    return (
      <View style={[styles.screen, { backgroundColor: theme.background }]}>
        <Text style={styles.title}>Already open somewhere else</Text>
        <Text muted style={styles.body}>
          The app can only be open in one tab or window at a time. Close the other one, then try again.
        </Text>
        <Button
          title="Try again"
          onPress={() => {
            setState('checking');
            setAttempt((n) => n + 1);
          }}
        />
      </View>
    );
  }
  return <LaunchWatchdog />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '600', textAlign: 'center' },
  body: { textAlign: 'center', maxWidth: 360 },
});
