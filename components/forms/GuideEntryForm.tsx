import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { CardListEditor } from '@/components/CardListEditor';
import { MatchupNotes } from '@/components/MatchupNotes';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field } from '@/components/ui';
import { countCards, describeSwap, joinSideboarded, parseDecklist, splitSideboarded } from '@/lib/cardLines';
import { listNotedMatches, listSideboardedMatches } from '@/lib/repo';
import { matchupNotes, summarizePastPlans, type MatchupNote, type PastPlan } from '@/lib/sideboarding';
import type { GuideEntryInput } from '@/lib/types';

export function GuideEntryForm({
  initial,
  opponentDeckSuggestions,
  decklist = '',
  deckId = 0,
  versionId = 0,
  onSubmit,
  onDelete,
  onDuplicate,
  submitLabel,
}: {
  initial?: GuideEntryInput;
  opponentDeckSuggestions: string[];
  /** This version's decklist, so its own cards are suggested first. */
  decklist?: string;
  /** The deck and version the plan belongs to, so how its matches were sideboarded is shown. */
  deckId?: number;
  versionId?: number;
  onSubmit: (input: GuideEntryInput) => Promise<void>;
  onDelete?: () => void | Promise<void>;
  /** Starts a new plan with this one's cards and notes (shown when editing). */
  onDuplicate?: () => void;
  submitLabel: string;
}) {
  const theme = useTheme();
  const db = useSQLiteContext();
  const [opponentDeck, setOpponentDeck] = useState(initial?.opponent_deck ?? '');
  const [cardsIn, setCardsIn] = useState(initial?.cards_in ?? '');
  const [cardsOut, setCardsOut] = useState(initial?.cards_out ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [pastMatches, setPastMatches] = useState<Awaited<ReturnType<typeof listSideboardedMatches>>>([]);
  const [noteList, setNoteList] = useState<MatchupNote[]>([]);
  // Bumped when a past plan is copied in, so the editors pick up the new text.
  const [listRevision, setListRevision] = useState(0);
  const deck = useMemo(() => parseDecklist(decklist), [decklist]);
  const swap = describeSwap(cardsIn, cardsOut);
  const planEmpty = cardsIn.trim() === '' && cardsOut.trim() === '';

  // How this deck was actually sideboarded against the opponent deck being
  // typed, and what was noted in those matches, so a plan can start from
  // what was done and learnt at the table.
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(async () => {
      const [rows, noted] = deckId
        ? await Promise.all([listSideboardedMatches(db, deckId, opponentDeck), listNotedMatches(db, deckId, opponentDeck)])
        : [[], []];
      if (cancelled) return;
      setPastMatches(rows);
      setNoteList(matchupNotes(noted));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [db, deckId, opponentDeck]);
  const pastPlans: PastPlan[] = useMemo(
    () => summarizePastPlans(pastMatches, versionId, joinSideboarded(cardsIn, cardsOut)),
    [pastMatches, versionId, cardsIn, cardsOut]
  );
  const copyPastPlan = (text: string) => {
    const split = splitSideboarded(text);
    setCardsIn(split.cards_in);
    setCardsOut(split.cards_out);
    setListRevision((r) => r + 1);
  };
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
      {pastPlans.length > 0 ? (
        <View style={styles.pastPlans}>
          <Text style={styles.pastTitle}>Previously sideboarded vs {opponentDeck.trim()}</Text>
          {pastPlans.slice(0, 4).map((past) => (
            <View key={past.sideboarded} style={[styles.pastPlan, { borderColor: theme.border }]}>
              <Text style={styles.pastBody}>{past.sideboarded}</Text>
              <Text muted style={styles.pastMeta}>
                {[
                  `${past.count} ${past.count === 1 ? 'match' : 'matches'} (${past.record})`,
                  `last ${past.lastPlayed}`,
                  past.sameVersion ? 'this version' : past.versions.join(', '),
                  past.matchesGuide ? 'same as this plan' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {past.matchesGuide ? null : (
                <Button title={planEmpty ? 'Use' : 'Replace the lists with this'} variant="secondary" onPress={() => copyPastPlan(past.sideboarded)} />
              )}
            </View>
          ))}
        </View>
      ) : null}
      <CardListEditor
        key={`in-${listRevision}`}
        label="Bring in"
        value={cardsIn}
        onChange={setCardsIn}
        sign="+"
        localNames={[...deck.sideboard, ...deck.main]}
        placeholder="Add from sideboard"
        total={cardsLabel(cardsIn)}
      />
      <CardListEditor
        key={`out-${listRevision}`}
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
      <MatchupNotes opponentDeck={opponentDeck} notes={noteList} />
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
  pastPlans: { gap: 8 },
  pastTitle: { fontSize: 14, fontWeight: '600' },
  pastPlan: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 6 },
  pastBody: { fontSize: 14, fontFamily: 'SpaceMono' },
  pastMeta: { fontSize: 12 },
});
