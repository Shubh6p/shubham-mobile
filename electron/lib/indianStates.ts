export const INDIAN_STATES = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal'
] as const;

export const GST_STATE_CODES: Record<string, { alpha: string; code: string }> = {
  'Jammu and Kashmir': { alpha: 'JK', code: '01' },
  'Himachal Pradesh': { alpha: 'HP', code: '02' },
  Punjab: { alpha: 'PB', code: '03' },
  Chandigarh: { alpha: 'CH', code: '04' },
  Uttarakhand: { alpha: 'UK', code: '05' },
  Haryana: { alpha: 'HR', code: '06' },
  Delhi: { alpha: 'DL', code: '07' },
  Rajasthan: { alpha: 'RJ', code: '08' },
  'Uttar Pradesh': { alpha: 'UP', code: '09' },
  Bihar: { alpha: 'BH', code: '10' },
  Sikkim: { alpha: 'SK', code: '11' },
  'Arunachal Pradesh': { alpha: 'AR', code: '12' },
  Nagaland: { alpha: 'NL', code: '13' },
  Manipur: { alpha: 'MN', code: '14' },
  Mizoram: { alpha: 'MZ', code: '15' },
  Tripura: { alpha: 'TR', code: '16' },
  Meghalaya: { alpha: 'ML', code: '17' },
  Assam: { alpha: 'AS', code: '18' },
  'West Bengal': { alpha: 'WB', code: '19' },
  Jharkhand: { alpha: 'JH', code: '20' },
  Odisha: { alpha: 'OR', code: '21' },
  Chhattisgarh: { alpha: 'CG', code: '22' },
  'Madhya Pradesh': { alpha: 'MP', code: '23' },
  Gujarat: { alpha: 'GJ', code: '24' },
  'Dadra and Nagar Haveli and Daman and Diu': { alpha: 'DD', code: '26' },
  Maharashtra: { alpha: 'MH', code: '27' },
  Karnataka: { alpha: 'KA', code: '29' },
  Goa: { alpha: 'GA', code: '30' },
  Lakshadweep: { alpha: 'LD', code: '31' },
  Kerala: { alpha: 'KL', code: '32' },
  'Tamil Nadu': { alpha: 'TN', code: '33' },
  Puducherry: { alpha: 'PY', code: '34' },
  'Andaman and Nicobar Islands': { alpha: 'AN', code: '35' },
  Telangana: { alpha: 'TS', code: '36' },
  'Andhra Pradesh': { alpha: 'AD', code: '37' },
  Ladakh: { alpha: 'LA', code: '38' }
};

export function formatPlaceOfSupply(stateName?: string | null): string {
  const clean = (stateName ?? '').trim();
  if (!clean) return '—';
  const entry = GST_STATE_CODES[clean];
  return entry ? `${clean} (${entry.alpha} - ${entry.code})` : clean;
}

export function formatPlaceOfSupplyShort(stateName?: string | null): string {
  const clean = (stateName ?? '').trim();
  if (!clean) return '—';
  const entry = GST_STATE_CODES[clean];
  return entry ? `${entry.alpha} (${entry.code})` : clean;
}


