import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  View as RNView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { symbolName, type IconName } from './icons';
import { OverlayLayer, OverlayProvider, useOverlayLayer } from './Overlay';
import { SYNC_BANNER_CLEARANCE, SyncBanner, useSyncBannerVisible } from './SyncBanner';
import { Text, useTheme } from './Themed';

import { useBreakpoint } from '@/hooks/useBreakpoint';
import { columnsFor } from '@/lib/layout';
import { clampPage, pageCount, pageLabel } from '@/lib/paging';

/** Pressable passes `hovered` on web; the core types only know `pressed`. */
type PressState = PressableStateCallbackType & { hovered?: boolean };

/** Opacity and lift for anything tappable: a little feedback on hover, more on press. */
export function pressFeedback(state: PressableStateCallbackType): ViewStyle {
  const { pressed, hovered } = state as PressState;
  return {
    opacity: pressed ? 0.75 : 1,
    transform: [{ scale: pressed ? 0.985 : hovered ? 1.01 : 1 }],
  };
}

const CONTENT_WIDTH = { narrow: 680, default: 1120, wide: 1360 } as const;

/**
 * The scrolling page container. Content sits in a centred column whose width
 * is capped, so a desktop window shows a comfortable reading width and the
 * extra space goes to the grids and panes inside rather than stretching
 * every row across the screen.
 */
export function Screen({
  children,
  scroll = true,
  width = 'default',
}: {
  children: ReactNode;
  scroll?: boolean;
  /** `narrow` for forms, `wide` for dashboards. */
  width?: keyof typeof CONTENT_WIDTH;
}) {
  const theme = useTheme();
  const bp = useBreakpoint();
  const padding = bp.wide ? 32 : bp.medium ? 24 : 16;
  const gap = bp.compact ? 16 : 20;
  // The sync pill floats over the bottom edge; leave room so the last control stays tappable.
  const paddingBottom = padding + (useSyncBannerVisible() ? SYNC_BANNER_CLEARANCE : 0);
  const overlay = useOverlayLayer();
  const content = scroll ? (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={[styles.screenContent, { padding, paddingBottom }]}
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior="automatic"
      // Only while something floats: anchored overlays follow the content as it scrolls.
      onScroll={overlay.active ? overlay.bump : undefined}
      scrollEventThrottle={16}>
      <RNView style={[styles.column, { maxWidth: CONTENT_WIDTH[width], gap }]}>{children}</RNView>
    </ScrollView>
  ) : (
    <>{children}</>
  );
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}>
      <OverlayProvider api={overlay.api} tick={overlay.tick}>
        {content}
        <SyncBanner />
        <OverlayLayer hostRef={overlay.hostRef} overlays={overlay.overlays} onLayout={overlay.bump} />
      </OverlayProvider>
    </KeyboardAvoidingView>
  );
}

/**
 * A page title with optional subtitle and actions. Shown on wide screens,
 * where the tab navigator's own header is hidden in favour of the side rail;
 * on phones the native header already carries the title.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  always = false,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Render at every size, not only on wide screens. */
  always?: boolean;
}) {
  const bp = useBreakpoint();
  if (!bp.wide && !always) return null;
  return (
    <RNView style={styles.pageHeader}>
      <RNView style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.pageTitle, bp.wide && styles.pageTitleWide]}>{title}</Text>
        {subtitle ? (
          <Text muted style={styles.pageSubtitle}>
            {subtitle}
          </Text>
        ) : null}
      </RNView>
      {actions ? <RNView style={styles.pageActions}>{actions}</RNView> : null}
    </RNView>
  );
}

/**
 * A responsive grid: as many columns of at least `min` points as fit the
 * measured width. Children are laid out in reading order.
 */
export function Grid({
  children,
  min = 280,
  gap = 12,
  style,
}: {
  children: ReactNode;
  min?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const bp = useBreakpoint();
  const [measured, setMeasured] = useState<number | null>(null);
  const guess = bp.wide ? 3 : bp.medium ? 2 : 1;
  const columns = measured === null ? guess : columnsFor(measured, min, gap);
  const onLayout = useCallback((e: LayoutChangeEvent) => setMeasured(e.nativeEvent.layout.width), []);
  const items = Array.isArray(children) ? children : [children];
  return (
    <RNView onLayout={onLayout} style={[styles.grid, { marginHorizontal: -gap / 2, rowGap: gap }, style]}>
      {items.map((child, i) => (
        <RNView key={i} style={[styles.gridCell, { width: `${100 / columns}%`, paddingHorizontal: gap / 2 }]}>
          {child}
        </RNView>
      ))}
    </RNView>
  );
}

/**
 * Two panes side by side on wide screens, stacked on phones: a main column
 * and a narrower sidebar. Either slot can be omitted.
 */
export function Split({
  main,
  side,
  sideWidth = 360,
  gap = 24,
}: {
  main: ReactNode;
  side?: ReactNode;
  sideWidth?: number;
  gap?: number;
}) {
  const bp = useBreakpoint();
  if (!bp.wide || !side) {
    return (
      <>
        {main}
        {side}
      </>
    );
  }
  return (
    <RNView style={[styles.split, { gap }]}>
      <RNView style={[styles.splitMain, { gap: 20 }]}>{main}</RNView>
      <RNView style={{ width: sideWidth, gap: 20 }}>{side}</RNView>
    </RNView>
  );
}

/** Previous / next controls with a "1–10 of 42" label; hidden when everything fits on one page. */
export function Pager({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = pageCount(total, pageSize);
  if (pages <= 1) return null;
  const current = clampPage(page, total, pageSize);
  return (
    <RNView style={styles.pager}>
      <Button title="Previous" variant="secondary" disabled={current === 0} onPress={() => onChange(current - 1)} />
      <Text muted style={styles.pagerLabel}>
        {pageLabel(current, total, pageSize)}
      </Text>
      <Button title="Next" variant="secondary" disabled={current >= pages - 1} onPress={() => onChange(current + 1)} />
    </RNView>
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

export function Card({
  children,
  style,
  title,
  action,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Optional heading inside the card. */
  title?: string;
  /** Rendered to the right of the title. */
  action?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <RNView style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border, boxShadow: theme.shadow }, style]}>
      {title ? (
        <RNView style={styles.cardHeader}>
          <Text style={styles.cardTitle}>{title}</Text>
          {action}
        </RNView>
      ) : null}
      {children}
    </RNView>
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
  return <RNView style={[styles.row, style]}>{children}</RNView>;
}

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  disabled?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  /** Fixed colours for use on a coloured hero: `light` is a white button, `glass` a translucent one. */
  tone?: 'light' | 'glass';
  /** Text colour for `tone="light"`. */
  toneColor?: string;
};

export function Button({ title, onPress, variant = 'primary', disabled, icon, style, tone, toneColor }: ButtonProps) {
  const theme = useTheme();
  let bg =
    variant === 'primary'
      ? theme.tint
      : variant === 'danger'
        ? theme.badSoft
        : variant === 'secondary'
          ? theme.tintSoft
          : 'transparent';
  let fg = variant === 'primary' ? theme.onTint : variant === 'danger' ? theme.bad : theme.tint;
  if (tone === 'light') {
    bg = '#ffffff';
    fg = toneColor ?? theme.tint;
  } else if (tone === 'glass') {
    bg = 'rgba(255,255,255,0.18)';
    fg = '#ffffff';
  }
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={(state) => [
        styles.button,
        { backgroundColor: bg },
        variant === 'ghost' && styles.ghostButton,
        pressFeedback(state),
        disabled && { opacity: 0.5 },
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
  label?: string;
  hint?: string;
  error?: string;
};

export function Field({ label, hint, error, style, ...inputProps }: FieldProps) {
  const theme = useTheme();
  const [focused, setFocused] = useState(false);
  return (
    <RNView style={styles.field}>
      {label ? (
        <Text style={styles.fieldLabel} muted>
          {label}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={theme.textSecondary}
        {...inputProps}
        onFocus={(e) => {
          setFocused(true);
          inputProps.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          inputProps.onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            backgroundColor: theme.cardMuted,
            borderColor: error ? theme.bad : focused ? theme.tint : theme.border,
            color: theme.text,
          },
          focused && styles.inputFocused,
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

/** A labelled checkbox: a box that fills with a tick, the label beside it. */
export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (next: boolean) => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => onChange(!checked)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      aria-checked={checked}
      accessibilityLabel={label}
      style={(state) => [styles.checkbox, pressFeedback(state)]}>
      <RNView style={[styles.checkboxBox, { borderColor: checked ? theme.tint : theme.border, backgroundColor: checked ? theme.tint : theme.card }]}>
        {checked ? <Text style={[styles.checkboxTick, { color: theme.onTint }]}>✓</Text> : null}
      </RNView>
      <Text style={styles.checkboxLabel}>{label}</Text>
    </Pressable>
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
      style={(state) => [
        styles.chip,
        {
          backgroundColor: selected ? theme.tint : theme.cardMuted,
          borderColor: selected ? theme.tint : theme.border,
        },
        pressFeedback(state),
      ]}>
      <Text style={[styles.chipText, { color: selected ? theme.onTint : theme.text }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * A row of chips that scrolls sideways. On the web the mouse wheel scrolls
 * it too (a wheel over a row that can still move goes sideways; at either
 * end the page scrolls as usual) and the scrollbar shows, since a mouse
 * cannot drag the row the way a finger can.
 */
export function ChipRow({ children }: { children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = (ref.current as unknown as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.();
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      const max = node.scrollWidth - node.clientWidth;
      if (max <= 0) return;
      const next = Math.max(0, Math.min(max, node.scrollLeft + e.deltaY));
      if (next === node.scrollLeft) return;
      node.scrollLeft = next;
      e.preventDefault();
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={Platform.OS === 'web'} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

/** A small label pill: format, archetype, "Current" and the like. */
export function Tag({ label, color, background }: { label: string; color?: string; background?: string }) {
  const theme = useTheme();
  return (
    <RNView style={[styles.tag, { backgroundColor: background ?? theme.cardMuted }]}>
      <Text style={[styles.tagText, { color: color ?? theme.textSecondary }]}>{label}</Text>
    </RNView>
  );
}

export function EmptyState({ title, body, icon, action }: { title: string; body?: string; icon?: IconName; action?: ReactNode }) {
  const theme = useTheme();
  return (
    <Card style={styles.emptyCard}>
      {icon ? (
        <RNView style={[styles.emptyIcon, { backgroundColor: theme.tintSoft }]}>
          <SymbolView name={symbolName(icon)} tintColor={theme.tint} size={26} />
        </RNView>
      ) : null}
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? (
        <Text muted style={styles.emptyBody}>
          {body}
        </Text>
      ) : null}
      {action}
    </Card>
  );
}

export function ListItem({
  title,
  subtitle,
  right,
  onPress,
  leading,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** Something before the text: an avatar, a dot, an icon. */
  leading?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={(state) => [
        styles.listItem,
        { backgroundColor: theme.card, borderColor: theme.border, boxShadow: theme.shadow },
        onPress ? pressFeedback(state) : null,
      ]}>
      {leading}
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
  screenContent: { paddingBottom: 48, flexGrow: 1 },
  column: { width: '100%', alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pagerLabel: { fontSize: 13, fontWeight: '500' },
  pageHeader: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, marginBottom: 4 },
  pageTitle: { fontSize: 26, fontWeight: '700', letterSpacing: -0.3 },
  pageTitleWide: { fontSize: 32 },
  pageSubtitle: { fontSize: 15 },
  pageActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch' },
  gridCell: { flexDirection: 'column' },
  split: { flexDirection: 'row', alignItems: 'flex-start' },
  splitMain: { flex: 1, minWidth: 0 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 16, gap: 10 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '600' },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  ghostButton: { paddingVertical: 6, paddingHorizontal: 8 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '500' },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
  },
  inputFocused: { borderWidth: 1 },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
  hint: { fontSize: 12 },
  checkbox: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  checkboxBox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  checkboxTick: { fontSize: 13, fontWeight: '700', lineHeight: 16 },
  checkboxLabel: { fontSize: 14 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  chipText: { fontSize: 14, fontWeight: '500' },
  chipRow: { gap: 8, paddingVertical: 2, paddingBottom: Platform.OS === 'web' ? 6 : 2 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, alignSelf: 'flex-start' },
  tagText: { fontSize: 12, fontWeight: '600' },
  emptyCard: { alignItems: 'center', paddingVertical: 28, gap: 8 },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 17, fontWeight: '600' },
  emptyBody: { textAlign: 'center', maxWidth: 420 },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    gap: 10,
  },
  listTitle: { fontSize: 16, fontWeight: '600' },
  listSubtitle: { fontSize: 13, marginTop: 2 },
});
