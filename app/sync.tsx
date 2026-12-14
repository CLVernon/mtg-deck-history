import { Redirect, useRouter } from 'expo-router';

import { Text } from '@/components/Themed';
import { Button, Card, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { loadActiveSync } from '@/lib/syncStore';

/**
 * Entry point for sync: shows the connected provider's screen, or lets the
 * user pick one. Only one provider can be connected at a time.
 */
export default function SyncScreen() {
  const router = useRouter();
  const { data, loading } = useFocusedQuery(() => loadActiveSync().then((active) => ({ active })));

  if (loading || !data) return <Loading />;
  if (data.active) return <Redirect href={data.active.provider === 'cloud' ? '/account' : '/github-sync'} />;

  return (
    <Screen width="narrow">
      <Text muted>
        Keep the same data on your phone, tablet and computer. Each device pushes its changes a few seconds after you
        make them and picks up the others’ whenever you open the app. Pick one of the two ways to do it.
      </Text>
      <SectionTitle>Recommended</SectionTitle>
      <Card title="Deck History account">
        <Text muted style={{ fontSize: 14 }}>
          Free, nothing to install: sign in with a passkey (Face ID, Touch ID, Windows Hello or a PIN) and your decks
          and matches follow you. Changes travel row by row, so syncs are quick and there is no file-size limit.
        </Text>
        <Button title="Sign in or create an account" icon="sync" onPress={() => router.push('/account')} />
      </Card>
      <SectionTitle>Alternative</SectionTitle>
      <Card title="GitHub">
        <Text muted style={{ fontSize: 14 }}>
          Keep everything as one file in a private GitHub repository. Nothing to deploy, and the repository history is a
          log of your data, but every change re-uploads the whole file, tokens expire within a year, and files over 1 MB
          cannot be synced.
        </Text>
        <Button title="Set up GitHub sync" icon="sync" variant="secondary" onPress={() => router.push('/github-sync')} />
      </Card>
    </Screen>
  );
}
