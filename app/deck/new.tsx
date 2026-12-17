import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { DeckForm } from '@/components/forms/DeckForm';
import { Text } from '@/components/Themed';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createDeck, listDeckSuggestions } from '@/lib/repo';

export default function NewDeckScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { data: suggestions } = useFocusedQuery(async (db) => {
    const [format, archetype] = await Promise.all([listDeckSuggestions(db, 'format'), listDeckSuggestions(db, 'archetype')]);
    return { format, archetype };
  }, []);

  if (!suggestions) return <Loading />;

  return (
    <Screen width="default">
      <Text muted>Add a deck and its starting list. Log matches against it and add versions as the list changes.</Text>
      <DeckForm
        submitLabel="Create deck"
        suggestions={suggestions}
        withFirstVersion
        showNotes={false}
        onSubmit={async (input, firstVersion) => {
          const id = await createDeck(db, input, firstVersion ?? undefined);
          router.dismiss();
          router.push({ pathname: '/deck/[deckId]', params: { deckId: id } });
        }}
      />
    </Screen>
  );
}
