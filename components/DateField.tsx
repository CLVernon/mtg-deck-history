import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Text, useTheme } from './Themed';
import { useColorScheme } from './useColorScheme';

import { isISODate, todayISODate } from '@/lib/analytics';

export type DateFieldProps = {
  label: string;
  /** YYYY-MM-DD */
  value: string;
  onChange: (value: string) => void;
};

function toDate(value: string): Date {
  if (!isISODate(value)) return new Date();
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatLong(value: string): string {
  if (!isISODate(value)) return value;
  return toDate(value).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Native date picker. Android opens the system dialog on tap; iOS shows the
 * compact inline picker. Web gets a plain text input (see DateField.web.tsx).
 */
export function DateField({ label, value, onChange }: DateFieldProps) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const [iosOpen, setIosOpen] = useState(false);
  const date = toDate(value);

  const openAndroid = () => {
    DateTimePickerAndroid.open({
      value: date,
      mode: 'date',
      maximumDate: new Date(),
      onChange: (event, picked) => {
        if (event.type === 'set' && picked) onChange(todayISODate(picked));
      },
    });
  };

  return (
    <View style={styles.field}>
      <Text style={styles.label} muted>
        {label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${formatLong(value)}`}
        onPress={Platform.OS === 'android' ? openAndroid : () => setIosOpen((o) => !o)}
        style={({ pressed }) => [
          styles.input,
          { backgroundColor: theme.cardMuted, borderColor: theme.border, opacity: pressed ? 0.7 : 1 },
        ]}>
        <Text style={styles.value}>{formatLong(value)}</Text>
        <Text muted style={styles.hint}>
          {value}
        </Text>
      </Pressable>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={date}
          mode="date"
          display="inline"
          maximumDate={new Date()}
          accentColor={theme.tint}
          themeVariant={scheme}
          onChange={(event, picked) => {
            if (picked) onChange(todayISODate(picked));
            if (event.type === 'set') setIosOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 13, fontWeight: '500' },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  value: { fontSize: 16 },
  hint: { fontSize: 12 },
});
