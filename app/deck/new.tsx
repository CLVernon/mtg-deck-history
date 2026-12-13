import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { DeckForm } from '@/components/forms/DeckForm';
import { Text } from '@/components/Themed';
import { Screen } from '@/components/ui';
import { createDeck } from '@/lib/repo';

export default function NewDeckScreen() {
  const db = useSQLiteContext();
  const router = useRouter();

  return (
    <Screen>
      <Text muted>Add a deck, then create its first version with a Moxfield link.</Text>
      <DeckForm
        submitLabel="Create deck"
        onSubmit={async (input) => {
          const id = await createDeck(db, input);
          router.dismiss();
          router.push({ pathname: '/deck/[deckId]', params: { deckId: id } });
        }}
      />
    </Screen>
  );
}
