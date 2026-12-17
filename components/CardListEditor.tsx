import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AutocompleteInput } from './AutocompleteInput';
import { symbolName } from './icons';
import { Text, useTheme } from './Themed';

import { useCardNameSuggestions } from '@/hooks/useCardNameSuggestions';
import { formatCardLines, parseCardLines } from '@/lib/cardLines';

type Row = { id: number; count: number; name: string };


/**
 * Edits a card list ("+2 Wear // Tear" per line) as rows: a count stepper,
 * a card-name field with suggestions (the deck's own cards, then Scryfall)
 * and a remove button, with an empty row at the end for the next card. The
 * value stays the plain text the app stores. Pass a new `key` to reset it
 * from outside (e.g. when a plan is copied in).
 */
export function CardListEditor({
  label,
  value,
  onChange,
  sign,
  localNames = [],
  placeholder = 'Card name',
  hint,
  total,
  maxCount = 15,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Written before each count: a sideboarding direction, or nothing for a plain deck list. */
  sign: '+' | '-' | '';
  /** Names offered before Scryfall's, e.g. this version's decklist. */
  localNames?: string[];
  placeholder?: string;
  hint?: string;
  /** Shown after the label, e.g. "3 cards". */
  total?: string;
  /** The most copies one row can hold (15 for a plan; a deck list allows more for basic lands). */
  maxCount?: number;
}) {
  const theme = useTheme();
  const [rows, setRows] = useState<Row[]>(() => [
    ...parseCardLines(value).map((l, i) => ({ id: i + 1, ...l })),
    { id: parseCardLines(value).length + 1, count: 1, name: '' },
  ]);
  const [nextId, setNextId] = useState(rows.length + 1);

  const commit = (next: Row[]) => {
    setRows(next);
    onChange(formatCardLines(next, sign));
  };
  const update = (id: number, patch: Partial<Row>) => {
    let next = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
    // Keep one empty row at the end so the next card is always one tap away.
    if (next[next.length - 1].name.trim() !== '') {
      next = [...next, { id: nextId, count: 1, name: '' }];
      setNextId(nextId + 1);
    }
    commit(next);
  };
  const remove = (id: number) => commit(rows.filter((r) => r.id !== id));

  return (
    <View style={styles.container}>
      <View style={styles.labelRow}>
        <Text style={styles.label} muted>
          {label}
        </Text>
        {total ? (
          <Text style={styles.total} muted>
            {total}
          </Text>
        ) : null}
      </View>
      {rows.map((row, i) => {
        const last = i === rows.length - 1;
        return (
          <View key={row.id} style={styles.row}>
            <View style={[styles.stepper, { borderColor: theme.border, backgroundColor: theme.cardMuted, opacity: last && row.name === '' ? 0.45 : 1 }]}>
              <StepButton label={`Fewer ${row.name || 'copies'}`} text="−" disabled={row.count <= 1} onPress={() => update(row.id, { count: row.count - 1 })} />
              <Text style={styles.count} accessibilityLabel={`${row.count} copies`}>
                {sign}
                {row.count}
              </Text>
              <StepButton label={`More ${row.name || 'copies'}`} text="+" disabled={row.count >= maxCount} onPress={() => update(row.id, { count: row.count + 1 })} />
            </View>
            <View style={styles.name}>
              <CardNameField value={row.name} onChangeText={(name) => update(row.id, { name })} localNames={localNames} placeholder={last ? placeholder : 'Card name'} />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={last ? 'Clear' : `Remove ${row.name}`}
              disabled={last && row.name === ''}
              hitSlop={6}
              onPress={() => (last ? update(row.id, { name: '' }) : remove(row.id))}
              style={({ pressed }) => [styles.remove, { opacity: last && row.name === '' ? 0 : pressed ? 0.5 : 1 }]}>
              <SymbolView name={symbolName('close')} tintColor={theme.textSecondary} size={18} />
            </Pressable>
          </View>
        );
      })}
      {hint ? (
        <Text style={styles.hint} muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

function CardNameField({
  value,
  onChangeText,
  localNames,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  localNames: string[];
  placeholder: string;
}) {
  const suggestions = useCardNameSuggestions(value, localNames);
  return (
    <AutocompleteInput
      value={value}
      onChangeText={onChangeText}
      suggestions={suggestions}
      maxSuggestions={8}
      placeholder={placeholder}
      autoCapitalize="words"
    />
  );
}

function StepButton({ label, text, disabled, onPress }: { label: string; text: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [styles.step, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }]}>
      <Text style={styles.stepText}>{text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: 8 },
  label: { fontSize: 13, fontWeight: '500' },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  total: { fontSize: 13, fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, height: 44 },
  step: { width: 32, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 18, fontWeight: '500' },
  count: { minWidth: 30, textAlign: 'center', fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  name: { flex: 1 },
  remove: { width: 28, height: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { fontSize: 12 },
});
