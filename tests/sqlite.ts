import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * The part of expo-sqlite's `SQLiteDatabase` that the app uses, backed by
 * Node's built-in SQLite so tests can run real migrations and queries
 * without a device. Pass the result anywhere a `SQLiteDatabase` is expected.
 */
export type TestDatabase = Pick<SQLiteDatabase, 'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync' | 'withTransactionAsync' | 'closeAsync'> & {
  /** The underlying connection, for assertions that bypass the app. */
  raw: DatabaseSync;
};

type Params = (SQLInputValue | boolean | undefined)[];

/** expo-sqlite accepts `(sql, ...params)` and `(sql, [params])`; Node wants plain values. */
function bind(params: Params | [Params]): SQLInputValue[] {
  const flat = params.length === 1 && Array.isArray(params[0]) ? params[0] : (params as Params);
  return flat.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

export function openTestDatabase(): TestDatabase {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  let depth = 0;
  const db: TestDatabase = {
    raw,
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, ...params) {
      const r = raw.prepare(sql).run(...bind(params as Params));
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async getAllAsync(sql, ...params) {
      return raw.prepare(sql).all(...bind(params as Params)) as never;
    },
    async getFirstAsync(sql, ...params) {
      return (raw.prepare(sql).get(...bind(params as Params)) ?? null) as never;
    },
    async withTransactionAsync(task) {
      if (depth++ === 0) raw.exec('BEGIN');
      try {
        await task();
        if (--depth === 0) raw.exec('COMMIT');
      } catch (e) {
        if (--depth === 0) raw.exec('ROLLBACK');
        throw e;
      }
    },
    async closeAsync() {
      raw.close();
    },
  };
  return db;
}

/** A database on which the app's migrations have run. */
export async function openMigratedDatabase(): Promise<TestDatabase> {
  const { migrateDatabase } = await import('../lib/db');
  const db = openTestDatabase();
  await migrateDatabase(db as unknown as SQLiteDatabase);
  return db;
}
