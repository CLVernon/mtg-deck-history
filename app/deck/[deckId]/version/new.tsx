import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { VersionForm } from '@/components/forms/VersionForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createVersion, getDeck, listVersions } from '@/lib/repo';
import { versionName } from '@/lib/versions';

export default function NewVersionScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(async (db) => ({ versions: await listVersions(db, id), deck: await getDeck(db, id) }), [id]);

  if (!data) return <Loading />;
  const { versions, deck } = data;
  const previous = versions[0] ?? null;
  const previousLabel = previous && previous.guide_count > 0 ? versionName(previous) : null;

  return (
    <Screen width="default">
      <VersionForm
        submitLabel="Create version"
        format={deck?.format ?? ''}
        startFrom={previous ? { decklist: previous.decklist } : undefined}
        existingVersions={versions}
        previousVersionLabel={previous ? previousLabel : undefined}
        onSubmit={async (input, { copyGuide, kind }) => {
          const newId = await createVersion(db, id, input, {
            kind,
            copyGuideFromVersionId: copyGuide && previousLabel ? previous!.id : null,
          });
          router.dismiss();
          router.push({ pathname: '/deck/[deckId]/version/[versionId]', params: { deckId: id, versionId: newId } });
        }}
      />
    </Screen>
  );
}
