import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { DateField } from '@/components/DateField';
import { NumberStepper } from '@/components/NumberStepper';
import { OutcomeBadge } from '@/components/Stats';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Chip, ChipRow, Field } from '@/components/ui';
import { isISODate, matchOutcome, todayISODate } from '@/lib/analytics';
import { findGuideEntry } from '@/lib/repo';
import type { DeckVersion, MatchInput, PlayDraw, SideboardGuideEntry } from '@/lib/types';
import { versionTitle } from '@/lib/versions';

export type MatchSuggestions = {
  opponent_name: string[];
  event: string[];
  opponent_deck: string[];
};

export function MatchForm({
  versions,
  initial,
  suggestions,
  onSubmit,
  onDelete,
  submitLabel,
}: {
  /** Newest first. */
  versions: DeckVersion[];
  initial?: MatchInput;
  suggestions: MatchSuggestions;
  onSubmit: (input: MatchInput) => Promise<void>;
  onDelete?: () => void | Promise<void>;
  submitLabel: string;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [versionId, setVersionId] = useState<number>(initial?.version_id ?? versions[0]?.id ?? 0);
  const [playedAt, setPlayedAt] = useState(initial?.played_at ?? todayISODate());
  const [event, setEvent] = useState(initial?.event ?? '');
  const [opponentName, setOpponentName] = useState(initial?.opponent_name ?? '');
  const [opponentDeck, setOpponentDeck] = useState(initial?.opponent_deck ?? '');
  const [wins, setWins] = useState(initial?.game_wins ?? 0);
  const [losses, setLosses] = useState(initial?.game_losses ?? 0);
  const [draws, setDraws] = useState(initial?.game_draws ?? 0);
  const [playDraw, setPlayDraw] = useState<PlayDraw>(initial?.play_draw ?? '');
  const [sideboarded, setSideboarded] = useState(initial?.sideboarded ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [guide, setGuide] = useState<SideboardGuideEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [dateError, setDateError] = useState<string | undefined>();

  // Look up the sideboard plan for this version + opponent deck as the user types.
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(async () => {
      const entry = versionId ? await findGuideEntry(db, versionId, opponentDeck) : null;
      if (!cancelled) setGuide(entry);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [db, versionId, opponentDeck]);

  const outcome = matchOutcome({ game_wins: wins, game_losses: losses, game_draws: draws, played_at: playedAt });
  const guideText = guide ? [guide.cards_in, guide.cards_out].filter((s) => s.trim() !== '').join('\n') : '';

  const submit = async () => {
    if (!isISODate(playedAt)) {
      setDateError('Use the format YYYY-MM-DD.');
      return;
    }
    if (!versionId) return;
    setSaving(true);
    try {
      await onSubmit({
        version_id: versionId,
        played_at: playedAt,
        event,
        opponent_name: opponentName,
        opponent_deck: opponentDeck,
        game_wins: wins,
        game_losses: losses,
        game_draws: draws,
        play_draw: playDraw,
        sideboarded,
        notes,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card>
        <Text muted style={styles.label}>
          Deck version
        </Text>
        <ChipRow>
          {versions.map((v) => (
            <Chip
              key={v.id}
              label={versionTitle(v)}
              selected={v.id === versionId}
              onPress={() => setVersionId(v.id)}
            />
          ))}
        </ChipRow>
        <DateField
          label="Date"
          value={playedAt}
          onChange={(v) => {
            setPlayedAt(v);
            setDateError(undefined);
          }}
        />
        {dateError ? (
          <Text style={[styles.error, { color: theme.bad }]}>{dateError}</Text>
        ) : null}
        <AutocompleteInput
          label="Event"
          value={event}
          onChangeText={setEvent}
          suggestions={suggestions.event}
          placeholder="FNM, RCQ, Modern Challenge…"
          autoCapitalize="words"
        />
        <AutocompleteInput
          label="Opponent"
          value={opponentName}
          onChangeText={setOpponentName}
          suggestions={suggestions.opponent_name}
          placeholder="Player name"
          autoCapitalize="words"
        />
        <AutocompleteInput
          label="Opponent deck"
          value={opponentDeck}
          onChangeText={setOpponentDeck}
          suggestions={suggestions.opponent_deck}
          placeholder="e.g. Amulet Titan"
          autoCapitalize="words"
        />
      </Card>

      <Card>
        <View style={styles.resultHeader}>
          <Text style={styles.cardTitle}>Games</Text>
          <OutcomeBadge outcome={outcome} />
        </View>
        <View style={styles.steppers}>
          <NumberStepper label="Wins" value={wins} onChange={setWins} accent={theme.good} />
          <NumberStepper label="Losses" value={losses} onChange={setLosses} accent={theme.bad} />
          <NumberStepper label="Draws" value={draws} onChange={setDraws} />
        </View>
        <Text muted style={styles.label}>
          Game 1
        </Text>
        <ChipRow>
          <Chip label="On the play" selected={playDraw === 'play'} onPress={() => setPlayDraw(playDraw === 'play' ? '' : 'play')} />
          <Chip label="On the draw" selected={playDraw === 'draw'} onPress={() => setPlayDraw(playDraw === 'draw' ? '' : 'draw')} />
        </ChipRow>
      </Card>

      <Card>
        {guide ? (
          <View style={[styles.guideBox, { backgroundColor: theme.tintSoft }]}>
            <Text style={styles.guideTitle}>Sideboard guide for {guide.opponent_deck}</Text>
            {guideText ? <Text style={styles.guideBody}>{guideText}</Text> : null}
            {guide.notes ? (
              <Text muted style={styles.guideNotes}>
                {guide.notes}
              </Text>
            ) : null}
            {guideText && sideboarded.trim() === '' ? (
              <Button title="Use this plan" variant="secondary" onPress={() => setSideboarded(guideText)} />
            ) : null}
          </View>
        ) : null}
        <Field
          label="Sideboarded"
          value={sideboarded}
          onChangeText={setSideboarded}
          placeholder={'+2 Wear // Tear\n-2 Lightning Bolt'}
          hint="What came in and out. Note if you deviated from the guide."
          multiline
          autoCapitalize="none"
        />
        <Field
          label="Notes"
          value={notes}
          onChangeText={setNotes}
          placeholder="How did the games go? What went wrong, what to try next time…"
          multiline
          style={styles.notes}
        />
      </Card>

      <Button title={submitLabel} onPress={submit} disabled={saving || !versionId} />
      {onDelete ? <Button title="Delete match" variant="danger" onPress={onDelete} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '500' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  steppers: { gap: 10 },
  guideBox: { borderRadius: 10, padding: 12, gap: 6 },
  guideTitle: { fontSize: 14, fontWeight: '600' },
  guideBody: { fontSize: 14, fontFamily: 'SpaceMono' },
  guideNotes: { fontSize: 13 },
  notes: { minHeight: 120 },
  error: { fontSize: 12 },
});
