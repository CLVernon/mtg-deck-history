import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert } from 'react-native';

import { VersionForm } from '@/components/forms/VersionForm';
import { Button, Loading, Screen } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { deleteVersion, getVersion, updateVersion } from '@/lib/repo';

export default function EditVersionScreen() {
  const { versionId } = useLocalSearchParams<{ deckId: string; versionId: string }>();
  const vid = Number(versionId);
  const db = useSQLiteContext();
  const router = useRouter();
  const { data: version } = useFocusedQuery((db) => getVersion(db, vid), [vid]);

  if (!version) return <Loading />;

  const confirmDelete = () => {
    Alert.alert(`Delete version ${version.version_number}?`, 'Its sideboard guide is removed too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const ok = await deleteVersion(db, vid);
          if (!ok) {
            Alert.alert('Cannot delete', 'Matches are logged against this version. Move or delete those matches first.');
            return;
          }
          router.dismiss();
          router.back();
        },
      },
    ]);
  };

  return (
    <Screen>
      <VersionForm
        initial={version}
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
