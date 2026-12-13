import { useState } from 'react';

import { Button, Card, Field } from '@/components/ui';
import type { DeckInput } from '@/lib/types';

export function DeckForm({
  initial,
  onSubmit,
  submitLabel,
}: {
  initial?: DeckInput;
  onSubmit: (input: DeckInput) => Promise<void>;
  submitLabel: string;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [format, setFormat] = useState(initial?.format ?? '');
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
      await onSubmit({ name, format, notes });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <Field
        label="Deck name"
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(undefined);
        }}
        placeholder="e.g. Boros Energy"
        error={error}
        autoFocus={!initial}
      />
      <Field label="Format" value={format} onChangeText={setFormat} placeholder="Modern, Standard, Pioneer…" autoCapitalize="words" />
      <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Goals, what you're testing…" multiline />
      <Button title={submitLabel} onPress={submit} disabled={saving} />
    </Card>
  );
}
