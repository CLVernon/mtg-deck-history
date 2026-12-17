/**
 * Display preferences kept on the device (the settings store: keychain on
 * native, localStorage on the web). Not synced: how a list is drawn is a
 * matter for each screen. Values are strings; booleans are '1' / '0'.
 */
import { settingsStore } from './settingsStore';

export const PREFERENCE_KEYS = {
  /** Draw each copy of a card as its own tile in the visual deck list. */
  visualEachCopy: 'pref:visual:each-copy',
  /** Show the name strip on tiles in the visual deck list. */
  visualNames: 'pref:visual:names',
} as const;

export type PreferenceKey = (typeof PREFERENCE_KEYS)[keyof typeof PREFERENCE_KEYS];

type Listener = (key: PreferenceKey, value: string) => void;
const listeners = new Set<Listener>();
const cache = new Map<PreferenceKey, string>();

export async function readPreference(key: PreferenceKey, fallback: string): Promise<string> {
  if (cache.has(key)) return cache.get(key)!;
  const stored = await settingsStore.get(key).catch(() => null);
  const value = stored ?? fallback;
  cache.set(key, value);
  return value;
}

export async function writePreference(key: PreferenceKey, value: string): Promise<void> {
  cache.set(key, value);
  for (const l of [...listeners]) l(key, value);
  await settingsStore.set(key, value).catch(() => undefined);
}

/** Tells every mounted `usePreference` about a change made elsewhere. */
export function subscribePreferences(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const asBool = (v: string) => v === '1';
export const fromBool = (b: boolean) => (b ? '1' : '0');
