import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { GuideEntryForm } from '@/components/forms/GuideEntryForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createGuideEntry, listSuggestions } from '@/lib/repo';

export default function NewGuideEntryScreen() {
  const { versionId } = useLocalSearchParams<{ deckId: string; versionId: string }>();
  const vid = Number(versionId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data: suggestions } = useFocusedQuery((db) => listSuggestions(db, 'opponent_deck'));

  if (!suggestions) return <Loading />;

  return (
    <Screen width="narrow">
      <GuideEntryForm
        submitLabel="Save plan"
        opponentDeckSuggestions={suggestions}
        onSubmit={async (input) => {
          await createGuideEntry(db, vid, input);
          router.back();
        }}
      />
    </Screen>
  );
}
