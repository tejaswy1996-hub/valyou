import type { Period, WalletCard } from './types.js';
import { cycleStartDayOf } from './timeline.js';

const CATEGORY_SYNONYMS: Record<string, string[]> = {
  groceries: ['grocery'],
  supermarket: ['grocery'],
  'utilities / telecom': ['utilities', 'telecom'],
  bills: ['utilities'],
  electricity: ['utilities'],
  mobile: ['telecom'],
  broadband: ['telecom'],
  restaurants: ['dining'],
  restaurant: ['dining'],
  cabs: ['local cabs'],
  flights: ['airlines', 'travel'],
  hotel: ['hotels'],
  train: ['railways'],
  trains: ['railways'],
  petrol: ['fuel'],
  wallet: ['wallet load'],
  'wallet load': ['wallet load'],
  medicine: ['pharmacies'],
  'financial institutions quasi cash': ['financial institutions quasi cash'],
};

/** Canonical category names: lowercase, spaces instead of underscores, synonyms expanded. */
export function normCategories(values: string[] | undefined): string[] {
  const out = new Set<string>();
  for (const v of values ?? []) {
    const n = v.toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
    for (const c of CATEGORY_SYNONYMS[n] ?? [n]) out.add(c);
  }
  return [...out];
}

const NETWORKS = ['Visa', 'Mastercard', 'RuPay', 'American Express', 'Diners Club'];

/** Networks from a wallet variant string such as "Visa + RuPay" or "Mastercard + American Express pair". */
export function walletNetworks(wc: WalletCard, catalogueNetworks: string[]): string[] {
  if (wc.networks?.length) return wc.networks;
  const v = (wc.variant ?? '').toLowerCase();
  const found = NETWORKS.filter((n) => v.includes(n.toLowerCase()) || (n === 'American Express' && /\bamex\b/.test(v)));
  if (found.length) return found;
  return catalogueNetworks.slice(0, 1);
}

// ---------- Periods (all in India time) ----------

const IST_OFFSET_MS = 5.5 * 3600 * 1000;

function ist(d: Date): { y: number; m: number; day: number } {
  const t = new Date(d.getTime() + IST_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, day: t.getUTCDate() };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function periodKey(period: Period, date: Date, wc?: WalletCard): string {
  const { y, m, day } = ist(date);
  switch (period) {
    case 'calendar_month':
      return `${y}-${pad(m)}`;
    case 'calendar_quarter':
      return `${y}-Q${Math.ceil(m / 3)}`;
    case 'statement_cycle': {
      const sd = cycleStartDayOf(wc);
      const { y: cy, m: cm } = cycleStart(y, m, day, sd);
      return `cycle-${cy}-${pad(cm)}-${pad(sd)}`;
    }
    case 'statement_quarter': {
      const { y: cy, m: cm } = cycleStart(y, m, day, cycleStartDayOf(wc));
      return `squarter-${cy}-Q${Math.ceil(cm / 3)}`;
    }
    case 'card_year': {
      const start = wc?.cardYearStartMonth ?? 1;
      return `cardyear-${m >= start ? y : y - 1}-${pad(start)}`;
    }
  }
}

function cycleStart(y: number, m: number, day: number, startDay: number) {
  if (day >= startDay) return { y, m };
  return m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
}

export function periodWord(period: Period): string {
  return {
    statement_cycle: 'this cycle',
    calendar_month: 'this month',
    statement_quarter: 'this quarter',
    calendar_quarter: 'this quarter',
    card_year: 'this card year',
  }[period];
}

export function inr(n: number): string {
  const abs = Math.abs(n);
  const v = abs >= 100 ? Math.round(abs) : Math.round(abs * 10) / 10;
  return `${n < 0 ? '-' : ''}₹${v.toLocaleString('en-IN')}`;
}

export function pct(n: number): string {
  return `${Math.round(n * 100) / 100}%`;
}

/** A date inside the period before the one `date` is in (for "spend last quarter unlocks this quarter"). */
export function previousPeriodDate(period: Period, date: Date): Date {
  const { y, m } = ist(date);
  const back = period === 'calendar_quarter' || period === 'statement_quarter' ? 3 : period === 'card_year' ? 12 : 1;
  let mm = m - back;
  let yy = y;
  while (mm < 1) {
    mm += 12;
    yy -= 1;
  }
  // Mid-month noon IST keeps statement-cycle maths stable.
  return new Date(Date.UTC(yy, mm - 1, 14, 6, 30));
}

/** Last calendar day (ISO) of the period `date` is in, for calendar periods. */
export function periodEndIso(period: Period, date: Date, wc?: WalletCard): string | undefined {
  const { y, m, day } = ist(date);
  const end = (yy: number, mm: number) => {
    while (mm > 12) { mm -= 12; yy += 1; }
    const d = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
    return `${yy}-${pad(mm)}-${pad(d)}`;
  };
  if (period === 'calendar_month') return end(y, m);
  if (period === 'calendar_quarter') return end(y, Math.ceil(m / 3) * 3);
  if (period === 'statement_cycle') {
    const sd = cycleStartDayOf(wc);
    const { y: cy, m: cm } = cycleStart(y, m, day, sd);
    if (sd === 1) return end(cy, cm);
    let ny = cy, nm = cm + 1;
    if (nm > 12) { nm = 1; ny += 1; }
    return `${ny}-${pad(nm)}-${pad(sd - 1)}`;
  }
  if (period === 'card_year') {
    const start = wc?.cardYearStartMonth ?? 1;
    const sy = m >= start ? y : y - 1;
    return end(sy, start + 11);
  }
  return undefined;
}
