import { useEffect, useState } from 'react';

import { asBool, fromBool, readPreference, subscribePreferences, writePreference, type PreferenceKey } from '@/lib/preferences';

/** A boolean display preference kept on the device; every screen showing it stays in step. */
export function useBoolPreference(key: PreferenceKey, fallback: boolean): [boolean, (next: boolean) => void] {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    let cancelled = false;
    void readPreference(key, fromBool(fallback)).then((v) => {
      if (!cancelled) setValue(asBool(v));
    });
    const unsubscribe = subscribePreferences((k, v) => {
      if (k === key) setValue(asBool(v));
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [key, fallback]);
  return [value, (next) => void writePreference(key, fromBool(next))];
}
