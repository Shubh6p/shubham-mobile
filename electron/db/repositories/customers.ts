import { getDb } from '../connection';

export interface CustomerRecord {
  id: number;
  name: string;
  phone: string;
  village: string | null;
  district: string | null;
  state: string | null;
  pincode: string | null;
}

export function findCustomerByPhone(phone: string): CustomerRecord | undefined {
  const db = getDb();
  return db.prepare('SELECT * FROM customers WHERE phone = ?').get(phone) as CustomerRecord | undefined;
}

