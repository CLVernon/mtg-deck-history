import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type TextInputProps } from 'react-native';

import { Text, useTheme } from './Themed';
import { Field } from './ui';

type Props = Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  suggestions: string[];
  hint?: string;
  error?: string;
  maxSuggestions?: number;
};

/**
 * Text field that offers previous entries while typing. Suggestions are
 * ranked: prefix matches first, then substring matches, preserving the
 * most-recently-used order they arrive in.
 */
export function AutocompleteInput({ value, onChangeText, suggestions, maxSuggestions = 6, ...fieldProps }: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);

  const matches = useMemo(() => {
    const needle = value.trim().toLowerCase();
    const notExact = suggestions.filter((s) => s.toLowerCase() !== needle);
    if (needle === '') return notExact.slice(0, maxSuggestions);
    const prefix = notExact.filter((s) => s.toLowerCase().startsWith(needle));
    const inner = notExact.filter((s) => !s.toLowerCase().startsWith(needle) && s.toLowerCase().includes(needle));
    return [...prefix, ...inner].slice(0, maxSuggestions);
  }, [value, suggestions, maxSuggestions]);

  const showList = focused && matches.length > 0;

  return (
    <View style={styles.wrapper}>
      <Field
        {...fieldProps}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        autoCorrect={false}
      />
      {showList ? (
        <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border }]}>
          {matches.map((s) => (
            <Pressable
              key={s}
              accessibilityRole="button"
              onPress={() => {
                onChangeText(s);
                setFocused(false);
              }}
              style={({ pressed }) => [
                styles.item,
                { borderColor: theme.border, backgroundColor: pressed ? theme.cardMuted : 'transparent' },
              ]}>
              <Text>{s}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 4 },
  list: { borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  item: { paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
});
