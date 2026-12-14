import { usePathname, useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useTheme } from './Themed';

import { useSyncStatus } from '@/lib/syncManager';

/**
 * Floating pill along the bottom of every screen showing background sync
 * activity, a failure, or that changes are waiting for a connection. It is
 * an overlay rather than part of the page flow, so it never shifts what the
 * user is looking at. Hidden when idle and on the sync screen itself.
 */
export function SyncBanner() {
  const status = useSyncStatus();
  const visible = useSyncBannerVisible();
  const theme = useTheme();
  const router = useRouter();
  if (!visible) return null;
  const tone =
    status.state === 'error'
      ? { bg: theme.badSoft, fg: theme.bad, text: `GitHub sync failed, will retry: ${status.lastError}` }
      : status.state === 'offline'
        ? { bg: theme.cardMuted, fg: theme.textSecondary, text: 'Offline · changes will sync when you are back online' }
        : { bg: theme.tintSoft, fg: theme.tint, text: 'Syncing with GitHub…' };
  return (
    <View pointerEvents="box-none" style={styles.footer}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tone.text}
        onPress={() => router.push('/sync')}
        style={[styles.banner, { backgroundColor: tone.bg, borderColor: theme.border, boxShadow: theme.shadow }]}>
        <Text style={[styles.text, { color: tone.fg }]} numberOfLines={2}>
          {tone.text}
        </Text>
      </Pressable>
    </View>
  );
}

/** Whether the pill is showing, so a screen can keep its last control clear of it. */
export function useSyncBannerVisible(): boolean {
  const status = useSyncStatus();
  const pathname = usePathname();
  if (pathname === '/sync' || pathname === '/github-sync' || pathname === '/cloud-sync') return false;
  if (status.state === 'off' || status.state === 'idle') return false;
  if (status.state === 'offline' && !status.dirty) return false;
  return true;
}

/** Room a scrolling screen leaves under its content while the pill is showing. */
export const SYNC_BANNER_CLEARANCE = 56;

const styles = StyleSheet.create({
  footer: { position: 'absolute', left: 0, right: 0, bottom: 12, alignItems: 'center', paddingHorizontal: 12 },
  banner: { maxWidth: 560, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 9 },
  text: { fontSize: 13, fontWeight: '500', textAlign: 'center' },
});
