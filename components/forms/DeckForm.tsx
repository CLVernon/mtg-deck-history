import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { AutocompleteInput } from '@/components/AutocompleteInput';
import { ManaPicker } from '@/components/ManaPicker';
import { Text, useTheme } from '@/components/Themed';
import { Button, Card, Field, SectionTitle } from '@/components/ui';
import { isValidHttpUrl, normalizeDeckUrl } from '@/lib/links';
import { normalizeIdentity } from '@/lib/mana';
import { autocompleteCards, lookupCard } from '@/lib/scryfall';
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
  const theme = useTheme();
  const [name, setName] = useState(initial?.name ?? '');
  const [format, setFormat] = useState(initial?.format ?? '');
  const [archetype, setArchetype] = useState(initial?.archetype ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [colors, setColors] = useState(initial?.colors ?? '');
  const [keyCard, setKeyCard] = useState(initial?.key_card ?? '');
  const [keyCardImage, setKeyCardImage] = useState(initial?.key_card_image ?? '');
  const [cardNames, setCardNames] = useState<string[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const [version, setVersion] = useState<VersionInput>(emptyVersionDraft());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [urlError, setUrlError] = useState<string | undefined>();
  const colorsTouched = useRef((initial?.colors ?? '') !== '');

  // Card name suggestions from Scryfall while typing; quiet when offline.
  useEffect(() => {
    const q = keyCard.trim();
    if (q.length < 2) return;
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      const names = await autocompleteCards(q, controller.signal);
      if (!controller.signal.aborted) setCardNames(names);
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(handle);
    };
  }, [keyCard]);

  // Once the name settles, fetch the card's art and, if the identity is still
  // blank, take the card's colour identity as a starting point.
  useEffect(() => {
    const q = keyCard.trim();
    if (q === '') return;
    if (q === initial?.key_card && keyCardImage === initial?.key_card_image && keyCardImage !== '') return;
    const controller = new AbortController();
    const handle = setTimeout(async () => {
      setLookingUp(true);
      const card = await lookupCard(q, controller.signal);
      if (controller.signal.aborted) return;
      setLookingUp(false);
      if (!card) return;
      setKeyCardImage(card.artCrop);
      if (card.name.toLowerCase() !== q.toLowerCase()) setKeyCard(card.name);
      if (!colorsTouched.current) setColors(normalizeIdentity(card.colorIdentity || 'C'));
    }, 700);
    return () => {
      controller.abort();
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyCard]);

  // Clearing the name also clears what was looked up for it.
  const changeKeyCard = (v: string) => {
    setKeyCard(v);
    if (v.trim().length < 2) setCardNames([]);
    if (v.trim() === '') setKeyCardImage('');
  };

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
      await onSubmit(
        { name, format, archetype, notes, colors, key_card: keyCard.trim(), key_card_image: keyCard.trim() === '' ? '' : keyCardImage },
        firstVersion
      );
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
        <ManaPicker
          value={colors}
          onChange={(next) => {
            colorsTouched.current = true;
            setColors(next);
          }}
        />
        {showNotes ? (
          <Field label="Notes" value={notes} onChangeText={setNotes} placeholder="Goals, what you're testing…" multiline />
        ) : null}
      </Card>

      <Card title="Key card">
        <Text muted style={styles.hint}>
          The card that stands for this deck. Its art becomes the deck picture, and its colours fill in the identity when none
          is picked yet.
        </Text>
        {/* zIndex keeps the suggestion list above the button that follows this row. */}
        <View style={styles.keyCardRow}>
          <View style={styles.keyCardField}>
            <AutocompleteInput
              label="Card name"
              value={keyCard}
              onChangeText={changeKeyCard}
              suggestions={cardNames}
              maxSuggestions={8}
              placeholder="e.g. Guide of Souls"
              autoCapitalize="words"
              hint={lookingUp ? 'Looking up…' : keyCardImage ? 'Art found on Scryfall.' : keyCard.trim() ? 'No art yet; check the name or your connection.' : undefined}
            />
          </View>
          {keyCardImage ? (
            <Image source={{ uri: keyCardImage }} style={[styles.art, { backgroundColor: theme.cardMuted }]} accessibilityLabel={`${keyCard} art`} />
          ) : null}
        </View>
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
  keyCardRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', zIndex: 1 },
  keyCardField: { flex: 1, zIndex: 1 },
  art: { width: 96, height: 70, borderRadius: 10, marginTop: 24 },
});
