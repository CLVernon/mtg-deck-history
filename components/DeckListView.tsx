import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Checkbox } from '@/components/ui';
import { useBoolPreference } from '@/hooks/usePreference';
import type { CardData } from '@/lib/cardData';
import { companionChecks, describeCompanionCheck, type CompanionCheck } from '@/lib/companion';
import { averageManaValue, costColumns, describeStatus, legality, lookupIn, tilesFor, type CardLookup } from '@/lib/deckStats';
import { PREFERENCE_KEYS } from '@/lib/preferences';
import { countCards, type ParsedCard, type ParsedDecklist } from '@/lib/links';

export type ListSection = 'main' | 'sideboard';

/** How much of a stacked card stays visible: enough for its name strip. */
const PEEK = 28;
const GAP = 8;
const MIN_TILE = 64;
const MAX_TILE = 110;

/**
 * What a deck list adds up to: card count and average mana value, legality
 * in the deck's format and any companion check. Shown with the version's
 * details whichever way the list is displayed, and in the editor.
 */
export function DeckListStats({ list, data, loading, format }: { list: ParsedDecklist; data: ReadonlyMap<string, CardData>; loading: boolean; format: string }) {
  const theme = useTheme();
  const lookup = lookupIn(data);
  const mainCount = countCards(list.main);
  const avg = averageManaValue(list.main, lookup);
  const legal = legality([...list.main, ...list.sideboard], lookup, format);
  const companions = companionChecks(list, lookup, format);
  const summary = [`${mainCount} ${mainCount === 1 ? 'card' : 'cards'}`, avg === null ? null : `average mana value ${avg.toFixed(1)}`].filter(Boolean).join(' · ');
  return (
    <View style={styles.stats}>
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
    </View>
  );
}

/**
 * A deck list laid out like MTGO: the main deck and the sideboard as
 * columns by mana value (lands in their own column), each card as its
 * Scryfall image stacked under the one above. Two checkboxes, remembered on
 * the device, choose between one tile per card with its count and one tile
 * per copy, and whether a name strip is drawn. Tapping a card shows it
 * large; with `onChangeCount` the preview also lets the count be changed
 * and, with `onMove`, a copy moved to the other section, for the editor.
 */
export function DeckListView({
  list,
  data,
  onChangeCount,
  onMove,
}: {
  list: ParsedDecklist;
  data: ReadonlyMap<string, CardData>;
  onChangeCount?: (section: ListSection, name: string, delta: number) => void;
  /** Moves one copy of a card from `section` to the other section. */
  onMove?: (section: ListSection, name: string) => void;
}) {
  const lookup = lookupIn(data);
  const [eachCopy, setEachCopy] = useBoolPreference(PREFERENCE_KEYS.visualEachCopy, false);
  const [showNames, setShowNames] = useBoolPreference(PREFERENCE_KEYS.visualNames, false);
  const [preview, setPreview] = useState<{ section: ListSection; name: string } | null>(null);
  const previewCard = preview ? (preview.section === 'main' ? list.main : list.sideboard).find((c) => c.name === preview.name) ?? null : null;

  return (
    <View style={styles.container}>
      <View style={styles.options}>
        <Checkbox label="Each copy separately" checked={eachCopy} onChange={setEachCopy} />
        <Checkbox label="Card names" checked={showNames} onChange={setShowNames} />
      </View>
      {list.main.length > 0 ? <Columns cards={list.main} lookup={lookup} eachCopy={eachCopy} showNames={showNames} onPress={(name) => setPreview({ section: 'main', name })} /> : null}
      {list.sideboard.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.blockTitle}>Sideboard ({countCards(list.sideboard)})</Text>
          <Columns cards={list.sideboard} lookup={lookup} eachCopy={eachCopy} showNames={showNames} onPress={(name) => setPreview({ section: 'sideboard', name })} />
        </View>
      ) : null}
      <CardPreview
        card={previewCard}
        data={previewCard ? lookup(previewCard.name) : undefined}
        onClose={() => setPreview(null)}
        onChangeCount={onChangeCount && preview ? (delta) => onChangeCount(preview.section, preview.name, delta) : undefined}
        onMove={
          onMove && preview
            ? () => {
                onMove(preview.section, preview.name);
                // Follow the card when its last copy leaves the section.
                if (previewCard && previewCard.quantity <= 1) setPreview({ section: otherSection(preview.section), name: preview.name });
              }
            : undefined
        }
        section={preview?.section ?? 'main'}
      />
    </View>
  );
}

/** Green when the companion works, red when a card breaks its rule, muted while cards are still unknown. */
export function companionColor(check: CompanionCheck, theme: { good: string; bad: string; textSecondary: string }): string {
  return check.status === 'ok' ? theme.good : check.status === 'broken' ? theme.bad : theme.textSecondary;
}

/** The columns by mana value. Tiles are sized to fit the width when they can, and scroll sideways when they cannot. */
function Columns({ cards, lookup, eachCopy, showNames, onPress }: { cards: ParsedCard[]; lookup: CardLookup; eachCopy: boolean; showNames: boolean; onPress: (name: string) => void }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const columns = costColumns(cards, lookup);
  const n = Math.max(1, columns.length);
  const fit = width > 0 ? Math.floor((width - (n - 1) * GAP) / n) : MAX_TILE;
  const tile = Math.max(MIN_TILE, Math.min(MAX_TILE, fit));
  const height = Math.round(tile * 1.4);
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP }}>
        {columns.map((col) => (
          <View key={col.key} style={{ width: tile }} accessibilityLabel={`${col.label}: ${col.count} ${col.count === 1 ? 'card' : 'cards'}`}>
            <View style={styles.columnHeader}>
              <Text style={styles.columnLabel}>{col.label}</Text>
              <Text muted style={styles.columnCount}>
                {col.count}
              </Text>
            </View>
            {tilesFor(col.cards, eachCopy).map(({ card: c, copy }, i) => {
              const card = lookup(c.name);
              const name = card?.name ?? c.name;
              const label = copy === 0 ? `${c.quantity} ${name}` : name;
              // Cards without a picture always carry their name: a blank tile says nothing.
              const strip = showNames || !card?.image_small;
              return (
                <Pressable
                  key={copy === 0 ? c.name : `${c.name}#${copy}`}
                  onPress={() => onPress(c.name)}
                  accessibilityRole="button"
                  accessibilityLabel={copy === 0 ? label : `${name} (copy ${copy} of ${c.quantity})`}
                  style={[styles.tile, { width: tile, height, marginTop: i === 0 ? 0 : PEEK - height, backgroundColor: theme.cardMuted, borderColor: theme.border }]}
                >
                  {card?.image_small ? <Image source={{ uri: card.image_small }} style={[styles.image, { width: tile, height }]} accessibilityLabel={copy <= 1 ? name : ''} /> : null}
                  {strip ? (
                    <View style={[styles.strip, card?.image_small ? styles.stripOnImage : null]}>
                      <Text numberOfLines={1} style={[styles.stripText, { color: card?.image_small ? '#fff' : theme.text }]}>
                        {label}
                      </Text>
                    </View>
                  ) : copy === 0 ? (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{c.quantity}</Text>
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

/** A card shown large, with its count controls when the list is being edited. */
function otherSection(section: ListSection): ListSection {
  return section === 'main' ? 'sideboard' : 'main';
}

function CardPreview({
  card,
  data,
  section,
  onClose,
  onChangeCount,
  onMove,
}: {
  card: ParsedCard | null;
  data: CardData | undefined;
  section: ListSection;
  onClose: () => void;
  onChangeCount?: (delta: number) => void;
  onMove?: () => void;
}) {
  const theme = useTheme();
  const image = data?.image_normal || data?.image_small || '';
  return (
    <Modal visible={card !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={[styles.previewCard, { backgroundColor: theme.card }]} onPress={() => undefined}>
          {image ? (
            <Image source={{ uri: image }} style={[styles.previewImage, { backgroundColor: theme.cardMuted }]} accessibilityLabel={data?.name ?? card?.name} />
          ) : (
            <View style={[styles.previewImage, styles.previewMissing, { backgroundColor: theme.cardMuted }]}>
              <Text muted>No picture yet</Text>
            </View>
          )}
          <Text style={styles.previewName}>{data?.name ?? card?.name}</Text>
          {data?.type_line ? (
            <Text muted style={styles.previewType}>
              {data.type_line}
            </Text>
          ) : null}
          {onChangeCount && card ? (
            <View style={styles.counter}>
              <Pressable onPress={() => onChangeCount(-1)} accessibilityRole="button" accessibilityLabel="Remove one" style={[styles.counterButton, { backgroundColor: theme.cardMuted }]}>
                <Text style={styles.counterText}>−</Text>
              </Pressable>
              <Text style={styles.count}>{card.quantity}</Text>
              <Pressable onPress={() => onChangeCount(1)} accessibilityRole="button" accessibilityLabel="Add one" style={[styles.counterButton, { backgroundColor: theme.cardMuted }]}>
                <Text style={styles.counterText}>+</Text>
              </Pressable>
            </View>
          ) : null}
          {onMove && card ? <Button title={section === 'main' ? 'Move one to sideboard' : 'Move one to main deck'} variant="secondary" onPress={onMove} /> : null}
          <Button title="Done" variant="ghost" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  options: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  stats: { gap: 6 },
  summary: { fontSize: 13 },
  legality: { fontSize: 13, fontWeight: '600' },
  block: { gap: 8 },
  blockTitle: { fontSize: 14, fontWeight: '600' },
  columnHeader: { flexDirection: 'row', alignItems: 'baseline', gap: 4, marginBottom: 4 },
  columnLabel: { fontSize: 13, fontWeight: '700' },
  columnCount: { fontSize: 11 },
  tile: { borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  image: { borderRadius: 5 },
  strip: { position: 'absolute', left: 0, right: 0, top: 0, height: PEEK, justifyContent: 'center', paddingHorizontal: 4 },
  stripOnImage: { backgroundColor: 'rgba(0,0,0,0.7)' },
  stripText: { fontSize: 11, fontWeight: '600' },
  badge: { position: 'absolute', right: 4, top: 4, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.75)' },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#fff' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  previewCard: { borderRadius: 16, padding: 16, gap: 8, alignItems: 'center', maxWidth: 360, width: '100%' },
  previewImage: { width: 280, height: 391, borderRadius: 12 },
  previewMissing: { alignItems: 'center', justifyContent: 'center' },
  previewName: { fontSize: 16, fontWeight: '600', textAlign: 'center' },
  previewType: { fontSize: 13, textAlign: 'center' },
  counter: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  counterButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  counterText: { fontSize: 22, fontWeight: '600', lineHeight: 26 },
  count: { fontSize: 18, fontWeight: '700', minWidth: 28, textAlign: 'center' },
});
