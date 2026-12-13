import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert } from 'react-native';

import { MatchForm } from '@/components/forms/MatchForm';
import { EmptyState, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { deleteMatch, getMatch, listSuggestions, listVersions, updateMatch } from '@/lib/repo';

export default function EditMatchScreen() {
  const { deckId, matchId } = useLocalSearchParams<{ deckId: string; matchId: string }>();
  const id = Number(deckId);
  const mid = Number(matchId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [match, versions, opponent_name, event, opponent_deck] = await Promise.all([
        getMatch(db, mid),
        listVersions(db, id),
        listSuggestions(db, 'opponent_name'),
        listSuggestions(db, 'event'),
        listSuggestions(db, 'opponent_deck'),
      ]);
      return { match, versions, suggestions: { opponent_name, event, opponent_deck } };
    },
    [id, mid]
  );

  if (!data) return <Loading />;
  if (!data.match) return <EmptyState title="Match not found" />;
  const { match } = data;

  return (
    <Screen>
      <Stack.Screen options={{ title: `${match.deck_name} vs ${match.opponent_deck || 'Unknown deck'}` }} />
      <MatchForm
        key={match.id}
        versions={data.versions}
        initial={match}
        suggestions={data.suggestions}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await updateMatch(db, mid, input);
          router.back();
        }}
        onDelete={() =>
          Alert.alert('Delete this match?', 'This cannot be undone.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Delete',
              style: 'destructive',
              onPress: async () => {
                await deleteMatch(db, mid);
                router.back();
              },
            },
          ])
        }
      />
    </Screen>
  );
}
