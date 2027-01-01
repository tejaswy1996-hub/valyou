// Matching card names from offers and search text to the exact card the user holds.
// "SBI Credit Card" (a bank-wide offer) is not the same as "Cashback SBI Card", and
// "Amazon Pay ICICI Bank Credit Card" is a different product from ICICI Sapphiro.

import type { Catalogue, CatalogueCard, Confidence, Wallet } from './types.js';
import { walletNetworks } from './normalize.js';

const BANKS: Record<string, string[]> = {
  sbi: ['sbi', 'state bank'],
  icici: ['icici'],
  hdfc: ['hdfc'],
  axis: ['axis'],
  kotak: ['kotak'],
  federal: ['federal'],
  yes: ['yes bank', 'yes'],
  idfc: ['idfc'],
  indusind: ['indusind'],
  rbl: ['rbl'],
  au: ['au small finance', 'au bank'],
  hsbc: ['hsbc'],
  amex: ['american express', 'amex'],
  sib: ['south indian bank', 'sib'],
  union: ['union bank'],
  pnb: ['pnb', 'punjab national'],
  bob: ['bank of baroda', 'bobcard', 'bob'],
  indianbank: ['indian bank'],
  jk: ['j&k bank', 'jk bank', 'jammu and kashmir'],
  canara: ['canara'],
  standardchartered: ['standard chartered'],
  onecard: ['onecard', 'one card'],
};

const NETWORK_WORDS: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  rupay: 'RuPay',
  'american express': 'American Express',
  amex: 'American Express',
  diners: 'Diners Club',
};

const FILLER = /\b(bank|credit|debit|cards?|the|of|and|ltd|limited|india|on|with|using|emi|offer|offers|instant|discount)\b/g;

function norm(s: string) {
  return ` ${s.toLowerCase().replace(/[^a-z0-9& ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

export function banksIn(text: string): string[] {
  const t = norm(text);
  const found: string[] = [];
  for (const [key, names] of Object.entries(BANKS)) {
    if (key === 'indianbank') {
      if (/ indian bank /.test(t)) found.push(key);
      continue;
    }
    if (names.some((n) => t.includes(` ${n} `))) found.push(key);
  }
  // "Indian Bank" also contains "bank"; "South Indian Bank" contains "indian bank".
  if (found.includes('sib')) return found.filter((b) => b !== 'indianbank');
  return found;
}

function cardBankKeys(card: CatalogueCard): string[] {
  const keys = banksIn(`${card.bank} ${card.card_name}`);
  if (/onecard/i.test(card.card_name)) keys.push('onecard');
  return keys;
}

/** Product words left after removing bank names, network names and filler. */
function productWords(text: string, banks: string[]): string[] {
  let t = norm(text);
  for (const b of banks) for (const n of BANKS[b]) t = t.split(` ${n} `).join(' ');
  for (const n of Object.keys(NETWORK_WORDS)) t = t.split(` ${n} `).join(' ');
  t = t.replace(FILLER, ' ').replace(/\b(any|all)\b/g, ' ');
  return t.split(' ').filter((w) => w.length > 1);
}

export type OfferMatch = 'exact' | 'bank_wide' | 'network' | 'any' | 'likely_excluded' | 'none';

export interface CardOfferMatch {
  cardId: string;
  match: OfferMatch;
  /** True when the offer can be used with this card. likely_excluded counts as false. */
  eligible: boolean;
  confidence: Confidence;
  note: string;
}

/**
 * Bank-wide offers that are known to skip some cards. Evidence-based, so each entry says where it came from.
 */
export const OFFER_EXCLUSIONS: Record<string, { banks: string[]; note: string; confidence: Confidence }> = {
  'sbi-cashback': {
    banks: ['sbi'],
    note: 'SBI bank offers on shopping sites often leave out the Cashback SBI card; it was rejected at an Amazon checkout in Dec 2026. Check the offer’s card list',
    confidence: 'medium',
  },
};

/** How an offer's card text (e.g. "Federal Bank Credit Card", "SBI Debit Card", "Any bank credit card") applies to each wallet card. */
export function matchOfferToWallet(offerText: string, wallet: Wallet, catalogue: Catalogue): CardOfferMatch[] {
  const t = norm(offerText);
  const wantsDebit = / debit /.test(t);
  const wantsCredit = / credit /.test(t) || !wantsDebit;
  const any = / (any|all) (bank )?(credit |debit )?cards? /.test(t) || / any bank /.test(t);
  const banks = banksIn(offerText);
  const networks = Object.entries(NETWORK_WORDS)
    .filter(([w]) => t.includes(` ${w} `))
    .map(([, n]) => n);
  const product = productWords(offerText, banks);
  const byId = new Map(catalogue.cards.map((c) => [c.id, c]));
  return wallet.cards.map((wc) => {
    const card = byId.get(wc.card_id);
    const res = (match: OfferMatch, confidence: Confidence, note: string): CardOfferMatch => ({
      cardId: wc.card_id,
      match,
      eligible: match !== 'none' && match !== 'likely_excluded',
      confidence,
      note,
    });
    if (!card) return res('none', 'low', 'Card not in the catalogue');
    const isDebit = card.card_type === 'debit';
    if ((wantsDebit && !isDebit) || (!wantsDebit && wantsCredit && isDebit)) {
      return res('none', 'high', `Offer is for ${wantsDebit ? 'debit' : 'credit'} cards; this is a ${isDebit ? 'debit' : 'credit'} card`);
    }
    if (networks.length && !walletNetworks(wc, card.networks).some((n) => networks.includes(n))) {
      return res('none', 'medium', `Offer is only for ${networks.join('/')} cards`);
    }
    if (any && !banks.length) return res('any', 'medium', 'Offer is for any bank’s card');
    const mine = cardBankKeys(card);
    const sameBank = banks.some((b) => mine.includes(b));
    if (!sameBank) return res('none', 'high', `Offer is for ${banks.length ? banks.join('/').toUpperCase() : 'other'} cards`);
    if (product.length) {
      const cardWords = productWords(`${card.card_name} ${(card.aliases ?? []).join(' ')}`, mine);
      const hit = product.every((w) => cardWords.includes(w));
      return hit
        ? res('exact', 'high', `Offer names this card (${card.card_name})`)
        : res('none', 'high', `Offer is for a different ${card.bank} card (“${offerText.trim()}”), not ${card.card_name}`);
    }
    const ex = OFFER_EXCLUSIONS[card.id];
    if (ex && banks.some((b) => ex.banks.includes(b))) return res('likely_excluded', ex.confidence, ex.note);
    return res('bank_wide', 'medium', `Bank-wide ${card.bank} offer; co-branded cards are sometimes left out, so check the offer’s card list`);
  });
}

export interface CardSearchHit {
  card: CatalogueCard;
  score: number;
  /** More than one card of this bank fits the text equally. */
  ambiguous: boolean;
}

/** Search the catalogue for the card a user means ("sbi cashback" → Cashback SBI Card, not every SBI card). */
export function findCards(text: string, catalogue: Catalogue): CardSearchHit[] {
  const banks = banksIn(text);
  const words = productWords(text, banks);
  const scored = catalogue.cards
    .map((card) => {
      const mine = cardBankKeys(card);
      const cardWords = productWords(`${card.card_name} ${(card.aliases ?? []).join(' ')} ${card.id.replace(/-/g, ' ')}`, mine);
      let score = 0;
      if (banks.length && banks.some((b) => mine.includes(b))) score += 2;
      else if (banks.length) return { card, score: -1 };
      const hits = words.filter((w) => cardWords.some((c) => c === w || c.startsWith(w))).length;
      score += hits * 3;
      if (words.length && hits === words.length) score += 2;
      return { card, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const top = scored[0]?.score;
  return scored.map((x) => ({ ...x, ambiguous: scored.filter((y) => y.score === top).length > 1 && x.score === top }));
}
