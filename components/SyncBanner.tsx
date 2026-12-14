import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Text, useTheme } from './Themed';

import { useSyncStatus } from '@/lib/syncManager';

/**
 * Thin line under the header showing background sync activity, a failure, or
 * that changes are waiting for a connection. Hidden when idle.
 */
export function SyncBanner() {
  const status = useSyncStatus();
  const theme = useTheme();
  const router = useRouter();
  if (status.state === 'off' || status.state === 'idle') return null;
  if (status.state === 'offline' && !status.dirty) return null;
  const tone =
    status.state === 'error'
      ? { bg: theme.badSoft, fg: theme.bad, text: `GitHub sync failed, will retry: ${status.lastError}` }
      : status.state === 'offline'
        ? { bg: theme.cardMuted, fg: theme.textSecondary, text: 'Offline · changes will sync when you are back online' }
        : { bg: theme.tintSoft, fg: theme.tint, text: 'Syncing with GitHub…' };
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/github-sync')} style={[styles.banner, { backgroundColor: tone.bg }]}>
      <Text style={[styles.text, { color: tone.fg }]} numberOfLines={2}>
        {tone.text}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  text: { fontSize: 13, fontWeight: '500' },
});
