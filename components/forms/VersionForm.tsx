import { useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field } from '@/components/ui';
import { countCards, isValidHttpUrl, normalizeDeckUrl, parseDecklist } from '@/lib/links';
import type { VersionInput } from '@/lib/types';

export function VersionForm({
  initial,
  nextVersionNumber,
  previousVersionLabel,
  onSubmit,
  submitLabel,
}: {
  initial?: VersionInput;
  nextVersionNumber?: number;
  /** When set, offers to copy the previous version's sideboard guide. */
  previousVersionLabel?: string | null;
  onSubmit: (input: VersionInput, options: { copyGuide: boolean }) => Promise<void>;
  submitLabel: string;
}) {
  const theme = useTheme();
  const [label, setLabel] = useState(initial?.label ?? '');
  const [url, setUrl] = useState(initial?.moxfield_url ?? '');
  const [decklist, setDecklist] = useState(initial?.decklist ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [copyGuide, setCopyGuide] = useState(true);
  const [saving, setSaving] = useState(false);
  const [urlError, setUrlError] = useState<string | undefined>();

  const parsed = useMemo(() => parseDecklist(decklist), [decklist]);
  const mainCount = countCards(parsed.main);
  const sideCount = countCards(parsed.sideboard);

  const submit = async () => {
    const normalized = normalizeDeckUrl(url);
    if (normalized !== '' && !isValidHttpUrl(normalized)) {
      setUrlError('That does not look like a link.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ label, moxfield_url: normalized, decklist, notes }, { copyGuide });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      {nextVersionNumber ? (
        <Text muted style={styles.versionNumber}>
          This will be version {nextVersionNumber}
        </Text>
      ) : null}
      <Field
        label="Label"
        value={label}
        onChangeText={setLabel}
        placeholder="e.g. Post-ban update, +2 Wear // Tear"
        hint="A short name for what changed in this version."
        autoFocus={!initial}
      />
      <Field
        label="Deck list link"
        value={url}
        onChangeText={(v) => {
          setUrl(v);
          setUrlError(undefined);
        }}
        placeholder="https://moxfield.com/decks/…"
        hint="Moxfield, Archidekt, or any other deck builder link."
        error={urlError}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Field
        label="Deck list (optional)"
        value={decklist}
        onChangeText={setDecklist}
        placeholder={'4 Lightning Bolt\n4 Ragavan, Nimble Pilferer\n…\n\nSideboard\n2 Wear // Tear'}
        hint={
          decklist.trim() === ''
            ? 'Paste a text export so the list is viewable offline.'
            : `${mainCount} main deck · ${sideCount} sideboard`
        }
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.decklist}
      />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Why these changes?" multiline />
      {previousVersionLabel !== undefined ? (
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchLabel}>Copy sideboard guide</Text>
            <Text muted style={styles.switchHint}>
              {previousVersionLabel
                ? `Start from the guide for ${previousVersionLabel}.`
                : 'The previous version has no guide yet.'}
            </Text>
          </View>
          <Switch
            value={copyGuide && !!previousVersionLabel}
            onValueChange={setCopyGuide}
            disabled={!previousVersionLabel}
            trackColor={{ true: theme.tint }}
          />
        </View>
      ) : null}
      <Button title={submitLabel} onPress={submit} disabled={saving} />
    </Card>
  );
}

const styles = StyleSheet.create({
  versionNumber: { fontSize: 13 },
  decklist: { minHeight: 140, fontFamily: 'SpaceMono', fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switchLabel: { fontSize: 15, fontWeight: '500' },
  switchHint: { fontSize: 12 },
});
