import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { CardListEditor } from '@/components/CardListEditor';
import { DeckListStats, DeckListView, type ListSection } from '@/components/DeckListView';
import { Text, useTheme } from '@/components/Themed';
import { Button, Field } from '@/components/ui';
import { parseCardLines, formatCardLines, type CardLine } from '@/lib/cardLines';
import { formatDecklist } from '@/lib/decklistExport';
import { deckSizeRule, describeDeckSize } from '@/lib/deckRules';
import { countCards, parseDecklist, type ParsedCard } from '@/lib/links';
import type { VersionInput } from '@/lib/types';
import { useBreakpoint } from '@/hooks/useBreakpoint';
import { useCardData } from '@/hooks/useCardData';

export type VersionDraft = VersionInput;

export const emptyVersionDraft = (): VersionDraft => ({ label: '', moxfield_url: '', decklist: '', notes: '' });

const toLine = (c: ParsedCard): CardLine => ({ count: c.quantity, name: c.name });
const toCard = (l: CardLine): ParsedCard => ({ quantity: l.count, name: l.name });

/**
 * The fields that describe one deck version; shared by the version form and
 * the new-deck form. The deck list is edited as card rows (main deck and
 * sideboard, Scryfall names) and stored as the plain text format; a pasted
 * list can replace the rows. The list is shown visually as it is typed,
 * beside the rows (under them on a phone), and tapping a card there
 * changes its count.
 */
export function VersionFields({
  value,
  onChange,
  urlError,
  format = '',
  showNotes = true,
  autoFocusLabel = false,
}: {
  value: VersionDraft;
  onChange: (next: VersionDraft) => void;
  urlError?: string;
  /** The deck's format, for the expected deck size. */
  format?: string;
  showNotes?: boolean;
  autoFocusLabel?: boolean;
}) {
  const theme = useTheme();
  const bp = useBreakpoint();
  const parsed = useMemo(() => parseDecklist(value.decklist), [value.decklist]);
  const size = describeDeckSize(countCards(parsed.main), countCards(parsed.sideboard), deckSizeRule(format));
  const cardNames = useMemo(() => [...parsed.main, ...parsed.sideboard].map((c) => c.name), [parsed]);
  const cards = useCardData(cardNames, { debounceMs: 800 });
  // The row editors keep their own rows; bumping this resets them from the text (after a paste).
  const [revision, setRevision] = useState(0);
  const [pasting, setPasting] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const set = (patch: Partial<VersionDraft>) => onChange({ ...value, ...patch });
  const setMain = (text: string) =>
    set({ decklist: formatDecklist({ main: parseCardLines(text).map(toCard), sideboard: parsed.sideboard }) });
  const setSide = (text: string) =>
    set({ decklist: formatDecklist({ main: parsed.main, sideboard: parseCardLines(text).map(toCard) }) });
  /** A count change from the visual list: the rows are rebuilt from the text afterwards. */
  const changeCount = (section: ListSection, name: string, delta: number) => {
    const bump = (list: ParsedCard[]) =>
      list.map((c) => (c.name === name ? { ...c, quantity: c.quantity + delta } : c)).filter((c) => c.quantity > 0);
    set({
      decklist: formatDecklist({
        main: section === 'main' ? bump(parsed.main) : parsed.main,
        sideboard: section === 'sideboard' ? bump(parsed.sideboard) : parsed.sideboard,
      }),
    });
    setRevision((r) => r + 1);
  };
  /** Moves one copy between main deck and sideboard, appending the card to the other section when it is not there yet. */
  const moveCard = (from: ListSection, name: string) => {
    const take = (list: ParsedCard[]) =>
      list.map((c) => (c.name === name ? { ...c, quantity: c.quantity - 1 } : c)).filter((c) => c.quantity > 0);
    const give = (list: ParsedCard[]) =>
      list.some((c) => c.name === name) ? list.map((c) => (c.name === name ? { ...c, quantity: c.quantity + 1 } : c)) : [...list, { name, quantity: 1 }];
    set({
      decklist: formatDecklist({
        main: from === 'main' ? take(parsed.main) : give(parsed.main),
        sideboard: from === 'sideboard' ? take(parsed.sideboard) : give(parsed.sideboard),
      }),
    });
    setRevision((r) => r + 1);
  };
  const usePasted = () => {
    set({ decklist: formatDecklist(parseDecklist(pasteText)) });
    setRevision((r) => r + 1);
    setPasting(false);
    setPasteText('');
  };

  return (
    <>
      <Field
        label="Label"
        value={value.label}
        onChangeText={(label) => set({ label })}
        placeholder="e.g. Post-ban update, +2 Wear // Tear"
        hint="A short name for what changed in this version."
        autoFocus={autoFocusLabel}
      />
      <Field
        label="Deck list link (optional)"
        value={value.moxfield_url}
        onChangeText={(moxfield_url) => set({ moxfield_url })}
        placeholder="https://moxfield.com/decks/…"
        hint="Moxfield, Archidekt, or any other deck builder link, if you keep the list there too."
        error={urlError}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      {pasting ? (
        <View style={styles.paste}>
          <Field
            label="Paste a deck list"
            value={pasteText}
            onChangeText={setPasteText}
            placeholder={'4 Lightning Bolt\n4 Ragavan, Nimble Pilferer\n…\n\nSideboard\n2 Wear // Tear'}
            hint="Any text export: Moxfield, Arena, MTGO or plain “4 Card Name” lines. It replaces the rows below."
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            style={styles.pasteInput}
          />
          <View style={styles.pasteButtons}>
            <Button title="Use this list" variant="secondary" onPress={usePasted} disabled={pasteText.trim() === ''} />
            <Button title="Cancel" variant="ghost" onPress={() => setPasting(false)} />
          </View>
        </View>
      ) : (
        <Button title="Paste a list instead" variant="ghost" onPress={() => setPasting(true)} />
      )}
      <View style={bp.compact ? styles.stacked : styles.sideBySide}>
        <View style={bp.compact ? styles.stackedPane : styles.rowsPane}>
          <CardListEditor
            key={`main-${revision}`}
            label="Main deck"
            value={formatCardLines(parsed.main.map(toLine), '')}
            onChange={setMain}
            sign=""
            maxCount={99}
            placeholder="Add a card"
            total={size.main}
          />
          {!size.mainOk && parsed.main.length > 0 ? (
            <Text style={[styles.warn, { color: theme.warning }]}>{size.main}</Text>
          ) : null}
          <CardListEditor
            key={`side-${revision}`}
            label="Sideboard"
            value={formatCardLines(parsed.sideboard.map(toLine), '')}
            onChange={setSide}
            sign=""
            maxCount={99}
            placeholder="Add a sideboard card"
            total={size.side}
          />
          {!size.sideOk ? <Text style={[styles.warn, { color: theme.warning }]}>{size.side}</Text> : null}
        </View>
        {parsed.main.length + parsed.sideboard.length > 0 ? (
          <View style={[styles.visual, bp.compact ? styles.stackedPane : styles.visualPane]}>
            <Text muted style={styles.visualLabel}>
              Visual · tap a card to change its count or move it
            </Text>
            <DeckListStats list={parsed} data={cards.data} loading={cards.loading} format={format} />
            <DeckListView list={parsed} data={cards.data} onChangeCount={changeCount} onMove={moveCard} />
          </View>
        ) : null}
      </View>
      {showNotes ? (
        <Field
          label="Notes"
          value={value.notes}
          onChangeText={(notes) => set({ notes })}
          placeholder="Why these changes?"
          multiline
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  paste: { gap: 8 },
  pasteInput: { minHeight: 140, fontFamily: 'SpaceMono', fontSize: 13 },
  pasteButtons: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  warn: { fontSize: 13, fontWeight: '600', marginTop: -6 },
  visual: { gap: 10 },
  stacked: { gap: 16 },
  stackedPane: {},
  sideBySide: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  rowsPane: { width: 380, gap: 16 },
  visualPane: { flex: 1, minWidth: 0 },
  visualLabel: { fontSize: 13, fontWeight: '500' },
});
