import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { GuideEntryForm } from '@/components/forms/GuideEntryForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { confirmAsync } from '@/lib/confirm';
import { deleteGuideEntry, getGuideEntry, getVersion, listSuggestions, updateGuideEntry } from '@/lib/repo';

export default function EditGuideEntryScreen() {
  const { deckId, entryId, versionId } = useLocalSearchParams<{ deckId: string; versionId: string; entryId: string }>();
  const eid = Number(entryId);
  const vid = Number(versionId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [entry, suggestions, version] = await Promise.all([getGuideEntry(db, eid), listSuggestions(db, 'opponent_deck'), getVersion(db, vid)]);
      return { entry, suggestions, version };
    },
    [eid, vid]
  );

  if (!data?.entry) return <Loading />;

  return (
    <Screen width="narrow">
      <GuideEntryForm
        initial={data.entry}
        submitLabel="Save plan"
        opponentDeckSuggestions={data.suggestions}
        decklist={data.version?.decklist ?? ''}
        deckId={Number(deckId)}
        versionId={vid}
        onSubmit={async (input) => {
          await updateGuideEntry(db, eid, input);
          router.back();
        }}
        onDuplicate={() =>
          router.replace({
            pathname: '/deck/[deckId]/version/[versionId]/guide/new',
            params: { deckId, versionId: vid, copyFrom: eid },
          })
        }
        onDelete={async () => {
          if (!(await confirmAsync(`Delete plan for ${data.entry?.opponent_deck}?`, 'This cannot be undone.', 'Delete'))) return;
          await deleteGuideEntry(db, eid);
          router.back();
        }}
      />
    </Screen>
  );
}
