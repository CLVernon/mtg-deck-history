import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type TextInputProps } from 'react-native';

import { Text, useTheme } from './Themed';
import { Field, useCardLift } from './ui';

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
 * most-recently-used order they arrive in. The list floats over whatever is
 * below the field instead of pushing it down.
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
  useCardLift(showList);

  return (
    // zIndex lifts the open list above the fields that follow it (iOS orders siblings by zIndex).
    <View style={[styles.wrapper, showList ? styles.wrapperOpen : null]}>
      <Field
        {...fieldProps}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        autoCorrect={false}
      />
      {showList ? (
        <View
          style={[styles.list, { backgroundColor: theme.card, borderColor: theme.border, shadowColor: theme.text }]}
          accessibilityRole="menu">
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
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { position: 'relative' },
  wrapperOpen: { zIndex: 1000, ...(Platform.OS === 'android' ? { elevation: 12 } : null) },
  list: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    marginTop: 4,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    zIndex: 1000,
    elevation: 12,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  item: { height: ROW_HEIGHT, paddingHorizontal: 12, justifyContent: 'center' },
});
