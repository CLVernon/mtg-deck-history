import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Chip, ChipRow } from '@/components/ui';
import { isValidHttpUrl, normalizeDeckUrl } from '@/lib/links';
import type { VersionInput } from '@/lib/types';
import { nextVersionNumber, versionName, type VersionKind, type VersionNumber } from '@/lib/versions';

import { VersionFields, emptyVersionDraft } from './VersionFields';

export function VersionForm({
  initial,
  startFrom,
  existingVersions,
  previousVersionLabel,
  format = '',
  onSubmit,
  submitLabel,
}: {
  initial?: VersionInput;
  /** For a new version: what the draft starts with, such as the previous version's deck list. */
  startFrom?: Partial<VersionInput>;
  /** The deck's format, for the expected deck size. */
  format?: string;
  /** For a new version: the deck's current versions, used to offer major vs minor numbering. */
  existingVersions?: VersionNumber[];
  /** When set, offers to copy the previous version's sideboard guide. */
  previousVersionLabel?: string | null;
  onSubmit: (input: VersionInput, options: { copyGuide: boolean; kind: VersionKind }) => Promise<void>;
  submitLabel: string;
}) {
  const theme = useTheme();
  const [draft, setDraft] = useState<VersionInput>(initial ?? { ...emptyVersionDraft(), ...startFrom });
  const [kind, setKind] = useState<VersionKind>('minor');
  const [copyGuide, setCopyGuide] = useState(true);
  const [saving, setSaving] = useState(false);
  const [urlError, setUrlError] = useState<string | undefined>();

  const isFirst = existingVersions !== undefined && existingVersions.length === 0;
  const preview = existingVersions ? nextVersionNumber(existingVersions, kind) : null;

  const submit = async () => {
    const normalized = normalizeDeckUrl(draft.moxfield_url);
    if (normalized !== '' && !isValidHttpUrl(normalized)) {
      setUrlError('That does not look like a link.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ ...draft, moxfield_url: normalized }, { copyGuide, kind });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      {existingVersions && !isFirst ? (
        <View style={styles.kind}>
          <Text style={styles.kindLabel} muted>
            Change
          </Text>
          <ChipRow>
            <Chip
              label={`Minor · ${versionName(nextVersionNumber(existingVersions, 'minor'))}`}
              selected={kind === 'minor'}
              onPress={() => setKind('minor')}
            />
            <Chip
              label={`Major · ${versionName(nextVersionNumber(existingVersions, 'major'))}`}
              selected={kind === 'major'}
              onPress={() => setKind('major')}
            />
          </ChipRow>
          <Text muted style={styles.kindHint}>
            {kind === 'minor' ? 'A few card swaps or sideboard tweaks.' : 'A new build or a significant overhaul.'}
          </Text>
        </View>
      ) : null}
      {preview ? (
        <Text muted style={styles.versionNumber}>
          This will be {versionName(preview)}
        </Text>
      ) : null}
      <VersionFields
        value={draft}
        onChange={(next) => {
          setDraft(next);
          setUrlError(undefined);
        }}
        urlError={urlError}
        format={format}
        autoFocusLabel={!initial}
      />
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
  kind: { gap: 6 },
  kindLabel: { fontSize: 13, fontWeight: '500' },
  kindHint: { fontSize: 12 },
  versionNumber: { fontSize: 13 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  switchLabel: { fontSize: 15, fontWeight: '500' },
  switchHint: { fontSize: 12 },
});
