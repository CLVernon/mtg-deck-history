import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text, useTheme } from './Themed';
import { Card } from './ui';

import { useBreakpoint } from '@/hooks/useBreakpoint';

import {
  formatRate,
  formatRecord,
  gameWinRate,
  matchWinRate,
  playDrawSplit,
  recentForm,
  type MatchLike,
  type Outcome,
  type Record,
} from '@/lib/analytics';

export function StatTile({
  label,
  value,
  sub,
  style,
}: {
  label: string;
  value: string;
  sub?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.card, borderColor: theme.border, boxShadow: theme.shadow }, style]}>
      <Text muted style={styles.tileLabel}>
        {label}
      </Text>
      <Text style={styles.tileValue}>{value}</Text>
      {sub ? (
        <Text muted style={styles.tileSub}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** The standard four-tile summary used across analytics screens. */
export function RecordTiles({ record }: { record: Record }) {
  const bp = useBreakpoint();
  // Two across on phones, all four in a row once there is room.
  const tile = bp.compact ? styles.tileHalf : styles.tileQuarter;
  return (
    <View style={styles.tiles}>
      <StatTile style={tile} label="Matches" value={String(record.matches)} sub={formatRecord(record, 'match')} />
      <StatTile style={tile} label="Match win rate" value={formatRate(matchWinRate(record))} sub="draws excluded" />
      <StatTile style={tile} label="Games" value={formatRecord(record, 'game')} sub="W-L-D" />
      <StatTile style={tile} label="Game win rate" value={formatRate(gameWinRate(record))} sub="draws excluded" />
    </View>
  );
}

export function OutcomeDot({ outcome, size = 22 }: { outcome: Outcome; size?: number }) {
  const theme = useTheme();
  const bg = outcome === 'W' ? theme.good : outcome === 'L' ? theme.bad : theme.neutral;
  return (
    <View
      accessibilityLabel={outcome === 'W' ? 'Win' : outcome === 'L' ? 'Loss' : 'Draw'}
      style={[styles.dot, { backgroundColor: bg, width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.dotText, { fontSize: size * 0.55 }]}>{outcome}</Text>
    </View>
  );
}

export function OutcomeBadge({ outcome }: { outcome: Outcome }) {
  const theme = useTheme();
  const [bg, fg, label] =
    outcome === 'W'
      ? [theme.goodSoft, theme.good, 'Win']
      : outcome === 'L'
        ? [theme.badSoft, theme.bad, 'Loss']
        : [theme.neutralSoft, theme.neutral, 'Draw'];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function RecentForm({ matches, count = 10 }: { matches: MatchLike[]; count?: number }) {
  const form = recentForm(matches, count);
  if (form.length === 0) return null;
  return (
    <Card>
      <Text style={styles.cardTitle}>Recent form</Text>
      <View style={styles.formRow}>
        {form.map((o, i) => (
          <OutcomeDot key={i} outcome={o} />
        ))}
      </View>
      <Text muted style={styles.tileSub}>
        {form.length === 1 ? 'Last match' : `Last ${form.length} matches, oldest to newest`}
      </Text>
    </Card>
  );
}

/** Win rate when game 1 was on the play vs on the draw. Hidden until something is recorded. */
export function PlayDrawCard({ matches }: { matches: MatchLike[] }) {
  const split = playDrawSplit(matches);
  if (split.play.matches + split.draw.matches === 0) return null;
  return (
    <Card>
      <Text style={styles.cardTitle}>Play vs draw</Text>
      <View style={styles.barList}>
        <RecordBar label="On the play" record={split.play} />
        <RecordBar label="On the draw" record={split.draw} />
      </View>
      {split.unknown > 0 ? (
        <Text muted style={styles.tileSub}>
          {split.unknown} {split.unknown === 1 ? 'match' : 'matches'} without game 1 recorded
        </Text>
      ) : null}
    </Card>
  );
}

/**
 * One horizontal bar per group: label, record, and a win-rate bar. The fill is
 * the accent hue; the track is a lighter step of the same hue. Labels carry
 * the numbers, so color is never the only encoding.
 */
export function RecordBar({
  label,
  record,
  onPress,
  sublabel,
}: {
  label: string;
  record: Record;
  onPress?: () => void;
  sublabel?: string;
}) {
  const theme = useTheme();
  const rate = matchWinRate(record);
  const pct = rate === null ? 0 : Math.round(rate * 100);
  const content = (
    <View style={styles.bar}>
      <View style={styles.barHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.barLabel} numberOfLines={1}>
            {label}
          </Text>
          {sublabel ? (
            <Text muted style={styles.tileSub}>
              {sublabel}
            </Text>
          ) : null}
        </View>
        <Text muted style={styles.barRecord}>
          {formatRecord(record)} · {record.matches} {record.matches === 1 ? 'match' : 'matches'}
        </Text>
        <Text style={styles.barRate}>{formatRate(rate)}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.track }]}>
        <View style={[styles.fill, { backgroundColor: theme.tint, width: `${pct}%` }]} />
      </View>
    </View>
  );
  return content;
}

export function RecordBarList<T extends { key: string; label: string; record: Record }>({
  groups,
  limit,
  onPressGroup,
  sublabelOf,
}: {
  groups: T[];
  limit?: number;
  onPressGroup?: (group: T) => void;
  sublabelOf?: (group: T) => string | undefined;
}) {
  const shown = limit ? groups.slice(0, limit) : groups;
  return (
    <View style={styles.barList}>
      {shown.map((g) => (
        <PressableBar key={g.key} onPress={onPressGroup ? () => onPressGroup(g) : undefined}>
          <RecordBar label={g.label} record={g.record} sublabel={sublabelOf?.(g)} />
        </PressableBar>
      ))}
      {limit && groups.length > limit ? (
        <Text muted style={styles.tileSub}>
          +{groups.length - limit} more
        </Text>
      ) : null}
    </View>
  );
}

function PressableBar({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (!onPress) return <>{children}</>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tileHalf: { flexBasis: '47%' },
  tileQuarter: { flexBasis: '22%' },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 2,
  },
  tileLabel: { fontSize: 12, fontWeight: '500' },
  tileValue: { fontSize: 26, fontWeight: '700', letterSpacing: -0.5 },
  tileSub: { fontSize: 12 },
  dot: { alignItems: 'center', justifyContent: 'center' },
  dotText: { color: '#ffffff', fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  formRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  bar: { gap: 6 },
  barHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { fontSize: 15, fontWeight: '500' },
  barRecord: { fontSize: 12 },
  barRate: { fontSize: 15, fontWeight: '600', minWidth: 44, textAlign: 'right' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  barList: { gap: 14 },
});
