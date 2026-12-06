import type Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_MOBILE_BRANDS = [
  'Realme',
  'Redmi',
  'Samsung',
  'Vivo',
  'Oppo',
  'OnePlus',
  'Apple',
  'Poco',
  'Motorola',
  'Infinix',
  'Tecno',
  'iQOO'
];

export function runMigrationsAndSeed(db: Database.Database, migrationsDir: string): number {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_version').all() as Array<{ version: number }>;
  const appliedVersions = new Set(appliedRows.map((row) => row.version));

  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }

  const migrationFiles = fs
    .readdirSync(migrationsDir)
    .filter((file) => /^\d+_.+\.sql$/i.test(file))
    .sort((a, b) => a.localeCompare(b));

  for (const file of migrationFiles) {
    const match = /^(\d+)_(.+)\.sql$/i.exec(file);
    if (!match) continue;
    const version = Number.parseInt(match[1], 10);
    if (appliedVersions.has(version)) continue;

    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    const applyTx = db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_version (version, name, applied_at) VALUES (?, ?, ?)').run(
        version,
        file,
        new Date().toISOString()
      );
    });
    applyTx();
  }

  seedInitialData(db);

  const latest = db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_version').get() as {
    version: number;
  };
  return latest.version;
}

function seedInitialData(db: Database.Database): void {
  const now = new Date().toISOString();

  const seedTx = db.transaction(() => {
    const insertCategory = db.prepare(`
      INSERT OR IGNORE INTO categories (name, type, has_brands, is_system, is_active, created_at, updated_at)
      VALUES (?, ?, ?, 1, 1, ?, ?)
    `);

    insertCategory.run('Mobile Phones', 'phone', 1, now, now);
    insertCategory.run('Chargers', 'accessory', 0, now, now);
    insertCategory.run('Other Products', 'other', 0, now, now);

    const mobileCategory = db
      .prepare('SELECT id FROM categories WHERE name = ?')
      .get('Mobile Phones') as { id: number } | undefined;

    if (mobileCategory) {
      const insertBrand = db.prepare(`
        INSERT OR IGNORE INTO brands (category_id, name, is_active, created_at, updated_at)
        VALUES (?, ?, 1, ?, ?)
      `);

      for (const brandName of DEFAULT_MOBILE_BRANDS) {
        insertBrand.run(mobileCategory.id, brandName, now, now);
      }
    }

    const insertSetting = db.prepare(`
      INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)
    `);
    insertSetting.run('shop_name', 'SHUBHAM MOBILE');
    insertSetting.run('shop_address', 'Bus Stand, Basopatti\nMadhubani, PIN Code 847225, India');
    insertSetting.run('shop_phone', '9934072665');
    insertSetting.run('shop_state', 'Bihar');
    insertSetting.run('gstin', '10BDSPP7152G1ZF');
    insertSetting.run('invoice_prefix', 'SM');
    insertSetting.run('default_tax_percent', '18');
    insertSetting.run('default_payment_mode', 'cash');
    insertSetting.run(
      'terms_text',
      'Goods Once Sold Will Not Be Taken Back.\nProducts under warranty will be covered from authorised service centre.\nThis is a computer generated bill signature is not required.'
    );
    insertSetting.run('bill_footer_note', 'Thankyou for shopping with\nSHUBHAM MOBILE!');
    insertSetting.run('logo_path', '');
    insertSetting.run('low_stock_default', '2');
  });

  seedTx();
}

