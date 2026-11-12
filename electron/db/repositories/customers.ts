import { getDb } from '../connection';
import { customerUpsertSchema } from '../../lib/validators';

export interface CustomerRecord {
  id: number;
  name: string;
  phone: string;
  village: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface CustomerUpsertInput {
  name: string;
  phone: string;
  village?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

export function findCustomerByPhone(phone: string): CustomerRecord | undefined {
  const trimmed = phone.trim();
  if (!trimmed) return undefined;
  const db = getDb();
  return db
    .prepare('SELECT * FROM customers WHERE phone = ? ORDER BY id DESC LIMIT 1')
    .get(trimmed) as CustomerRecord | undefined;
}

export function upsertCustomer(rawInput: CustomerUpsertInput): CustomerRecord {
  const parsed = customerUpsertSchema.parse(rawInput);
  const db = getDb();
  const now = new Date().toISOString();

  const existing = findCustomerByPhone(parsed.phone);
  if (existing) {
    db.prepare(
      `
      UPDATE customers
      SET name = ?, village = ?, district = ?, state = ?, pincode = ?, updated_at = ?
      WHERE id = ?
      `
    ).run(
      parsed.name,
      parsed.village || null,
      parsed.district || null,
      parsed.state || null,
      parsed.pincode || null,
      now,
      existing.id
    );
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(existing.id) as CustomerRecord;
  }

  const info = db
    .prepare(
      `
      INSERT INTO customers (name, phone, village, district, state, pincode, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
    )
    .run(
      parsed.name,
      parsed.phone,
      parsed.village || null,
      parsed.district || null,
      parsed.state || null,
      parsed.pincode || null,
      now,
      now
    );

  return db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(info.lastInsertRowid)) as CustomerRecord;
}
