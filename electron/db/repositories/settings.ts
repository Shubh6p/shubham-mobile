import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../connection';
import { settingsUpdateSchema } from '../../lib/validators';

export type ShopSettingsMap = Record<string, string>;

export interface SettingsUpdateInput {
  shop_name: string;
  shop_address: string;
  shop_phone: string;
  shop_state: string;
  gstin: string;
  invoice_prefix: string;
  default_tax_percent: string | number;
  default_payment_mode: 'cash' | 'upi' | 'card' | 'mixed';
  low_stock_default: string | number;
  terms_text?: string;
  bill_footer_note?: string;
}

export function getAllSettings(): ShopSettingsMap {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string | null }>;
  const result: ShopSettingsMap = {};
  for (const row of rows) {
    result[row.key] = row.value ?? '';
  }
  return result;
}

export function saveSettings(rawInput: SettingsUpdateInput): ShopSettingsMap {
  const parsed = settingsUpdateSchema.parse(rawInput);
  const db = getDb();

  const upsert = db.prepare(`
    INSERT INTO settings (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);

  const tx = db.transaction(() => {
    for (const [key, value] of Object.entries(parsed)) {
      upsert.run(key, value);
    }
  });
  tx();

  return getAllSettings();
}

export function saveShopLogoFile(sourceFilePath: string, userDataDir: string): string {
  const ext = path.extname(sourceFilePath).toLowerCase();
  const allowed = new Set(['.png', '.jpg', '.jpeg', '.webp']);
  if (!allowed.has(ext)) {
    throw new Error('Logo must be a PNG, JPG, or WebP image.');
  }

  const logosDir = path.join(userDataDir, 'logos');
  fs.mkdirSync(logosDir, { recursive: true });
  const targetPath = path.join(logosDir, `shop-logo${ext}`);

  // Remove previous logo variants so only the active one remains
  for (const oldExt of allowed) {
    const candidate = path.join(logosDir, `shop-logo${oldExt}`);
    if (fs.existsSync(candidate) && candidate !== targetPath) {
      fs.unlinkSync(candidate);
    }
  }

  fs.copyFileSync(sourceFilePath, targetPath);

  const db = getDb();
  db.prepare(
    `
    INSERT INTO settings (key, value)
    VALUES ('logo_path', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `
  ).run(targetPath);

  return targetPath;
}

export function clearShopLogo(): void {
  const db = getDb();
  const current = db.prepare("SELECT value FROM settings WHERE key = 'logo_path'").get() as
    | { value: string | null }
    | undefined;

  if (current?.value && fs.existsSync(current.value)) {
    try {
      fs.unlinkSync(current.value);
    } catch {
      // Ignore file unlink failure if already missing/locked
    }
  }

  db.prepare(
    `
    INSERT INTO settings (key, value)
    VALUES ('logo_path', '')
    ON CONFLICT(key) DO UPDATE SET value = ''
    `
  ).run();
}

export function getShopLogoDataUrl(): string | null {
  const db = getDb();
  const row = db.prepare("SELECT value FROM settings WHERE key = 'logo_path'").get() as
    | { value: string | null }
    | undefined;

  const logoPath = row?.value?.trim();
  if (!logoPath || !fs.existsSync(logoPath)) {
    return null;
  }

  const ext = path.extname(logoPath).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  const base64 = fs.readFileSync(logoPath).toString('base64');
  return `data:${mime};base64,${base64}`;
}
