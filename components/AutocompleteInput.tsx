import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type TextInputProps } from 'react-native';

import { useAnchoredOverlay } from './Overlay';
import { Text, useTheme } from './Themed';
import { Field } from './ui';

type Props = Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  suggestions: string[];
  hint?: string;
  error?: string;
  maxSuggestions?: number;
};

const ROW_HEIGHT = 42;
/** Rows visible before the list scrolls; keeps the overlay within reach of the keyboard. */
const VISIBLE_ROWS = 5.5;

/**
 * Text field that offers previous entries while typing. Suggestions are
 * ranked: prefix matches first, then substring matches, preserving the
 * most-recently-used order they arrive in. The list floats in the Screen's
 * overlay layer, so it shows over whatever follows the field.
 */
export function AutocompleteInput({ value, onChangeText, suggestions, maxSuggestions = 6, ...fieldProps }: Props) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  const anchorRef = useRef<ComponentRef<typeof View> | null>(null);

  const matches = useMemo(() => {
    const needle = value.trim().toLowerCase();
    const notExact = suggestions.filter((s) => s.toLowerCase() !== needle);
    if (needle === '') return notExact.slice(0, maxSuggestions);
    const prefix = notExact.filter((s) => s.toLowerCase().startsWith(needle));
    const inner = notExact.filter((s) => !s.toLowerCase().startsWith(needle) && s.toLowerCase().includes(needle));
    return [...prefix, ...inner].slice(0, maxSuggestions);
  }, [value, suggestions, maxSuggestions]);

  const showList = focused && matches.length > 0;
  const list = useMemo(
    () =>
      showList ? (
        <View style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border, shadowColor: theme.text }]} accessibilityRole="menu">
          <ScrollView
            style={{ maxHeight: ROW_HEIGHT * VISIBLE_ROWS }}
            keyboardShouldPersistTaps="always"
            nestedScrollEnabled
            showsVerticalScrollIndicator={matches.length > VISIBLE_ROWS}>
            {matches.map((s, i) => (
              <Pressable
                key={s}
                accessibilityRole="button"
                onPress={() => {
                  onChangeText(s);
                  setFocused(false);
                }}
                style={({ pressed }) => [
                  styles.item,
                  i < matches.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: theme.border } : null,
                  { backgroundColor: pressed ? theme.cardMuted : 'transparent' },
                ]}>
                <Text numberOfLines={1}>{s}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null,
    [showList, matches, onChangeText, theme]
  );
  const floated = useAnchoredOverlay(anchorRef, showList, list);

  return (
    <View ref={anchorRef} style={styles.wrapper}>
      <Field
        {...fieldProps}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        autoCorrect={false}
      />
      {/* Outside a Screen there is no overlay layer; fall back to floating in place. */}
      {!floated && list ? <View style={styles.inline}>{list}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: 'relative' },
  inline: { position: 'absolute', top: '100%', left: 0, right: 0, marginTop: 4, zIndex: 1000, elevation: 12 },
  list: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  item: { height: ROW_HEIGHT, paddingHorizontal: 12, justifyContent: 'center' },
});
