// Renders the real app (every screen under app/) at a URL, on a database the
// test seeds first. Everything else in the UI tests goes through the public
// Testing Library API so a test reads like what the user does.
import type { SQLiteDatabase } from 'expo-sqlite';
import { renderRouter, screen, userEvent } from 'expo-router/testing-library';

import { currentDatabase, seedNextDatabase } from './mocks/expo-sqlite';
import type { TestDatabase } from '../sqlite';

export { screen, userEvent };
export { act, fireEvent, waitFor, within } from 'expo-router/testing-library';

export type Seed = (db: SQLiteDatabase) => Promise<void>;

/** Opens the app at `url` on a fresh database, after `seed` has inserted its rows. */
export async function openApp(url: string, seed?: Seed) {
  if (seed) seedNextDatabase(seed);
  const result = await renderRouter('app', { initialUrl: url });
  return { ...result, user: userEvent.setup() };
}

/** The database the open app is using. */
export function database(): TestDatabase {
  if (!currentDatabase) throw new Error('openApp first');
  return currentDatabase;
}

/** Sets the window size the app sees: 390 is a phone, 1440 a desktop. */
export function setWindowWidth(width: number) {
  const { Dimensions } = require('react-native');
  const base = Dimensions.get('window');
  jest.spyOn(Dimensions, 'get').mockImplementation(() => ({ ...base, width, height: 900 }));
}
