import { useState } from 'react';

import type { DateFieldProps } from './DateField';
import { Field } from './ui';

import { isISODate } from '@/lib/analytics';

/** Web fallback: a text field validated as YYYY-MM-DD. */
export function DateField({ label, value, onChange }: DateFieldProps) {
  const [touched, setTouched] = useState(false);
  const invalid = touched && !isISODate(value);
  return (
    <Field
      label={label}
      value={value}
      onChangeText={(v) => {
        setTouched(true);
        onChange(v);
      }}
      placeholder="YYYY-MM-DD"
      error={invalid ? 'Use the format YYYY-MM-DD.' : undefined}
      autoCapitalize="none"
      autoCorrect={false}
    />
  );
}
