import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { GuideEntryForm } from '@/components/forms/GuideEntryForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createGuideEntry, getVersion, listSuggestions } from '@/lib/repo';

export default function NewGuideEntryScreen() {
  const { versionId } = useLocalSearchParams<{ deckId: string; versionId: string }>();
  const vid = Number(versionId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [suggestions, version] = await Promise.all([listSuggestions(db, 'opponent_deck'), getVersion(db, vid)]);
      return { suggestions, version };
    },
    [vid]
  );

  if (!data) return <Loading />;

  return (
    <Screen width="narrow">
      <GuideEntryForm
        submitLabel="Save plan"
        opponentDeckSuggestions={data.suggestions}
        decklist={data.version?.decklist ?? ''}
        onSubmit={async (input) => {
          await createGuideEntry(db, vid, input);
          router.back();
        }}
      />
    </Screen>
  );
}
