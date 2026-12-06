import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDatabase, openDatabase } from '../electron/db/connection';
import { runMigrationsAndSeed } from '../electron/db/migrator';
import { findCustomerByPhone, upsertCustomer } from '../electron/db/repositories/customers';
import { INDIAN_STATES } from '../electron/lib/indianStates';
import districtsData from '../src/data/districts.json';
import {
  findUniqueStateForDistrict,
  getAllDistrictCount,
  searchDistricts,
} from '../src/lib/districts';
import { amountInWords, calculateBillSummary } from '../src/lib/gst';

describe('Phase 4 Sleek Bill: Districts, GST Summary, and Customer Repository', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    closeDatabase();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  function setupTestDb() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-app-billing-'));
    tempDirs.push(tmpDir);
    const dbPath = path.join(tmpDir, 'shop.db');
    const db = openDatabase(dbPath);
    const migrationsDir = path.resolve(__dirname, '..', 'electron', 'db', 'migrations');
    runMigrationsAndSeed(db, migrationsDir);
    return db;
  }

  it('covers all 36 states/UTs in districts.json and prioritizes prefix matches', () => {
    expect(getAllDistrictCount()).toBe(districtsData.length);
    expect(getAllDistrictCount()).toBeGreaterThan(700);

    const statesInDataset = new Set(districtsData.map((entry) => entry.state));
    for (const state of INDIAN_STATES) {
      expect(statesInDataset.has(state)).toBe(true);
    }

    const madhMatches = searchDistricts('madh', 10);
    expect(madhMatches.length).toBeGreaterThan(0);
    expect(madhMatches.length).toBeLessThanOrEqual(10);
    expect(madhMatches.some((m) => m.district === 'Madhepura' && m.state === 'Bihar')).toBe(true);
    expect(madhMatches.some((m) => m.district === 'Madhubani' && m.state === 'Bihar')).toBe(true);

    // Every prefix match must appear before any non-prefix contains match
    const firstNonPrefixIdx = madhMatches.findIndex(
      (m) => !m.district.toLowerCase().startsWith('madh'),
    );
    if (firstNonPrefixIdx !== -1) {
      const laterPrefixIdx = madhMatches
        .slice(firstNonPrefixIdx)
        .findIndex((m) => m.district.toLowerCase().startsWith('madh'));
      expect(laterPrefixIdx).toBe(-1);
    }

    expect(findUniqueStateForDistrict('Madhubani')).toBe('Bihar');
    // Aurangabad exists in both Bihar and Maharashtra, so it must not auto-resolve uniquely
    expect(findUniqueStateForDistrict('Aurangabad')).toBeNull();
  });

  it('calculates intra-state, inter-state, mixed-rate GST summaries, round-off, and Indian words', () => {
    const intra = calculateBillSummary({
      lines: [{ unitPricePaise: 2000000, quantity: 1, taxPercent: 18 }],
      shopState: 'Bihar',
      customerState: 'Bihar',
    });

    expect(intra.isInterState).toBe(false);
    expect(intra.subtotalTaxablePaise).toBe(1694914);
    expect(intra.totalCgstPaise).toBe(152543);
    expect(intra.totalSgstPaise).toBe(152543);
    expect(intra.totalCgstPaise).toBe(intra.totalSgstPaise);
    expect(intra.totalIgstPaise).toBe(0);
    expect(intra.roundOffPaise).toBe(0);
    expect(intra.grandTotalPaise).toBe(2000000);
    expect(intra.rateBreakdown).toEqual([
      {
        taxPercent: 18,
        taxableValuePaise: 1694914,
        cgstPaise: 152543,
        sgstPaise: 152543,
        igstPaise: 0,
        totalTaxPaise: 305086,
      },
    ]);

    const inter = calculateBillSummary({
      lines: [{ unitPricePaise: 2000000, quantity: 1, taxPercent: 18 }],
      shopState: 'Bihar',
      customerState: 'Jharkhand',
    });

    expect(inter.isInterState).toBe(true);
    expect(inter.subtotalTaxablePaise).toBe(1694915);
    expect(inter.totalCgstPaise).toBe(0);
    expect(inter.totalSgstPaise).toBe(0);
    expect(inter.totalIgstPaise).toBe(305085);
    expect(inter.roundOffPaise).toBe(0);
    expect(inter.grandTotalPaise).toBe(2000000);

    const mixedAndRounded = calculateBillSummary({
      lines: [
        { unitPricePaise: 100040, quantity: 1, taxPercent: 18 },
        { unitPricePaise: 50020, quantity: 2, taxPercent: 5 },
      ],
      shopState: 'Bihar',
      customerState: 'Bihar',
    });

    // Exact line totals: 100040 + 100040 = 200080 paise (Rs 2000.80) -> rounds up by +20 paise to Rs 2001.00
    expect(mixedAndRounded.roundOffPaise).toBe(20);
    expect(mixedAndRounded.grandTotalPaise).toBe(200100);
    expect(mixedAndRounded.rateBreakdown.map((b) => b.taxPercent)).toEqual([5, 18]);

    expect(amountInWords(2000000)).toBe('₹ Twenty Thousand Only');
    expect(amountInWords(12543200)).toBe(
      '₹ One Lakh Twenty Five Thousand Four Hundred Thirty Two Only',
    );
    expect(amountInWords(12543250)).toBe(
      '₹ One Lakh Twenty Five Thousand Four Hundred Thirty Two and Fifty Paise Only',
    );
  });

  it('creates, finds, and updates customers by phone without duplicating and rejects invalid input', () => {
    setupTestDb();

    const created = upsertCustomer({
      name: '  Rahul Kumar  ',
      phone: '9876543210',
      village: 'Basopatti',
      district: 'Madhubani',
      state: 'Bihar',
      pincode: '847225',
    });

    expect(created.name).toBe('Rahul Kumar');
    expect(created.phone).toBe('9876543210');
    expect(created.district).toBe('Madhubani');
    expect(created.state).toBe('Bihar');
    expect(created.pincode).toBe('847225');

    const found = findCustomerByPhone('9876543210');
    expect(found?.id).toBe(created.id);
    expect(found?.village).toBe('Basopatti');

    const updated = upsertCustomer({
      name: 'Rahul K.',
      phone: '9876543210',
      village: 'Jainagar',
      district: 'Madhubani',
      state: 'Bihar',
      pincode: '847226',
    });

    expect(updated.id).toBe(created.id);
    expect(updated.name).toBe('Rahul K.');
    expect(updated.village).toBe('Jainagar');
    expect(updated.pincode).toBe('847226');

    expect(() =>
      upsertCustomer({
        name: 'Bad Phone',
        phone: '1234567890',
      }),
    ).toThrow();

    expect(() =>
      upsertCustomer({
        name: 'Bad Pin',
        phone: '9876543211',
        pincode: '012345',
      }),
    ).toThrow();
  });
});
