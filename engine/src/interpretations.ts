// How the engine reads catalogue fields that are free text, plus the few facts the
// catalogue does not carry yet (forex markup, fuel surcharge waivers, card fees).
// Every entry here is a stop-gap: each is listed in DATA_GAPS so the catalogue can absorb it.

import type { CatalogueCard, CatalogueRule, Period, CapUnit } from './types.js';

export interface RulePatch {
  /** Networks the rule is limited to. */
  networks?: string[];
  /** Rule adds on top of the main rule instead of replacing it. */
  stack?: boolean;
  /** Replace the rule's rate (effective %, and points per ₹ for points caps). */
  effectivePct?: number;
  /** Effective % per network, when the card earns differently on each. */
  effectivePctByNetwork?: Record<string, number>;
  cap?: { amount: number; unit: CapUnit; period: Period };
  note: string;
}

// Patches for rules whose catalogue text needs reading a certain way. Empty since catalogue
// 0.2 added applies_to.networks, stacks and the Scapia bills cap; kept for future fixes.
export const RULE_PATCHES: Record<string, RulePatch> = {};

/** Networks a rule is limited to, from a patch or from a label like "Everyday spends (Visa card)". */
export function ruleNetworks(rule: CatalogueRule): string[] | undefined {
  if (rule.applies_to.networks?.length) return rule.applies_to.networks;
  const p = RULE_PATCHES[rule.rule_id];
  if (p?.networks) return p.networks;
  const m = rule.label?.match(/\((Visa|Mastercard|RuPay|American Express|Diners Club)(?: card)?\)/i);
  return m ? [m[1]] : undefined;
}

// ---------- Forex markup ----------

export const GST = 0.18;
export const DEFAULT_FOREX_MARKUP_PCT = 3.5;

/** Known markups for cards whose catalogue entry does not state one. */
const FOREX_FALLBACK: Record<string, number> = {};

export function forexMarkup(card: CatalogueCard): { pct: number; assumed: boolean } {
  const f = card.fees as { forex_markup_pct?: number | null };
  if (typeof f.forex_markup_pct === 'number') return { pct: f.forex_markup_pct, assumed: false };
  const texts = [...(card.notes ?? []), ...(card.flags ?? []), ...card.rules.map((r) => r.conditions ?? '')];
  for (const t of texts) {
    if (/zero forex markup|0% forex markup/i.test(t)) return { pct: 0, assumed: false };
    const m =
      t.match(/forex(?: markup)?:?\s*(\d+(?:\.\d+)?)%/i) ?? t.match(/(\d+(?:\.\d+)?)%\s*forex markup/i);
    if (m) return { pct: parseFloat(m[1]), assumed: false };
  }
  if (card.id in FOREX_FALLBACK) return { pct: FOREX_FALLBACK[card.id], assumed: true };
  return { pct: DEFAULT_FOREX_MARKUP_PCT, assumed: true };
}

// ---------- Fuel surcharge ----------

export const FUEL_SURCHARGE_PCT = 1;

export interface FuelWaiver {
  minInr: number;
  maxInr: number;
  capInr: number;
  period: Period;
  cardRailOnly: boolean;
  source: string;
}

const FUEL_WAIVER_FALLBACK: Record<string, FuelWaiver> = {};

interface CatalogueFuelWaiver {
  min_txn_inr?: number | null;
  max_txn_inr?: number | null;
  cap_inr?: number | null;
  period?: Period | null;
  works_on_upi?: boolean | null;
}

export function fuelWaiver(card: CatalogueCard): FuelWaiver | undefined {
  const fees = card.fees as { fuel_surcharge_waiver?: CatalogueFuelWaiver | null };
  if ('fuel_surcharge_waiver' in fees) {
    const w = fees.fuel_surcharge_waiver;
    if (!w) return undefined;
    return {
      minInr: w.min_txn_inr ?? 0,
      maxInr: w.max_txn_inr ?? Infinity,
      capInr: w.cap_inr ?? Infinity,
      period: w.period ?? 'statement_cycle',
      cardRailOnly: w.works_on_upi !== true,
      source: 'catalogue fees.fuel_surcharge_waiver',
    };
  }
  for (const t of card.notes ?? []) {
    const m = t.match(/fuel surcharge waiver\s*₹([\d,]+)\s*[–-]\s*₹([\d,]+),\s*max\s*₹([\d,]+)\s*\/\s*(statement|month)/i);
    if (m) {
      return {
        minInr: num(m[1]),
        maxInr: num(m[2]),
        capInr: num(m[3]),
        period: m[4].toLowerCase() === 'month' ? 'calendar_month' : 'statement_cycle',
        cardRailOnly: /not on UPI/i.test(t),
        source: 'catalogue notes',
      };
    }
  }
  return FUEL_WAIVER_FALLBACK[card.id];
}

// ---------- Card fees on some categories ----------

/** Fees most Indian issuers / payment apps charge when a card pays these. Assumed, not per card. */
export const CATEGORY_CARD_FEES: Record<string, number> = {
  rent: 1,
  education: 1,
  'wallet load': 1,
};

// ---------- Display names ----------

const SHORT_NAMES: Record<string, string> = {
  'sbi-cashback': 'SBI Cashback',
  'federal-scapia': 'Scapia',
  'yes-pop-club': 'POP-CLUB',
  'icici-sapphiro': 'Sapphiro',
  'sib-onecard': 'OneCard',
  'federal-onecard': 'OneCard',
  'icici-debit-card': 'ICICI debit card',
  'union-platinum-debit': 'Union Bank debit card',
};

export function shortName(card: CatalogueCard): string {
  return (
    SHORT_NAMES[card.id] ??
    card.card_name.replace(/\s+(Credit Card|Card)$/i, '').replace(/\s+Credit Card/i, '').trim()
  );
}

/** UPI apps that have their own earn rule, keyed by the catalogue channel value. */
export const UPI_APP_CHANNELS: Record<string, string> = {
  'pop upi app': 'POP app',
};

export function num(s: string): number {
  return parseFloat(s.replace(/,/g, ''));
}

/** Things the engine still assumes because the catalogue lacks them. */
export const DATA_GAPS = [
  'Cards with fees.forex_markup_pct = null: engine assumes 3.5%.',
  'Caps in unit x_base_cashback (axis-airtel#1, #2) are ignored.',
  'Card fees on rent, education and wallet loads are a flat 1% assumption, not per card.',
  'DCC fee on foreign merchants billed in INR: known for Sapphiro (statement), POP (you), Scapia (0%); other cards assume their forex markup.',
];

// ---------- DCC / cross-border fee on foreign merchants billed in rupees ----------

export interface DccInfo {
  pct: number;
  source: 'statement' | 'user' | 'catalogue' | 'engine';
  confidence: 'high' | 'medium' | 'low';
  note: string;
}

/** Fee a card adds when a foreign merchant (e.g. Anthropic) bills in rupees. */
export const DCC_MARKUP: Record<string, DccInfo> = {
  'icici-sapphiro': { pct: 3.5, source: 'statement', confidence: 'high', note: 'Seen on a Nov 2026 statement: 3.5% DCC fee + GST on a ₹2,399 subscription' },
  'yes-pop-club': { pct: 1, source: 'user', confidence: 'medium', note: 'Reported by a cardholder: about 1% DCC' },
  'federal-scapia': { pct: 0, source: 'catalogue', confidence: 'high', note: 'Scapia has zero forex markup' },
};

export function dccMarkup(card: CatalogueCard): DccInfo {
  const known = DCC_MARKUP[card.id];
  if (known) return known;
  const fx = forexMarkup(card);
  return {
    pct: fx.pct,
    source: 'engine',
    confidence: 'low',
    note: `Not known for this card; assumed the forex markup (${fx.pct}%)`,
  };
}

// ---------- Rule corrections from evidence (do not lower confidence) ----------

export interface RuleFix {
  confidence?: 'high' | 'medium' | 'low';
  /** Excluded categories this add-on still earns on (e.g. POP app coins on fuel). */
  earnsOnExcluded?: string[];
  note: string;
}

export const RULE_FIXES: Record<string, RuleFix> = {
  'yes-pop-club#3': {
    confidence: 'high',
    earnsOnExcluded: ['fuel'],
    note: 'Checked against a POP coin history: 5 coins/₹100 on every POP UPI payment, fuel included',
  },
};

/** Coins the POP app gives on UPI from a bank account (not the POP-CLUB card). */
export const POP_BANK_UPI = { coinsPer100: 2, maxCoinsPerPayment: 50, confidence: 'medium' as const, note: 'From a POP coin history: 2 coins/₹100, at most 50 a payment' };
