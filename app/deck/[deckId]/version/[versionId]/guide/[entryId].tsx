import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { GuideEntryForm } from '@/components/forms/GuideEntryForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { confirmAsync } from '@/lib/confirm';
import { deleteGuideEntry, getGuideEntry, listSuggestions, updateGuideEntry } from '@/lib/repo';

export default function EditGuideEntryScreen() {
  const { entryId } = useLocalSearchParams<{ deckId: string; versionId: string; entryId: string }>();
  const eid = Number(entryId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [entry, suggestions] = await Promise.all([getGuideEntry(db, eid), listSuggestions(db, 'opponent_deck')]);
      return { entry, suggestions };
    },
    [eid]
  );

  if (!data?.entry) return <Loading />;

  return (
    <Screen width="narrow">
      <GuideEntryForm
        initial={data.entry}
        submitLabel="Save plan"
        opponentDeckSuggestions={data.suggestions}
        onSubmit={async (input) => {
          await updateGuideEntry(db, eid, input);
          router.back();
        }}
        onDelete={async () => {
          if (!(await confirmAsync(`Delete plan for ${data.entry?.opponent_deck}?`, 'This cannot be undone.', 'Delete'))) return;
          await deleteGuideEntry(db, eid);
          router.back();
        }}
      />
    </Screen>
  );
}
