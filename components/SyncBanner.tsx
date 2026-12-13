import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text, useTheme } from './Themed';

import { useSyncStatus } from '@/lib/syncManager';

/** Thin line under the header showing background sync activity or a failure. Hidden when idle. */
export function SyncBanner() {
  const status = useSyncStatus();
  const theme = useTheme();
  const router = useRouter();
  if (status.state === 'off' || status.state === 'idle') return null;
  const failed = status.state === 'error';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push('/github-sync')}
      style={[styles.banner, { backgroundColor: failed ? theme.badSoft : theme.tintSoft }]}>
      <Text style={[styles.text, { color: failed ? theme.bad : theme.tint }]} numberOfLines={2}>
        {failed ? `GitHub sync failed: ${status.lastError}` : 'Syncing with GitHub…'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  text: { fontSize: 13, fontWeight: '500' },
});
