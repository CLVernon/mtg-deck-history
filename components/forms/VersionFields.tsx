import { useMemo } from 'react';
import { StyleSheet } from 'react-native';

import { Field } from '@/components/ui';
import { countCards, parseDecklist } from '@/lib/links';
import type { VersionInput } from '@/lib/types';

export type VersionDraft = VersionInput;

export const emptyVersionDraft = (): VersionDraft => ({ label: '', moxfield_url: '', decklist: '', notes: '' });

/** The fields that describe one deck version; shared by the version form and the new-deck form. */
export function VersionFields({
  value,
  onChange,
  urlError,
  showNotes = true,
  autoFocusLabel = false,
}: {
  value: VersionDraft;
  onChange: (next: VersionDraft) => void;
  urlError?: string;
  showNotes?: boolean;
  autoFocusLabel?: boolean;
}) {
  const parsed = useMemo(() => parseDecklist(value.decklist), [value.decklist]);
  const mainCount = countCards(parsed.main);
  const sideCount = countCards(parsed.sideboard);
  const set = (patch: Partial<VersionDraft>) => onChange({ ...value, ...patch });

  return (
    <>
      <Field
        label="Label"
        value={value.label}
        onChangeText={(label) => set({ label })}
        placeholder="e.g. Post-ban update, +2 Wear // Tear"
        hint="A short name for what changed in this version."
        autoFocus={autoFocusLabel}
      />
      <Field
        label="Deck list link"
        value={value.moxfield_url}
        onChangeText={(moxfield_url) => set({ moxfield_url })}
        placeholder="https://moxfield.com/decks/…"
        hint="Moxfield, Archidekt, or any other deck builder link."
        error={urlError}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      <Field
        label="Deck list (optional)"
        value={value.decklist}
        onChangeText={(decklist) => set({ decklist })}
        placeholder={'4 Lightning Bolt\n4 Ragavan, Nimble Pilferer\n…\n\nSideboard\n2 Wear // Tear'}
        hint={
          value.decklist.trim() === ''
            ? 'Paste a text export so the list is viewable offline.'
            : `${mainCount} main deck · ${sideCount} sideboard`
        }
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        style={styles.decklist}
      />
      {showNotes ? (
        <Field label="Notes" value={value.notes} onChangeText={(notes) => set({ notes })} placeholder="Why these changes?" multiline />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  decklist: { minHeight: 140, fontFamily: 'SpaceMono', fontSize: 13 },
});
