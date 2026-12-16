import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { GuideEntryForm } from '@/components/forms/GuideEntryForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createGuideEntry, getGuideEntry, getVersion, listSuggestions } from '@/lib/repo';

export default function NewGuideEntryScreen() {
  const { deckId, versionId, copyFrom, opponentDeck } = useLocalSearchParams<{
    deckId: string;
    versionId: string;
    copyFrom?: string;
    /** An opponent deck to start the plan for (from the version page's "played without a plan" list). */
    opponentDeck?: string;
  }>();
  const vid = Number(versionId);
  // Another plan's cards and notes as the starting point; the opponent deck is left for the user.
  const sourceId = copyFrom ? Number(copyFrom) : null;
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [suggestions, version, source] = await Promise.all([
        listSuggestions(db, 'opponent_deck'),
        getVersion(db, vid),
        sourceId ? getGuideEntry(db, sourceId) : Promise.resolve(null),
      ]);
      return { suggestions, version, source };
    },
    [vid, sourceId]
  );

  if (!data) return <Loading />;

  return (
    <Screen width="narrow">
      <GuideEntryForm
        initial={
          data.source
            ? { opponent_deck: '', cards_in: data.source.cards_in, cards_out: data.source.cards_out, notes: data.source.notes }
            : opponentDeck
              ? { opponent_deck: opponentDeck, cards_in: '', cards_out: '', notes: '' }
              : undefined
        }
        submitLabel="Save plan"
        opponentDeckSuggestions={data.suggestions}
        decklist={data.version?.decklist ?? ''}
        deckId={Number(deckId)}
        versionId={vid}
        onSubmit={async (input) => {
          await createGuideEntry(db, vid, input);
          router.back();
        }}
      />
    </Screen>
  );
}
