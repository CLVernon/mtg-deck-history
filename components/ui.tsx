import { SymbolView } from 'expo-symbols';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  View as RNView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { symbolName, type IconName } from './icons';
import { Text, useTheme } from './Themed';

export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const theme = useTheme();
  const content = scroll ? (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={styles.screenContent}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic">
      {children}
    </ScrollView>
  ) : (
    <>{children}</>
  );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}>
      {content}
    </KeyboardAvoidingView>
  );
}

export function Loading() {
  const theme = useTheme();
  return (
    <RNView style={[styles.center, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={theme.tint} />
    </RNView>
  );
}

/**
 * Lets a floating control inside a Card (such as an autocomplete list) raise
 * the whole Card above its siblings while open. Every view is a stacking
 * context on web and iOS orders siblings by zIndex, so the list could
 * otherwise never show over the next card.
 */
const CardLiftContext = createContext<((open: boolean) => void) | null>(null);

export function useCardLift(open: boolean) {
  const lift = useContext(CardLiftContext);
  useEffect(() => {
    if (!open || !lift) return;
    lift(true);
    return () => lift(false);
  }, [open, lift]);
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const [openOverlays, setOpenOverlays] = useState(0);
  const lift = useCallback((open: boolean) => setOpenOverlays((n) => n + (open ? 1 : -1)), []);
  return (
    <CardLiftContext.Provider value={lift}>
      <RNView
        style={[
          styles.card,
          { backgroundColor: theme.card, borderColor: theme.border },
          openOverlays > 0 ? styles.cardLifted : null,
          style,
        ]}>
        {children}
      </RNView>
    </CardLiftContext.Provider>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <RNView style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {action}
    </RNView>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <RNView style={[styles.row, style]}>
      {children}
    </RNView>
  );
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
};

export function Button({ title, onPress, variant = 'primary', disabled, icon, style }: ButtonProps) {
  const theme = useTheme();
  const bg =
    variant === 'primary'
      ? theme.tint
      : variant === 'danger'
        ? theme.badSoft
        : variant === 'secondary'
          ? theme.tintSoft
          : 'transparent';
  const fg =
    variant === 'primary' ? theme.onTint : variant === 'danger' ? theme.bad : theme.tint;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
        variant === 'ghost' && styles.ghostButton,
        style,
      ]}>
      {icon ? <SymbolView name={symbolName(icon)} tintColor={fg} size={18} /> : null}
      <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  color,
}: {
  icon: IconName;
  onPress: () => void;
  label: string;
  color?: string;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, padding: 4 })}>
      <SymbolView name={symbolName(icon)} tintColor={color ?? theme.tint} size={24} />
    </Pressable>
  );
}

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string;
};

export function Field({ label, hint, error, style, ...inputProps }: FieldProps) {
  const theme = useTheme();
  return (
    <RNView style={styles.field}>
      <Text style={styles.fieldLabel} muted>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...inputProps}
        style={[
          styles.input,
          {
            backgroundColor: theme.cardMuted,
            borderColor: error ? theme.bad : theme.border,
            color: theme.text,
          },
          inputProps.multiline && styles.multiline,
          style,
        ]}
      />
      {error ? (
        <Text style={[styles.hint, { color: theme.bad }]}>{error}</Text>
      ) : hint ? (
        <Text style={styles.hint} muted>
          {hint}
        </Text>
      ) : null}
    </RNView>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.tint : theme.cardMuted,
          borderColor: selected ? theme.tint : theme.border,
          opacity: pressed ? 0.7 : 1,
        },
      ]}>
      <Text style={[styles.chipText, { color: selected ? theme.onTint : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <Card style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? (
        <Text muted style={styles.emptyBody}>
          {body}
        </Text>
      ) : null}
    </Card>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [
        styles.listItem,
        { backgroundColor: theme.card, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
      ]}>
      <RNView style={{ flex: 1 }}>
        <Text style={styles.listTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text muted style={styles.listSubtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </RNView>
      {right}
      {onPress ? (
        <SymbolView name={symbolName('chevron')} tintColor={theme.textSecondary} size={18} />
      ) : null}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screenContent: { padding: 16, gap: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10 },
  cardLifted: { zIndex: 1000, elevation: 12 },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
  },
  ghostButton: { paddingVertical: 6, paddingHorizontal: 8 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '500' },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  hint: { fontSize: 12 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 14, fontWeight: '500' },
  chipRow: { gap: 8, paddingVertical: 2 },
  emptyCard: { alignItems: 'center', paddingVertical: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '600' },
  emptyBody: { textAlign: 'center' },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  listTitle: { fontSize: 16, fontWeight: '600' },
  listSubtitle: { fontSize: 13, marginTop: 2 },
});
