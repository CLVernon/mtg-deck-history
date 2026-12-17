import { Image, StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import type { CardData } from '@/lib/cardData';
import { companionChecks, describeCompanionCheck, type CompanionCheck } from '@/lib/companion';
import { averageManaValue, describeStatus, groupByType, legality, lookupIn, manaCurve, totalPrice, type TypeSection } from '@/lib/deckStats';
import { countCards, type ParsedDecklist } from '@/lib/links';

const PLURALS: Record<string, string> = {
  Creature: 'Creatures',
  Planeswalker: 'Planeswalkers',
  Battle: 'Battles',
  Instant: 'Instants',
  Sorcery: 'Sorceries',
  Artifact: 'Artifacts',
  Enchantment: 'Enchantments',
  Land: 'Lands',
  Other: 'Other',
  Unknown: 'Not looked up yet',
};

/**
 * A deck list as pictures: a summary line, legality in the deck's format,
 * the mana curve, then the main deck by card type and the sideboard, each
 * card as its Scryfall image with a count. Cards Scryfall has not answered
 * for yet (or does not know) are listed by name. A companion in the
 * sideboard gets a line saying whether the main deck follows its rule.
 */
export function DeckListView({ list, data, loading, format }: { list: ParsedDecklist; data: ReadonlyMap<string, CardData>; loading: boolean; format: string }) {
  const theme = useTheme();
  const lookup = lookupIn(data);
  const mainCount = countCards(list.main);
  const avg = averageManaValue(list.main, lookup);
  const price = totalPrice([...list.main, ...list.sideboard], lookup);
  const legal = legality([...list.main, ...list.sideboard], lookup, format);
  const curve = manaCurve(list.main, lookup);
  const companions = companionChecks(list, lookup, format);
  const peak = Math.max(1, ...curve.map((b) => b.count));
  const summary = [
    `${mainCount} ${mainCount === 1 ? 'card' : 'cards'}`,
    avg === null ? null : `average mana value ${avg.toFixed(1)}`,
    price.usd > 0 ? `about $${Math.round(price.usd)}${price.unpriced > 0 ? ' (some unpriced)' : ''}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.container}>
      <Text muted style={styles.summary}>
        {summary}
        {loading ? ' · looking up cards…' : ''}
      </Text>
      {legal.format ? (
        legal.problems.length > 0 ? (
          <Text style={[styles.legality, { color: theme.bad }]}>
            Not {format} legal: {legal.problems.map((p) => `${p.name} (${describeStatus(p.status)})`).join(', ')}
          </Text>
        ) : legal.unknown > 0 ? (
          <Text muted style={styles.legality}>
            {format} legality: {legal.unknown} {legal.unknown === 1 ? 'card' : 'cards'} not checked yet
          </Text>
        ) : legal.checked > 0 ? (
          <Text style={[styles.legality, { color: theme.good }]}>{format} legal</Text>
        ) : null
      ) : null}
      {companions.map((c) => (
        <Text key={c.name} style={[styles.legality, { color: companionColor(c, theme) }]}>
          {describeCompanionCheck(c)}
        </Text>
      ))}
      {curve.some((b) => b.count > 0) ? (
        <View style={styles.curve} accessibilityLabel={`Mana curve: ${curve.map((b) => `${b.label}: ${b.count}`).join(', ')}`}>
          {curve.map((b) => (
            <View key={b.label} style={styles.bar}>
              <Text muted style={styles.barCount}>
                {b.count > 0 ? b.count : ''}
              </Text>
              <View style={[styles.barFill, { height: Math.max(2, (b.count / peak) * 56), backgroundColor: b.count > 0 ? theme.tint : theme.border }]} />
              <Text muted style={styles.barLabel}>
                {b.label}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
      {groupByType(list.main, lookup).map((s) => (
        <Section key={s.group} title={PLURALS[s.group] ?? s.group} section={s} data={data} />
      ))}
      {list.sideboard.length > 0 ? (
        <Section title="Sideboard" section={{ group: 'Other', count: countCards(list.sideboard), cards: list.sideboard }} data={data} />
      ) : null}
    </View>
  );
}

/** Green when the companion works, red when a card breaks its rule, muted while cards are still unknown. */
export function companionColor(check: CompanionCheck, theme: { good: string; bad: string; textSecondary: string }): string {
  return check.status === 'ok' ? theme.good : check.status === 'broken' ? theme.bad : theme.textSecondary;
}

function Section({ title, section, data }: { title: string; section: TypeSection; data: ReadonlyMap<string, CardData> }) {
  const theme = useTheme();
  const lookup = lookupIn(data);
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {title} ({section.count})
      </Text>
      <View style={styles.tiles}>
        {section.cards.map((c) => {
          const card = lookup(c.name);
          return card?.image_small ? (
            <View key={c.name} style={styles.tile} accessibilityLabel={`${c.quantity} ${card.name}`}>
              <Image source={{ uri: card.image_small }} style={[styles.image, { backgroundColor: theme.cardMuted }]} accessibilityLabel={card.name} />
              <View style={[styles.badge, { backgroundColor: theme.text }]}>
                <Text style={[styles.badgeText, { color: theme.background }]}>{c.quantity}</Text>
              </View>
            </View>
          ) : (
            <View key={c.name} style={[styles.pill, { backgroundColor: theme.cardMuted }]}>
              <Text style={styles.pillText}>
                {c.quantity} {card?.name ?? c.name}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  summary: { fontSize: 13 },
  legality: { fontSize: 13, fontWeight: '600', marginTop: -8 },
  curve: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 4 },
  bar: { flex: 1, alignItems: 'center', gap: 2 },
  barCount: { fontSize: 11, height: 14 },
  barFill: { width: '100%', borderRadius: 4 },
  barLabel: { fontSize: 11 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '600' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: 88, height: 123 },
  image: { width: 88, height: 123, borderRadius: 5 },
  badge: { position: 'absolute', right: 4, bottom: 4, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  pillText: { fontSize: 13 },
});
