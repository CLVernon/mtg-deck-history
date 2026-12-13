import { Pressable, StyleSheet, View } from 'react-native';

import { Text, useTheme } from './Themed';

function StepButton({
  label,
  delta,
  disabled,
  onPress,
}: {
  label: string;
  delta: number;
  disabled: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${delta > 0 ? 'Increase' : 'Decrease'} ${label}`}
      hitSlop={6}
      style={({ pressed }) => [
        styles.step,
        { backgroundColor: theme.cardMuted, borderColor: theme.border, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 },
      ]}>
      <Text style={styles.stepText}>{delta > 0 ? '+' : '−'}</Text>
    </Pressable>
  );
}

export function NumberStepper({
  label,
  value,
  onChange,
  min = 0,
  max = 99,
  accent,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  accent?: string;
}) {
  const theme = useTheme();
  const color = accent ?? theme.text;

  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.controls}>
        <StepButton label={label} delta={-1} disabled={value - 1 < min} onPress={() => onChange(value - 1)} />
        <Text style={[styles.value, { color }]} accessibilityLabel={`${label}: ${value}`}>
          {value}
        </Text>
        <StepButton label={label} delta={1} disabled={value + 1 > max} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontSize: 15, fontWeight: '500' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  step: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 22, lineHeight: 26, fontWeight: '500' },
  value: { fontSize: 24, fontWeight: '700', minWidth: 36, textAlign: 'center' },
});
