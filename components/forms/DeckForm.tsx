import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { Text } from '@/components/Themed';
import { Button, Card, Field, SectionTitle } from '@/components/ui';
import { isValidHttpUrl, normalizeDeckUrl } from '@/lib/links';
import type { DeckInput, DeckSuggestionField, VersionInput } from '@/lib/types';

import { VersionFields, emptyVersionDraft } from './VersionFields';

export type DeckSuggestions = Record<DeckSuggestionField, string[]>;

export function DeckForm({
  initial,
  suggestions,
  withFirstVersion = false,
  showNotes = true,
  onSubmit,
  submitLabel,
}: {
  initial?: DeckInput;
  suggestions: DeckSuggestions;
  /** New decks: also collect the first version (v1) in the same form. */
  withFirstVersion?: boolean;
  showNotes?: boolean;
  onSubmit: (input: DeckInput, firstVersion: VersionInput | null) => Promise<void>;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [format, setFormat] = useState(initial?.format ?? '');
  const [archetype, setArchetype] = useState(initial?.archetype ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [version, setVersion] = useState<VersionInput>(emptyVersionDraft());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [urlError, setUrlError] = useState<string | undefined>();

  const submit = async () => {
    if (name.trim() === '') {
      setError('Give the deck a name.');
      return;
    }
    let firstVersion: VersionInput | null = null;
    if (withFirstVersion) {
      const normalized = normalizeDeckUrl(version.moxfield_url);
      if (normalized !== '' && !isValidHttpUrl(normalized)) {
        setUrlError('That does not look like a link.');
        return;
      }
      firstVersion = { ...version, moxfield_url: normalized };
    }
    setSaving(true);
    try {
      await onSubmit({ name, format, archetype, notes }, firstVersion);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card>
        <Field
          label="Name"
          value={name}
          onChangeText={(v) => {
            setName(v);
            setError(undefined);
          }}
          placeholder="e.g. Boros Energy"
          error={error}
          autoFocus={!initial}
        />
        <AutocompleteInput
          label="Format"
          value={format}
          onChangeText={setFormat}
          suggestions={suggestions.format}
          maxSuggestions={12}
          placeholder="Modern, Standard, Pioneer…"
          autoCapitalize="words"
        />
        <AutocompleteInput
          label="Archetype"
          value={archetype}
          onChangeText={setArchetype}
          suggestions={suggestions.archetype}
          maxSuggestions={12}
          placeholder="Aggro, Control, Combo…"
          autoCapitalize="words"
        />
        {showNotes ? (
          <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Goals, what you're testing…" multiline />
        ) : null}
        {withFirstVersion ? null : <Button title={submitLabel} onPress={submit} disabled={saving} />}
      </Card>
      {withFirstVersion ? (
        <>
          <SectionTitle>First version</SectionTitle>
          <Card>
            <Text muted style={styles.hint}>
              Saved as v1. Later versions are numbered v1.1 for small changes and v2 for big ones.
            </Text>
            <VersionFields
              value={version}
              onChange={(next) => {
                setVersion(next);
                setUrlError(undefined);
              }}
              urlError={urlError}
              showNotes={false}
            />
            <Button title={submitLabel} onPress={submit} disabled={saving} />
          </Card>
        </>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13 },
});
