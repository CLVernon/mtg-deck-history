import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { MatchForm } from '@/components/forms/MatchForm';
import { EmptyState, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { todayISODate } from '@/lib/analytics';
import { suggestedEvent } from '@/lib/events';
import { createMatch, listMatchesAround, listSuggestions, listVersions } from '@/lib/repo';

export default function NewMatchScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const today = todayISODate();
      const [versions, opponent_name, event, opponent_deck, recent] = await Promise.all([
        listVersions(db, id),
        listSuggestions(db, 'opponent_name'),
        listSuggestions(db, 'event'),
        listSuggestions(db, 'opponent_deck'),
        listMatchesAround(db, today, today),
      ]);
      return { versions, suggestions: { opponent_name, event, opponent_deck }, defaultEvent: suggestedEvent(recent, today), today };
    },
    [id]
  );

  if (!data) return <Loading />;
  if (data.versions.length === 0) {
    return (
      <Screen>
        <EmptyState title="Add a version first" body="Matches are logged against a deck version." />
      </Screen>
    );
  }

  return (
    <Screen>
      <MatchForm
        versions={data.versions}
        suggestions={data.suggestions}
        defaultEvent={data.defaultEvent}
        today={data.today}
        submitLabel="Save match"
        onSubmit={async (input) => {
          await createMatch(db, id, input);
          router.back();
        }}
      />
    </Screen>
  );
}
