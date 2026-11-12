import districtsRaw from '../data/districts.json';

export interface DistrictEntry {
  district: string;
  state: string;
}

const DISTRICTS: DistrictEntry[] = districtsRaw as DistrictEntry[];

/**
 * Prefix matches first (case-insensitive), then substring matches, capped at maxResults (default 10).
 */
export function searchDistricts(query: string, maxResults = 10): DistrictEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }

  const startsWith: DistrictEntry[] = [];
  const contains: DistrictEntry[] = [];

  for (const entry of DISTRICTS) {
    const lower = entry.district.toLowerCase();
    if (lower.startsWith(q)) {
      startsWith.push(entry);
    } else if (lower.includes(q)) {
      contains.push(entry);
    }
  }

  return [...startsWith, ...contains].slice(0, maxResults);
}

/**
 * If the typed district matches exactly one district name across all states, return its state.
 * If it matches multiple states (e.g. Aurangabad), return null so the user picks one explicitly.
 */
export function findUniqueStateForDistrict(districtName: string): string | null {
  const q = districtName.trim().toLowerCase();
  if (!q) return null;

  const exactMatches = DISTRICTS.filter((d) => d.district.toLowerCase() === q);
  if (exactMatches.length === 1) {
    return exactMatches[0].state;
  }
  return null;
}

export function getAllDistrictCount(): number {
  return DISTRICTS.length;
}

