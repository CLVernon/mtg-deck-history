import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { VersionForm } from '@/components/forms/VersionForm';
import { Button, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { confirmAsync, notifyAsync } from '@/lib/confirm';
import { deleteVersion, getDeck, getVersion, updateVersion } from '@/lib/repo';
import { versionName } from '@/lib/versions';

export default function EditVersionScreen() {
  const { deckId, versionId } = useLocalSearchParams<{ deckId: string; versionId: string }>();
  const vid = Number(versionId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data } = useFocusedQuery(async (db) => ({ version: await getVersion(db, vid), deck: await getDeck(db, Number(deckId)) }), [vid, deckId]);
  const version = data?.version;

  if (!version) return <Loading />;

  const confirmDelete = async () => {
    const confirmed = await confirmAsync(
      `Delete ${versionName(version)}?`,
      'Its sideboard guide is removed too.',
      'Delete'
    );
    if (!confirmed) return;
    const ok = await deleteVersion(db, vid);
    if (!ok) {
      await notifyAsync('Cannot delete', 'Matches are logged against this version. Move or delete those matches first.');
      return;
    }
    router.dismiss();
    router.back();
  };

  return (
    <Screen width="default">
      <VersionForm
        initial={version}
        format={data?.deck?.format ?? ''}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await updateVersion(db, vid, input);
          router.back();
        }}
      />
      <Button title="Delete version" variant="danger" onPress={confirmDelete} />
    </Screen>
  );
}
