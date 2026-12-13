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
    <Screen>
      <Text muted>Add a deck, then create its first version with a Moxfield link.</Text>
      <DeckForm
        submitLabel="Create deck"
        suggestions={suggestions}
        onSubmit={async (input) => {
          const id = await createDeck(db, input);
          router.dismiss();
          router.push({ pathname: '/deck/[deckId]', params: { deckId: id } });
        }}
      />
    </Screen>
  );
}
