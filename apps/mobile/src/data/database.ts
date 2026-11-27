import type { SQLiteDatabase } from "expo-sqlite";

import { openDatabase } from "./db";

/**
 * One database handle for the whole app session.
 *
 * expo-sqlite serializes statements per connection. Opening a second handle
 * would create a second connection and let the feed read while an enrich write
 * is mid-transaction, so repositories share this promise instead.
 */
let databasePromise: Promise<SQLiteDatabase> | null = null;

export function getDatabase(): Promise<SQLiteDatabase> {
  if (databasePromise === null) {
    databasePromise = openDatabase().catch((cause: unknown) => {
      // A failed open (for example a failed migration) must be retryable; keeping
      // the rejected promise would make every later retry fail with the same error.
      databasePromise = null;
      throw cause;
    });
  }
  return databasePromise;
}
