import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { Button, Card, Field } from '@/components/ui';
import type { GuideEntryInput } from '@/lib/types';

export function GuideEntryForm({
  initial,
  opponentDeckSuggestions,
  onSubmit,
  onDelete,
  submitLabel,
}: {
  initial?: GuideEntryInput;
  opponentDeckSuggestions: string[];
  onSubmit: (input: GuideEntryInput) => Promise<void>;
  onDelete?: () => void | Promise<void>;
  submitLabel: string;
}) {
  const [opponentDeck, setOpponentDeck] = useState(initial?.opponent_deck ?? '');
  const [cardsIn, setCardsIn] = useState(initial?.cards_in ?? '');
  const [cardsOut, setCardsOut] = useState(initial?.cards_out ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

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
        autoFocus={!initial}
      />
      <Field
        label="Bring in"
        value={cardsIn}
        onChangeText={setCardsIn}
        placeholder={'+2 Wear // Tear\n+1 Blood Moon'}
        multiline
        autoCapitalize="none"
        style={styles.cards}
      />
      <Field
        label="Take out"
        value={cardsOut}
        onChangeText={setCardsOut}
        placeholder={'-2 Lightning Bolt\n-1 Galvanic Discharge'}
        multiline
        autoCapitalize="none"
        style={styles.cards}
      />
      <Field
        label="Plan notes"
        value={notes}
        onChangeText={setNotes}
        placeholder="Play / draw differences, what matters in the matchup…"
        multiline
      />
      <Button title={submitLabel} onPress={submit} disabled={saving} />
      {onDelete ? <Button title="Delete matchup plan" variant="danger" onPress={onDelete} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  cards: { minHeight: 72 },
});
