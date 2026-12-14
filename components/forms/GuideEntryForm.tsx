import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { CardListEditor } from '@/components/CardListEditor';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field } from '@/components/ui';
import { countCards, describeSwap, parseDecklist } from '@/lib/cardLines';
import type { GuideEntryInput } from '@/lib/types';

export function GuideEntryForm({
  initial,
  opponentDeckSuggestions,
  decklist = '',
  onSubmit,
  onDelete,
  onDuplicate,
  submitLabel,
}: {
  initial?: GuideEntryInput;
  opponentDeckSuggestions: string[];
  /** This version's decklist, so its own cards are suggested first. */
  decklist?: string;
  onSubmit: (input: GuideEntryInput) => Promise<void>;
  onDelete?: () => void | Promise<void>;
  /** Starts a new plan with this one's cards and notes (shown when editing). */
  onDuplicate?: () => void;
  submitLabel: string;
}) {
  const theme = useTheme();
  const [opponentDeck, setOpponentDeck] = useState(initial?.opponent_deck ?? '');
  const [cardsIn, setCardsIn] = useState(initial?.cards_in ?? '');
  const [cardsOut, setCardsOut] = useState(initial?.cards_out ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const deck = useMemo(() => parseDecklist(decklist), [decklist]);
  const swap = describeSwap(cardsIn, cardsOut);
  const cardsLabel = (text: string) => {
    const n = countCards(text);
    return n === 0 ? undefined : `${n} ${n === 1 ? 'card' : 'cards'}`;
  };

  const submit = async () => {
    if (opponentDeck.trim() === '') {
      setError('Which opponent deck is this plan for?');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ opponent_deck: opponentDeck, cards_in: cardsIn, cards_out: cardsOut, notes });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <AutocompleteInput
        label="Opponent deck"
        value={opponentDeck}
        onChangeText={(v) => {
          setOpponentDeck(v);
          setError(undefined);
        }}
        suggestions={opponentDeckSuggestions}
        placeholder="e.g. Amulet Titan"
        error={error}
        autoCapitalize="words"
        autoFocus={(initial?.opponent_deck ?? '') === ''}
      />
      <CardListEditor
        label="Bring in"
        value={cardsIn}
        onChange={setCardsIn}
        sign="+"
        localNames={[...deck.sideboard, ...deck.main]}
        placeholder="Add from sideboard"
        total={cardsLabel(cardsIn)}
      />
      <CardListEditor
        label="Take out"
        value={cardsOut}
        onChange={setCardsOut}
        sign="-"
        localNames={[...deck.main, ...deck.sideboard]}
        placeholder="Add from main deck"
        hint={decklist.trim() === '' ? 'Add the decklist to this version and its cards are suggested here first.' : undefined}
        total={cardsLabel(cardsOut)}
      />
      {cardsIn.trim() !== '' || cardsOut.trim() !== '' ? (
        <Text style={[styles.swap, { color: swap.balanced ? theme.textSecondary : theme.warning }]} accessibilityLiveRegion="polite">
          {swap.text}
        </Text>
      ) : null}
      <Field
        label="Plan notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="Play / draw differences, what matters in the matchup…"
        multiline
      />
      <Button title={submitLabel} onPress={submit} disabled={saving} />
      {onDuplicate ? <Button title="Duplicate for another matchup" variant="secondary" icon="copy" onPress={onDuplicate} /> : null}
      {onDelete ? <Button title="Delete matchup plan" variant="danger" onPress={onDelete} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  swap: { fontSize: 13, fontWeight: '600', marginTop: -4 },
});
