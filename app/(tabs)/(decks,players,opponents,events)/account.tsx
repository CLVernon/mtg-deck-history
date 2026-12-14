import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field, ListItem, Loading, Screen, SectionTitle } from '@/components/ui';
import { useFocusedQuery } from '@/hooks/useFocusedQuery';
import { addPasskey, createAccount, createLinkCode, passkeysSupported, signIn, signInWithCode } from '@/lib/account';
import { exportBackup, importBackup, summarizeBackup } from '@/lib/backup';
import { emitChange } from '@/lib/changes';
import { backupToRows, CloudClient, rowsToBackup, type CloudPasskey, type CloudSyncConfig } from '@/lib/cloudSync';
import { confirmAsync } from '@/lib/confirm';
import { PasskeyCancelled } from '@/lib/passkey';
import { clearTombstones } from '@/lib/repo';
import { keepAccountData, pokeSyncController, requestSyncNow, useSyncStatus } from '@/lib/syncManager';
import { describeOutcome, formatWhen } from '@/lib/syncStatus';
import { clearCloudSyncConfig, loadCloudMeta, loadCloudSyncConfig, loadInstallId, markCloudFullResync, saveCloudMeta, saveCloudSyncConfig } from '@/lib/syncStore';

/**
 * The user's account on the shared sync server: sign in or create an
 * account with a passkey, join from another device with a link code,
 * manage passkeys, and control syncing.
 */
export default function AccountScreen() {
  const db = useSQLiteContext();
  const theme = useTheme();
  const sync = useSyncStatus();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linkCode, setLinkCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const { data, reload } = useFocusedQuery(async () => {
    const [config, meta] = await Promise.all([loadCloudSyncConfig(), loadCloudMeta()]);
    let passkeys: CloudPasskey[] | null = null;
    let accountError: string | null = null;
    if (config) {
      try {
        passkeys = (await new CloudClient(config).me()).passkeys;
      } catch (e) {
        accountError = e instanceof Error ? e.message : String(e);
      }
    }
    return { config, meta, passkeys, accountError };
  });

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await work();
      if (result) setMessage(result);
      await reload();
    } catch (e) {
      if (!(e instanceof PasskeyCancelled)) setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Loading />;
  const { config, meta } = data;

  if (!config) {
    return (
      <Screen width="narrow">
        <SignedOut
          busy={busy}
          error={error}
          message={message}
          onCreate={(name) =>
            run(async () => {
              // Deletions made before this device joined an account stay on this device.
              await clearTombstones(db);
              const created = await createAccount(name);
              pokeSyncController();
              return `Welcome, ${created.user.name}. This device’s data is being sent to your account.`;
            })
          }
          onSignIn={() => run(() => signInAndReport(db, signIn))}
          onLink={(code) => run(() => signInAndReport(db, () => signInWithCode(code)))}
        />
      </Screen>
    );
  }

  const showLinkCode = () =>
    run(async () => {
      setLinkCode(await createLinkCode(config));
      return null;
    });

  const syncNow = () =>
    run(async () => {
      const outcome = await requestSyncNow();
      return outcome ? describeOutcome(outcome) : null;
    });

  const setAutoSync = (value: boolean) =>
    run(async () => {
      await saveCloudSyncConfig({ ...config, autoSync: value });
      if (value) pokeSyncController();
      return null;
    });

  const addThisDevice = () =>
    run(async () => {
      const passkey = await addPasskey(config);
      return `Added the passkey “${passkey.label || 'Passkey'}”.`;
    });

  const signOut = () =>
    run(async () => {
      const ok = await confirmAsync('Sign out?', 'This device stops syncing and keeps its data. Nothing in your account is deleted.', 'Sign out');
      if (!ok) return null;
      await clearCloudSyncConfig();
      setLinkCode(null);
      return 'Signed out.';
    });

  const removePasskey = (passkey: CloudPasskey) =>
    run(async () => {
      const ok = await confirmAsync('Remove this passkey?', `“${passkey.label || 'Passkey'}” can no longer sign in to the account.`, 'Remove');
      if (!ok) return null;
      await new CloudClient(config).removePasskey(passkey.id);
      return 'Passkey removed.';
    });

  const resendAll = () =>
    run(async () => {
      await markCloudFullResync();
      const outcome = await requestSyncNow();
      return outcome ? `Synced everything again. ${describeOutcome(outcome)}` : null;
    });

  const replaceRemote = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Replace the account’s data?',
        'Everything in your account is replaced with this device’s data, ignoring anything there that this device has not merged. Other devices pick up the result on their next sync.',
        'Replace'
      );
      if (!ok) return null;
      const [local, installId] = await Promise.all([exportBackup(db), loadInstallId()]);
      const now = new Date().toISOString();
      const result = await new CloudClient(config).replace(installId, backupToRows(local));
      await saveCloudMeta({ cursor: result.seq, pushedUpTo: now, fullPush: false, lastSyncedAt: now });
      const summary = summarizeBackup(local);
      return `Replaced the account’s data with ${summary.matches} matches from this device.`;
    });

  const keepAccount = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Keep the account’s data?',
        'What this device deleted in the last 15 minutes is put back in your account and comes back here and on your other devices. Nothing else changes.',
        'Keep it',
        false
      );
      if (!ok) return null;
      const result = await keepAccountData(db, config, await loadInstallId());
      const outcome = await requestSyncNow();
      return `Kept the account’s data${result.restored ? ` (${result.restored} ${result.restored === 1 ? 'item' : 'items'} put back)` : ''}.${outcome ? ` ${describeOutcome(outcome)}` : ''}`;
    });

  const confirmDeletions = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Delete them from the account too?',
        `${sync.lastError ?? ''} They are removed from your account and from every other device on its next sync. If you did not mean to delete them, choose “Keep the account’s data” instead.`,
        'Delete from the account'
      );
      if (!ok) return null;
      const outcome = await requestSyncNow({ force: true });
      return outcome ? `Deleted. ${describeOutcome(outcome)}` : null;
    });

  const replaceLocal = () =>
    run(async () => {
      const snapshot = await new CloudClient(config).snapshot();
      const backup = rowsToBackup(snapshot.rows);
      const summary = summarizeBackup(backup);
      const ok = await confirmAsync(
        'Replace this device’s data?',
        `Everything on this device is replaced by your account’s data: ${summary.decks} decks, ${summary.matches} matches. Changes made here that were never synced are lost.`,
        'Replace'
      );
      if (!ok) return null;
      await importBackup(db, backup);
      emitChange('replaced');
      const now = new Date().toISOString();
      await saveCloudMeta({ cursor: snapshot.seq, pushedUpTo: now, fullPush: false, lastSyncedAt: now });
      return 'Replaced this device’s data with your account’s.';
    });

  const deleteAccount = () =>
    run(async () => {
      const ok = await confirmAsync(
        'Delete your account?',
        'Your account, its passkeys and every row stored on the server are deleted. The data on this device stays. Other devices keep their copies but stop syncing.',
        'Delete account'
      );
      if (!ok) return null;
      await new CloudClient(config).deleteAccount();
      await clearCloudSyncConfig();
      setLinkCode(null);
      return 'Account deleted.';
    });

  const signedOut = sync.state === 'error' && /sign in again|no longer exists/i.test(sync.lastError ?? '');
  const full = sync.state === 'error' && /account is full/i.test(sync.lastError ?? '');
  const wipeRefused = sync.state === 'error' && sync.lastErrorStatus === 409;
  const statusLine =
    sync.state === 'syncing'
      ? 'Syncing…'
      : sync.state === 'error'
        ? signedOut
          ? `Signed out by the server: ${sync.lastError}`
          : full || wipeRefused
            ? `Sync stopped. ${sync.lastError}`
            : `Last sync failed (retrying automatically): ${sync.lastError}`
        : sync.state === 'offline'
          ? sync.dirty
            ? 'Offline. Changes are queued and sync as soon as you are back online.'
            : 'Offline. Will sync when you are back online.'
          : sync.dirty
            ? 'Changes on this device are waiting to sync.'
            : meta.lastSyncedAt
              ? 'In sync.'
              : 'Not synced yet.';

  return (
    <Screen width="narrow">
      <Card>
        <Text style={styles.title}>{config.user.name}</Text>
        <Text muted style={styles.meta}>
          Deck History account
        </Text>
        <Text style={[styles.status, sync.state === 'error' && { color: theme.bad }]}>{statusLine}</Text>
        <Text muted style={styles.meta}>
          {meta.lastSyncedAt ? `Last synced ${formatWhen(meta.lastSyncedAt)}` : 'Never synced'}
          {sync.lastOutcome && sync.state !== 'error' ? ` · ${describeOutcome(sync.lastOutcome)}` : ''}
        </Text>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>Sync automatically</Text>
            <Text muted style={styles.meta}>
              A few seconds after each change, and whenever the app is opened.
            </Text>
          </View>
          <Switch value={config.autoSync} onValueChange={setAutoSync} disabled={busy} trackColor={{ true: theme.tint }} />
        </View>
        {signedOut ? (
          <Button
            title="Sign in again"
            onPress={() =>
              run(async () => {
                await signIn();
                pokeSyncController();
                return 'Signed in again.';
              })
            }
            disabled={busy}
          />
        ) : (
          <Button title="Sync now" icon="sync" onPress={syncNow} disabled={busy || sync.state === 'syncing'} />
        )}
      </Card>

      {wipeRefused ? (
        <Card>
          <Text style={styles.stepTitle}>Deleting most of your account?</Text>
          <Text muted style={styles.body}>
            The server refused this device’s last sync because, with what it deleted in the last 15 minutes, it would
            delete most of what is in your account. That is usually a mistake: a device with old copies of your decks,
            or decks deleted here that you meant to keep. Choose what is right: keep the account’s data (everything this
            device deleted in the last 15 minutes comes back) or go ahead with the deletions.
          </Text>
          <Button title="Keep the account’s data" onPress={keepAccount} disabled={busy} />
          <Button title="Delete them from the account too" variant="danger" onPress={confirmDeletions} disabled={busy} />
        </Card>
      ) : null}
      {message ? (
        <View style={[styles.notice, { backgroundColor: theme.goodSoft }]}>
          <Text style={{ color: theme.good }}>{message}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.notice, { backgroundColor: theme.badSoft }]}>
          <Text style={{ color: theme.bad }}>{error}</Text>
        </View>
      ) : null}

      <SectionTitle>Link another device</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          The quickest way to add a phone or computer: show a code here, then on the other device open Account and
          enter it under “Have a link code?”. The code works once and expires after 10 minutes.
        </Text>
        {linkCode ? (
          <View style={[styles.codeBox, { backgroundColor: theme.tintSoft }]}>
            <Text style={[styles.code, { color: theme.tint }]} selectable>
              {linkCode.code}
            </Text>
            <Text muted style={styles.meta}>
              Valid until {formatWhen(linkCode.expiresAt)}
            </Text>
          </View>
        ) : null}
        <Button title={linkCode ? 'Show a new code' : 'Show a link code'} variant={linkCode ? 'secondary' : 'primary'} onPress={showLinkCode} disabled={busy} />
      </Card>

      <SectionTitle>Passkeys</SectionTitle>
      <Text muted style={styles.body}>
        A passkey signs you in without a password. Each device can hold its own, and a passkey saved on a phone also
        signs in a computer by scanning a QR code. When adding one on a computer, the prompt can save it to your phone
        instead.
      </Text>
      {data.accountError ? (
        <Card>
          <Text style={{ color: theme.bad }}>{data.accountError}</Text>
        </Card>
      ) : null}
      {data.passkeys?.map((p) => (
        <ListItem
          key={p.id}
          title={p.label || 'Passkey'}
          subtitle={`Added ${formatWhen(p.created_at)}${p.last_used_at ? ` · last used ${formatWhen(p.last_used_at)}` : ''}${p.backed_up ? ' · synced' : ''}`}
          right={
            data.passkeys && data.passkeys.length > 1 ? (
              <Button title="Remove" variant="ghost" onPress={() => removePasskey(p)} disabled={busy} />
            ) : null
          }
        />
      ))}
      <Button title="Add a passkey" variant="secondary" icon="add" onPress={addThisDevice} disabled={busy || !passkeysSupported()} />

      <SectionTitle>How it works</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          Each sync is one request: this device sends the rows it changed and gets back what your other devices wrote
          since its last sync. Edits are matched row by row: the most recent edit of a deck, version, sideboard plan or
          match wins, deletions carry across, and matches logged on two devices at once are both kept.
        </Text>
      </Card>

      <SectionTitle>If something goes wrong</SectionTitle>
      <Card>
        <Text muted style={styles.body}>
          If a deck looks incomplete here but right on another device, sync everything again: this device sends every
          row and fetches the whole account, and the merge keeps the fuller copy of anything that differs. That is
          safe. The two replace buttons skip the merge and copy one side over the other.
        </Text>
        <Button title="Sync everything again" variant="secondary" onPress={resendAll} disabled={busy} />
        <Button title="Replace the account with this device" variant="secondary" onPress={replaceRemote} disabled={busy} />
        <Button title="Replace this device with the account" variant="secondary" onPress={replaceLocal} disabled={busy} />
      </Card>

      <Button title="Sign out on this device" variant="secondary" onPress={signOut} disabled={busy} />
      <Button title="Delete account" variant="danger" onPress={deleteAccount} disabled={busy} />
    </Screen>
  );
}

async function signInAndReport(db: SQLiteDatabase, doSignIn: () => Promise<CloudSyncConfig>): Promise<string> {
  // Things deleted here while signed out were never in the account; joining must not delete them there.
  await clearTombstones(db);
  const signedIn = await doSignIn();
  const me = await new CloudClient(signedIn).me();
  pokeSyncController();
  return me.rows > 0
    ? `Signed in as ${signedIn.user.name}. Your account holds ${me.rows} rows; merging them with this device now.`
    : `Signed in as ${signedIn.user.name}. This device’s data is being sent to your account.`;
}

function SignedOut({
  busy,
  error,
  message,
  onCreate,
  onSignIn,
  onLink,
}: {
  busy: boolean;
  error: string | null;
  message: string | null;
  onCreate: (name: string) => void;
  onSignIn: () => void;
  onLink: (code: string) => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const supported = passkeysSupported();

  const create = () => {
    if (name.trim() === '') {
      setNameError('Enter a name; it is only shown in the app and in the passkey prompt.');
      return;
    }
    onCreate(name.trim());
  };

  return (
    <>
      <Text muted>
        A free Deck History account keeps your decks and matches the same on every device. You sign in with a passkey,
        so there is no password: your phone or computer confirms it is you with Face ID, Touch ID, Windows Hello or a
        PIN.
      </Text>
      {!supported ? (
        <Card>
          <Text style={{ color: theme.bad }}>
            Passkeys are not available here. Sign in with a link code from a device that is already signed in, or open
            the app in a recent browser (Safari, Chrome, Edge or Firefox) to create an account.
          </Text>
        </Card>
      ) : null}
      <Card>
        <Text style={styles.stepTitle}>Already have an account?</Text>
        <Text muted style={styles.body}>
          Use a passkey saved on this device, or one on your phone: the browser shows a QR code to scan.
        </Text>
        <Button title="Sign in with a passkey" onPress={onSignIn} disabled={busy || !supported} />
      </Card>
      <Card>
        <Text style={styles.stepTitle}>Have a link code?</Text>
        <Text muted style={styles.body}>
          On a device that is already signed in, open Account → Link another device → Show a link code, then enter it
          here.
        </Text>
        <Field
          label="Link code"
          value={code}
          onChangeText={setCode}
          placeholder="ABCD-EFGH"
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Button title="Sign in with the code" variant="secondary" onPress={() => onLink(code)} disabled={busy || code.trim() === ''} />
      </Card>
      <Card>
        <Text style={styles.stepTitle}>New here?</Text>
        <Field
          label="Your name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setNameError(undefined);
          }}
          placeholder="e.g. Cal"
          error={nameError}
          autoCapitalize="words"
          autoCorrect={false}
        />
        <Button title="Create account with a passkey" variant="secondary" onPress={create} disabled={busy || !supported} />
        <Text muted style={styles.meta}>
          Only your name and your decks and matches are stored. No email, no password. Best done on your phone: a
          passkey there also signs in your computer by QR code.
        </Text>
      </Card>
      {message ? (
        <View style={[styles.notice, { backgroundColor: theme.goodSoft }]}>
          <Text style={{ color: theme.good }}>{message}</Text>
        </View>
      ) : null}
      {error ? (
        <View style={[styles.notice, { backgroundColor: theme.badSoft }]}>
          <Text style={{ color: theme.bad }}>{error}</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 18, fontWeight: '700' },
  meta: { fontSize: 13 },
  status: { fontSize: 15, marginTop: 4 },
  body: { fontSize: 14 },
  stepTitle: { fontSize: 15, fontWeight: '600', marginTop: 4 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switchLabel: { fontSize: 15, fontWeight: '500' },
  notice: { borderRadius: 10, padding: 12 },
  codeBox: { borderRadius: 12, padding: 16, alignItems: 'center', gap: 4 },
  code: { fontSize: 32, fontWeight: '700', letterSpacing: 4, fontVariant: ['tabular-nums'] },
});
