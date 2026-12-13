import { useState } from 'react';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { Button, Card, Field } from '@/components/ui';
import type { DeckInput, DeckSuggestionField } from '@/lib/types';

export type DeckSuggestions = Record<DeckSuggestionField, string[]>;

export function DeckForm({
  initial,
  suggestions,
  onSubmit,
  submitLabel,
}: {
  initial?: DeckInput;
  suggestions: DeckSuggestions;
  onSubmit: (input: DeckInput) => Promise<void>;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [format, setFormat] = useState(initial?.format ?? '');
  const [archetype, setArchetype] = useState(initial?.archetype ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const submit = async () => {
    if (name.trim() === '') {
      setError('Give the deck a name.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ name, format, archetype, notes });
    } finally {
      setSaving(false);
    }
  };

  return (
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
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Goals, what you're testing…" multiline />
      <Button title={submitLabel} onPress={submit} disabled={saving} />
    </Card>
  );
}
