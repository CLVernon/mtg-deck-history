import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { VersionForm } from '@/components/forms/VersionForm';
import { Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { createVersion, listVersions } from '@/lib/repo';
import { versionName } from '@/lib/versions';

export default function NewVersionScreen() {
  const { deckId } = useLocalSearchParams<{ deckId: string }>();
  const id = Number(deckId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data: versions } = useFocusedQuery((db) => listVersions(db, id), [id]);

  if (!versions) return <Loading />;
  const previous = versions[0] ?? null;
  const previousLabel = previous && previous.guide_count > 0 ? versionName(previous) : null;

  return (
    <Screen width="narrow">
      <VersionForm
        submitLabel="Create version"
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
