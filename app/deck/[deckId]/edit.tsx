import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { DeckForm } from '@/components/forms/DeckForm';
import { Button, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { confirmAsync } from '@/lib/confirm';
import { deleteDeck, getDeck, updateDeck } from '@/lib/repo';

export default function EditDeckScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data: deck } = useFocusedQuery((db) => getDeck(db, id), [id]);

  if (!deck) return <Loading />;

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
    <Screen>
      <DeckForm
        initial={deck}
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
