import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { CardListEditor } from '@/components/CardListEditor';
import { DateField } from '@/components/DateField';
import { MatchupNotes } from '@/components/MatchupNotes';
import { NumberStepper } from '@/components/NumberStepper';
import { OutcomeBadge } from '@/components/Stats';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Chip, ChipRow, Field, Grid } from '@/components/ui';
import { isISODate, matchOutcome, todayISODate } from '@/lib/analytics';
import { describeCardCount, describeSwap, joinSideboarded, parseDecklist, splitSideboarded } from '@/lib/cardLines';
import { describeDays, eventIdOf, groupEvents, newEventId, resolveEvent, shiftDay, type EventSummary } from '@/lib/events';
import { findGuideEntry, listGuideEntriesForDeck, listMatchesAround, listNotedMatches, listOpponentDeckHistory, listSideboardedMatches } from '@/lib/repo';
import { matchupNotes, similarGuides, summarizePastPlans, type MatchupNote, type PastPlan } from '@/lib/sideboarding';
import type { DeckVersion, MatchInput, MatchWithContext, OpponentDeckHistory, PlayDraw, SideboardGuideEntry, SideboardGuideEntryWithContext } from '@/lib/types';
import { versionName, versionTitle } from '@/lib/versions';

/** Where an opponent's Magic Online results can be looked up by their MTGO name. */
export function mtgoPlayerUrl(name: string): string {
  return `https://www.mtggoldfish.com/player/${encodeURIComponent(name.trim())}`;
}

/** How many days either side of the match's date the form offers events to continue (a two-day tournament needs yesterday's). */
const EVENT_WINDOW_DAYS = 7;

export type MatchSuggestions = {
  opponent_name: string[];
  event: string[];
  opponent_deck: string[];
};

export function MatchForm({
  versions,
  initial,
  defaultEvent = '',
  today,
  excludeMatchId = 0,
  suggestions,
  onSubmit,
  onDelete,
  submitLabel,
}: {
  /** Newest first. */
  versions: DeckVersion[];
  initial?: MatchInput;
  /** For a new match: the event to start with (the one used earlier today). */
  defaultEvent?: string;
  /** Today's date, for "today" / "yesterday" on the event chips. */
  today: string;
  /** When editing: the match itself, so it is not offered as a previous plan. */
  excludeMatchId?: number;
  suggestions: MatchSuggestions;
  onSubmit: (input: MatchInput) => Promise<void>;
  onDelete?: () => void | Promise<void>;
  submitLabel: string;
}) {
  const db = useSQLiteContext();
  const theme = useTheme();
  const [versionId, setVersionId] = useState<number>(initial?.version_id ?? versions[0]?.id ?? 0);
  const [playedAt, setPlayedAt] = useState(initial?.played_at ?? todayISODate());
  const [event, setEvent] = useState(initial?.event ?? defaultEvent);
  // Which event the match belongs to: an id the user picked, 'new' to start one, or null to
  // follow the name and date (same name on the same day continues that event).
  const initialEventId = initial && initial.event.trim() !== '' ? eventIdOf({ event: initial.event, event_uid: initial.event_uid, played_at: initial.played_at }) : null;
  const [eventChoice, setEventChoice] = useState<string | null>(initialEventId);
  // Events played within a week of the match's date (plus casual ones), offered to continue.
  const [recentEvents, setRecentEvents] = useState<EventSummary<MatchWithContext>[]>([]);
  useEffect(() => {
    if (!isISODate(playedAt)) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const rows = await listMatchesAround(db, shiftDay(playedAt, -EVENT_WINDOW_DAYS), shiftDay(playedAt, EVENT_WINDOW_DAYS));
      if (!cancelled) setRecentEvents(groupEvents(rows));
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [db, playedAt]);
  const continuing = useMemo(() => {
    if (event.trim() === '' || eventChoice === 'new') return null;
    if (eventChoice !== null) return recentEvents.find((e) => e.id === eventChoice) ?? { id: eventChoice, name: event, record: null };
    return resolveEvent(recentEvents, event, playedAt);
  }, [event, eventChoice, recentEvents, playedAt]);
  const [opponentName, setOpponentName] = useState(initial?.opponent_name ?? '');
  const [opponentDeck, setOpponentDeck] = useState(initial?.opponent_deck ?? '');
  const [wins, setWins] = useState(initial?.game_wins ?? 0);
  const [losses, setLosses] = useState(initial?.game_losses ?? 0);
  const [draws, setDraws] = useState(initial?.game_draws ?? 0);
  const [playDraw, setPlayDraw] = useState<PlayDraw>(initial?.play_draw ?? '');
  const [plan, setPlan] = useState(() => splitSideboarded(initial?.sideboarded ?? ''));
  // Bumped when a plan is copied in, so the card editors reset to the new lines.
  const [planRevision, setPlanRevision] = useState(0);
  const copyPlan = (text: string) => {
    setPlan(splitSideboarded(text));
    setPlanRevision((n) => n + 1);
  };
  const planEmpty = plan.cards_in.trim() === '' && plan.cards_out.trim() === '';
  const swap = describeSwap(plan.cards_in, plan.cards_out);
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [gameNotes, setGameNotes] = useState<[string, string, string]>([
    initial?.game1_notes ?? '',
    initial?.game2_notes ?? '',
    initial?.game3_notes ?? '',
  ]);
  const [opponentHistory, setOpponentHistory] = useState<OpponentDeckHistory[]>([]);
  const [guide, setGuide] = useState<SideboardGuideEntry | null>(null);
  // Every plan the deck has, so a matchup without one can borrow a similar deck's.
  const [deckGuides, setDeckGuides] = useState<SideboardGuideEntryWithContext[]>([]);
  const [guideQuery, setGuideQuery] = useState('');
  const [borrowed, setBorrowed] = useState<SideboardGuideEntryWithContext | null>(null);
  const [pastPlans, setPastPlans] = useState<PastPlan[]>([]);
  const [matchupNoteList, setNotedMatches] = useState<MatchupNote[]>([]);
  const [saving, setSaving] = useState(false);
  const [dateError, setDateError] = useState<string | undefined>();

  const deckId = versions[0]?.deck_id ?? 0;

  // What this opponent has played before, so their deck is one tap away.
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(async () => {
      const rows = await listOpponentDeckHistory(db, opponentName);
      if (!cancelled) setOpponentHistory(rows);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [db, opponentName]);
  const guideText = guide ? [guide.cards_in, guide.cards_out].filter((s) => s.trim() !== '').join('\n') : '';

  // As the opponent deck is typed, look up the sideboard plan for this version
  // and how this deck was sideboarded against it before, so the form can be
  // consulted mid-match.
  useEffect(() => {
    let cancelled = false;
    const handle = setTimeout(async () => {
      const [entry, earlier, noted, allGuides] = await Promise.all([
        versionId ? findGuideEntry(db, versionId, opponentDeck) : Promise.resolve(null),
        deckId ? listSideboardedMatches(db, deckId, opponentDeck, excludeMatchId) : Promise.resolve([]),
        deckId ? listNotedMatches(db, deckId, opponentDeck, excludeMatchId) : Promise.resolve([]),
        deckId && opponentDeck.trim() !== '' ? listGuideEntriesForDeck(db, deckId) : Promise.resolve([]),
      ]);
      if (cancelled) return;
      setDeckGuides(allGuides);
      setGuide(entry);
      setBorrowed(null);
      setGuideQuery('');
      setNotedMatches(matchupNotes(noted));
      const text = entry ? [entry.cards_in, entry.cards_out].filter((s) => s.trim() !== '').join('\n') : '';
      setPastPlans(summarizePastPlans(earlier, versionId, text));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [db, deckId, versionId, opponentDeck, excludeMatchId]);

  const outcome = matchOutcome({ game_wins: wins, game_losses: losses, game_draws: draws, played_at: playedAt });
  const shown = guide ?? borrowed;
  const shownText = shown ? [shown.cards_in, shown.cards_out].filter((s) => s.trim() !== '').join('\n') : '';
  const similar = useMemo(() => (guide ? [] : similarGuides(deckGuides, versionId, guideQuery, opponentDeck)), [guide, deckGuides, versionId, guideQuery, opponentDeck]);
  const currentVersion = versions.find((v) => v.id === versionId);
  const decklist = useMemo(() => parseDecklist(currentVersion?.decklist ?? ''), [currentVersion?.decklist]);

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
        event_uid: event.trim() === '' ? '' : (continuing?.id ?? newEventId()),
        opponent_name: opponentName,
        opponent_deck: opponentDeck,
        game_wins: wins,
        game_losses: losses,
        game_draws: draws,
        play_draw: playDraw,
        sideboarded: joinSideboarded(plan.cards_in, plan.cards_out),
        notes,
        game1_notes: gameNotes[0],
        game2_notes: gameNotes[1],
        game3_notes: gameNotes[2],
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Two columns on wide screens: who and what on the left, sideboarding and notes on the right. */}
      <Grid min={440} gap={20}>
        <View style={styles.column}>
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
              onChangeText={(v) => {
                setEvent(v);
                setEventChoice(null);
              }}
              suggestions={suggestions.event}
              placeholder="FNM, RCQ, Modern Challenge…"
              autoCapitalize="words"
            />
            {recentEvents.length > 0 || event.trim() !== '' ? (
              <View style={styles.eventPicker}>
                <ChipRow>
                  {event.trim() !== '' ? <Chip label="New event" selected={continuing === null} onPress={() => setEventChoice('new')} /> : null}
                  {recentEvents.map((e) => (
                    <Chip
                      key={e.id}
                      label={`${e.label} · ${describeDays(e.first, e.last, today)}`}
                      selected={continuing?.id === e.id}
                      onPress={() => {
                        setEvent(e.name);
                        setEventChoice(e.id);
                      }}
                    />
                  ))}
                </ChipRow>
                {event.trim() !== '' ? (
                  <Text muted style={styles.eventHint} accessibilityLiveRegion="polite">
                    {continuing
                      ? continuing.id === initialEventId || !continuing.record
                        ? `Stays in ${continuing.name}`
                        : `Continues ${continuing.name} (${continuing.record.matches} ${continuing.record.matches === 1 ? 'match' : 'matches'} so far)`
                      : 'Starts a new event. Tap one above to add this match to it instead.'}
                  </Text>
                ) : null}
              </View>
            ) : null}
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
            {opponentHistory.length > 0 ? (
              <View style={styles.history}>
                <Text muted style={styles.historyTitle}>
                  {suggestions.opponent_name.find((n) => n.toLowerCase() === opponentName.trim().toLowerCase()) ?? opponentName.trim()} has played
                </Text>
                <ChipRow>
                  {opponentHistory.map((h) => (
                    <Chip
                      key={h.opponent_deck}
                      label={`${h.opponent_deck} · ${h.matches}× · ${h.wins}-${h.losses}`}
                      selected={h.opponent_deck.toLowerCase() === opponentDeck.trim().toLowerCase()}
                      onPress={() => setOpponentDeck(h.opponent_deck)}
                    />
                  ))}
                </ChipRow>
                <Text muted style={styles.historyHint}>
                  Your record against them with each deck. Last seen on {opponentHistory[0].opponent_deck}, {opponentHistory[0].last_played}.
                </Text>
              </View>
            ) : null}
            {opponentName.trim() !== '' ? (
              <Button
                title={`Look up ${opponentName.trim()} on MTGGoldfish`}
                variant="ghost"
                icon="openLink"
                onPress={() => void Linking.openURL(mtgoPlayerUrl(opponentName))}
              />
            ) : null}
            <MatchupNotes opponentDeck={opponentDeck} notes={matchupNoteList} />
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

        </View>
        <View style={styles.column}>
          <Card>
            {shown ? (
              <View style={[styles.guideBox, { backgroundColor: theme.tintSoft }]}>
                <Text style={styles.guideTitle}>
                  Sideboard guide for {shown.opponent_deck}
                  {borrowed ? ` (${versionName(borrowed)})` : ''}
                </Text>
                {borrowed ? (
                  <Text muted style={styles.guideNotes}>
                    Borrowed from a similar matchup; check it fits {opponentDeck.trim()}.
                  </Text>
                ) : null}
                {shownText ? <Text style={styles.guideBody}>{shownText}</Text> : null}
                {shown.notes ? (
                  <Text muted style={styles.guideNotes}>
                    {shown.notes}
                  </Text>
                ) : null}
                {shownText && planEmpty ? (
                  <Button title="Use this plan" variant="secondary" onPress={() => copyPlan(shownText)} />
                ) : null}
                {borrowed ? <Button title="Pick another" variant="ghost" onPress={() => setBorrowed(null)} /> : null}
              </View>
            ) : null}
            {!guide && opponentDeck.trim() !== '' && currentVersion ? (
              <View style={styles.borrow}>
                <Text muted style={styles.guideNotes}>
                  No sideboard guide entry for {opponentDeck.trim()} in {versionTitle(currentVersion, ' ')}.
                  {!borrowed && (similar.length > 0 || guideQuery !== '') ? ' Borrow a similar matchup’s plan:' : ''}
                </Text>
                {deckGuides.length > 0 && !borrowed ? (
                  <>
                    <Field value={guideQuery} onChangeText={setGuideQuery} placeholder="Search your other plans" autoCapitalize="words" />
                    <ChipRow>
                      {similar.slice(0, 8).map((g) => (
                        <Chip key={g.id} label={`${g.opponent_deck} · ${versionName(g)}`} selected={false} onPress={() => setBorrowed(g)} />
                      ))}
                    </ChipRow>
                  </>
                ) : null}
              </View>
            ) : null}
            {pastPlans.length > 0 ? (
              <View style={styles.pastPlans}>
                <Text style={styles.guideTitle}>Previously sideboarded vs {opponentDeck.trim()}</Text>
                {pastPlans.slice(0, 4).map((past) => (
                  <View key={past.sideboarded} style={[styles.pastPlan, { borderColor: theme.border }]}>
                    <Text style={styles.guideBody}>{past.sideboarded}</Text>
                    <Text muted style={styles.pastPlanMeta}>
                      {[
                        `${past.count} ${past.count === 1 ? 'match' : 'matches'} (${past.record})`,
                        `last ${past.lastPlayed}`,
                        past.sameVersion ? 'this version' : past.versions.join(', '),
                        past.matchesGuide ? 'same as guide' : guideText ? 'differs from guide' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {planEmpty ? (
                      <Button title="Use" variant="secondary" onPress={() => copyPlan(past.sideboarded)} />
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}
            <CardListEditor
              key={`in-${planRevision}`}
              label="Brought in"
              value={plan.cards_in}
              onChange={(cards_in) => setPlan((p) => ({ ...p, cards_in }))}
              sign="+"
              localNames={[...decklist.sideboard, ...decklist.main]}
              placeholder="Add from sideboard"
              total={describeCardCount(plan.cards_in)}
            />
            <CardListEditor
              key={`out-${planRevision}`}
              label="Took out"
              value={plan.cards_out}
              onChange={(cards_out) => setPlan((p) => ({ ...p, cards_out }))}
              sign="-"
              localNames={[...decklist.main, ...decklist.sideboard]}
              placeholder="Add from main deck"
              total={describeCardCount(plan.cards_out)}
              hint="What came in and out. Note in the match notes if you deviated from the guide."
            />
            {!planEmpty ? (
              <Text style={[styles.swap, { color: swap.balanced ? theme.textSecondary : theme.warning }]} accessibilityLiveRegion="polite">
                {swap.text}
              </Text>
            ) : null}
          </Card>

          <Card>
            {gameNotes.map((value, i) => (
              <Field
                key={i}
                label={`Game ${i + 1} notes`}
                value={value}
                onChangeText={(v) => setGameNotes((prev) => prev.map((x, j) => (j === i ? v : x)) as [string, string, string])}
                placeholder={i === 0 ? 'Mulligans, key turns, what decided it…' : i === 1 ? 'After boarding: what changed?' : 'Only if it went to three.'}
                multiline
                style={styles.gameNotes}
              />
            ))}
            <Field
              label="Match notes"
              value={notes}
              onChangeText={setNotes}
              placeholder="Overall takeaways, what to try next time…"
              multiline
            />
          </Card>

        </View>
      </Grid>
      <Button title={submitLabel} onPress={submit} disabled={saving || !versionId} />
      {onDelete ? <Button title="Delete match" variant="danger" onPress={onDelete} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  column: { gap: 16 },
  swap: { fontSize: 13, fontWeight: '600', marginTop: -6 },
  eventPicker: { gap: 6, marginTop: -6 },
  eventHint: { fontSize: 12 },
  label: { fontSize: 13, fontWeight: '500' },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  resultHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  steppers: { gap: 10 },
  guideBox: { borderRadius: 10, padding: 12, gap: 6 },
  guideTitle: { fontSize: 14, fontWeight: '600' },
  guideBody: { fontSize: 14, fontFamily: 'SpaceMono' },
  guideNotes: { fontSize: 13 },
  pastPlans: { gap: 8 },
  pastPlan: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 6 },
  pastPlanMeta: { fontSize: 12 },
  gameNotes: { minHeight: 64 },
  history: { gap: 6 },
  borrow: { gap: 8 },
  historyTitle: { fontSize: 13, fontWeight: '500' },
  historyHint: { fontSize: 12 },
  error: { fontSize: 12 },
});
