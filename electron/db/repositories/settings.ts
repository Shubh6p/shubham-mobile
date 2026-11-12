import { getDb } from '../connection';

export function getAllSettings(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string | null }>;
  const result: Record<string, string> = {};
  for (const row of rows) {
    result[row.key] = row.value ?? '';
  }
  return result;
}

