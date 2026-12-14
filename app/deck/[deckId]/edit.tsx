import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DeckForm } from '@/components/forms/DeckForm';
import { Button, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { confirmAsync } from '@/lib/confirm';
import { deleteDeck, getDeck, listDeckSuggestions, updateDeck } from '@/lib/repo';

export default function EditDeckScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(
    async (db) => {
      const [deck, format, archetype] = await Promise.all([
        getDeck(db, id),
        listDeckSuggestions(db, 'format'),
        listDeckSuggestions(db, 'archetype'),
      ]);
      return { deck, suggestions: { format, archetype } };
    },
    [id]
  );

  if (!data?.deck) return <Loading />;
  const { deck } = data;

  const confirmDelete = async () => {
    const ok = await confirmAsync(
      `Delete ${deck.name}?`,
      'This removes every version, sideboard guide and match logged for this deck. This cannot be undone.',
      'Delete'
    );
    if (!ok) return;
    await deleteDeck(db, id);
    router.dismissAll();
    router.replace('/');
  };

  return (
    <Screen width="narrow">
      <DeckForm
        initial={deck}
        suggestions={data.suggestions}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await updateDeck(db, id, input);
          router.back();
        }}
      />
      <Button title="Delete deck" variant="danger" onPress={confirmDelete} />
    </Screen>
  );
}
