// Stands in for expo-sqlite under Jest: the provider opens an in-memory
// database through tests/sqlite.ts and runs the app's migrations, so screens
// read and write a real schema.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { SQLiteDatabase } from 'expo-sqlite';

import { openTestDatabase, type TestDatabase } from '../../sqlite';

const Context = createContext<SQLiteDatabase | null>(null);

/** The database the last mounted provider opened, for assertions after a flow. */
export let currentDatabase: TestDatabase | null = null;

type Seed = (db: SQLiteDatabase) => Promise<void>;
let seed: Seed | null = null;

/** Rows to insert after the migrations and before any screen renders; cleared once used. */
export function seedNextDatabase(fn: Seed) {
  seed = fn;
}

export async function openDatabaseAsync(): Promise<SQLiteDatabase> {
  return openTestDatabase() as unknown as SQLiteDatabase;
}

export function SQLiteProvider({ children, onInit }: { children: ReactNode; onInit?: (db: SQLiteDatabase) => Promise<void>; databaseName?: string; useSuspense?: boolean }) {
  const [db, setDb] = useState<SQLiteDatabase | null>(null);
  useEffect(() => {
    const opened = openTestDatabase();
    currentDatabase = opened;
    const asApp = opened as unknown as SQLiteDatabase;
    const pending = seed;
    seed = null;
    (onInit ? onInit(asApp) : Promise.resolve())
      .then(() => (pending ? pending(asApp) : undefined))
      .then(() => setDb(asApp));
  }, [onInit]);
  if (!db) return null;
  return <Context.Provider value={db}>{children}</Context.Provider>;
}

export function useSQLiteContext(): SQLiteDatabase {
  const db = useContext(Context);
  if (!db) throw new Error('useSQLiteContext outside SQLiteProvider');
  return db;
}
