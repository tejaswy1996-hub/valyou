// Coupon / scratch-card wallet: what the user has collected (Google Pay scratch cards,
// shared promo codes, vouchers), parsed from share-sheet text or notifications, and
// matched to a payment at checkout. Values are never folded into the card ranking,
// because most are uncertain (scratch ranges) or tied to one app.

import type { Confidence, ResolvedTxn } from './types.js';
import { MERCHANTS, findMerchant, normName } from './merchants.js';

export type CouponKind = 'scratch_card' | 'promo_code' | 'voucher' | 'cashback_reward';

export interface CouponItem {
  id: string;
  /** App it came from: gpay, phonepe, paytm, cred, pop, amazon, other. */
  source: string;
  kind: CouponKind;
  title: string;
  merchantIds?: string[];
  categories?: string[];
  code?: string;
  /** Known flat value. */
  valueInr?: number;
  /** Possible value, e.g. an unscratched card: [1, 30]. */
  valueRangeInr?: [number, number];
  percentOff?: number;
  maxDiscountInr?: number;
  minOrderInr?: number;
  /** ISO date (inclusive). */
  expiresOn?: string;
  terms?: string;
  url?: string;
  scratched: boolean;
  used?: boolean;
  receivedOn?: string;
  /** How you must pay to use it, e.g. { app: 'gpay', rail: 'upi' }. */
  payWith?: { app?: string; rail?: 'upi' | 'card'; cardIds?: string[] };
}

export interface CouponMatch {
  coupon: CouponItem;
  /** 'apply' = usable on this payment; 'scratch' = unscratched card to open before paying; 'expiring' = expires within 7 days. */
  action: 'apply' | 'scratch';
  savingInr?: { low: number; high: number };
  expiresInDays?: number;
  reason: string;
}

/** What scratch cards from each app are typically worth (observed, low confidence). */
export const SCRATCH_PATTERNS: { source: string; merchantId?: string; context: string; rangeInr: [number, number]; confidence: Confidence; seen: string }[] = [
  { source: 'gpay', context: 'merchant payment', rangeInr: [1, 30], confidence: 'low', seen: 'Google Pay scratch card, Dec 2026' },
  { source: 'gpay', merchantId: 'zomato', context: 'Zomato order', rangeInr: [1, 100], confidence: 'low', seen: 'Google Pay scratch card, Dec 2026' },
];

const SOURCES: [RegExp, string][] = [
  [/google ?pay|\bgpay\b|\bg pay\b/i, 'gpay'],
  [/phone ?pe/i, 'phonepe'],
  [/paytm/i, 'paytm'],
  [/\bcred\b/i, 'cred'],
  [/\bpop\b|popcoins?|popclub|pop club/i, 'pop'],
  [/amazon ?pay/i, 'amazon'],
  [/super\.?money/i, 'supermoney'],
  [/\bnavi\b/i, 'navi'],
];

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const n = (s: string) => Number(s.replace(/,/g, ''));
const pad = (x: number) => String(x).padStart(2, '0');

export function parseDateText(s: string): string | undefined {
  let m = s.match(/(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{2,4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return `${y}-${pad(MONTHS[m[2].slice(0, 3).toLowerCase()])}-${pad(+m[1])}`;
  }
  m = s.match(/([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return `${m[3]}-${pad(MONTHS[m[1].slice(0, 3).toLowerCase()])}-${pad(+m[2])}`;
  m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return `${y}-${pad(+m[2])}-${pad(+m[1])}`; // Indian order: day/month/year
  }
  return undefined;
}

export function extractUrl(text: string): string | undefined {
  return text.match(/https?:\/\/[^\s"'<>]+/i)?.[0] ?? text.match(/\b(?:[a-z0-9-]+\.)+(?:in|com|to|it|co|app|cards)\/[^\s"'<>]*/i)?.[0];
}

/** Merchants named in free text (whole-word alias match, longest first). */
export function merchantsInText(text: string): string[] {
  const t = ` ${normName(text).replace(/[^a-z0-9.&' ]+/g, ' ')} `;
  const found: string[] = [];
  const aliases = MERCHANTS.flatMap((m) => m.aliases.filter((a) => a.length > 2).map((a) => ({ id: m.id, a: normName(a) }))).sort((x, y) => y.a.length - x.a.length);
  for (const { id, a } of aliases) {
    if (found.includes(id)) continue;
    if (t.includes(` ${a} `)) found.push(id);
  }
  return found;
}

let seq = 0;

/** Parse text shared from another app (a promo code, a voucher, a scratch-card win) into a coupon item. */
export function parseSharedCoupon(text: string, opts: { source?: string; receivedOn?: string; id?: string } = {}): CouponItem {
  const source = opts.source ?? SOURCES.find(([re]) => re.test(text))?.[1] ?? 'other';
  const code =
    text.match(/(?:use|apply|enter)?\s*(?:the\s+)?(?:promo\s*code|coupon\s*code|voucher\s*code|code|coupon)\s*[:\-–]?\s*["“']?([A-Z0-9][A-Z0-9-]{3,24})\b/i)?.[1];
  const expiryPart = text.match(/(?:valid\s*(?:till|until|upto|up to|thru|through)|expires?\s*(?:on|by)?|expiry(?:\s*date)?|use\s*(?:it\s*)?before|ends?\s*on)\s*[:\-–]?\s*([^\n.;]{4,30})/i)?.[1];
  const expiresOn = expiryPart ? parseDateText(expiryPart) : undefined;
  const pct = text.match(/(\d{1,2}(?:\.\d)?)\s*%\s*(?:off|cashback|discount|instant)/i);
  const maxD = text.match(/(?:up\s*to|upto|max(?:imum)?(?:\s*discount)?(?:\s*of)?)\s*(?:₹|rs\.?|inr)\s*([\d,]+)/i);
  const range = text.match(/(?:₹|rs\.?|inr)\s*(\d+)\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d+)/i);
  const flat = text.match(/(?:flat\s*|get\s*|won\s*|worth\s*)?(?:₹|rs\.?|inr)\s*([\d,]+)\s*(?:off|cashback|discount|voucher|reward)/i) ?? text.match(/(?:flat|worth|won)\s*(?:₹|rs\.?|inr)\s*([\d,]+)/i);
  const minOrder = text.match(/(?:on\s*(?:a\s*)?(?:min(?:imum)?\s*)?(?:orders?|purchases?|transactions?|payments?|spends?)\s*(?:of|above|over|worth)?|min(?:imum)?\s*(?:order|purchase|spend|transaction|cart)(?:\s*value)?(?:\s*of)?|above|over)\s*(?:₹|rs\.?|inr)\s*([\d,]+)/i);
  const url = extractUrl(text);
  const merchantIds = merchantsInText(text);
  const isScratch = /scratch/i.test(text);
  const unscratched = isScratch && !/(won|you got|credited|revealed)/i.test(text);
  const kind: CouponKind = isScratch ? 'scratch_card' : code ? 'promo_code' : /voucher|gift card/i.test(text) ? 'voucher' : 'cashback_reward';
  const terms = text.match(/(?:T\s*&\s*C|terms(?:\s*(?:and|&)\s*conditions)?)\s*[:\-–]?\s*([\s\S]+)/i)?.[1]?.trim();
  const firstLine = text.split('\n').map((l) => l.trim()).find(Boolean) ?? 'Coupon';
  const item: CouponItem = {
    id: opts.id ?? `c${Date.now().toString(36)}${(seq++).toString(36)}`,
    source,
    kind,
    title: firstLine.length > 80 ? `${firstLine.slice(0, 77)}…` : firstLine,
    scratched: !unscratched,
    receivedOn: opts.receivedOn,
  };
  if (merchantIds.length) item.merchantIds = merchantIds;
  if (code && !/^(valid|expires|offer|terms)$/i.test(code)) item.code = code.toUpperCase();
  if (expiresOn) item.expiresOn = expiresOn;
  if (pct) item.percentOff = Number(pct[1]);
  if (maxD) item.maxDiscountInr = n(maxD[1]);
  if (range && unscratched) item.valueRangeInr = [n(range[1]), n(range[2])];
  else if (flat && !pct) item.valueInr = n(flat[1]);
  if (minOrder) item.minOrderInr = n(minOrder[1]);
  if (url) item.url = url;
  if (terms) item.terms = terms;
  if (/pay(?:ing)?\s*(?:via|using|with|through)\s*google pay|on google pay/i.test(text) || (isScratch && source === 'gpay')) item.payWith = { app: 'gpay', rail: 'upi' };
  if (unscratched && !item.valueRangeInr) {
    const p =
      SCRATCH_PATTERNS.find((x) => x.source === source && x.merchantId && merchantIds.includes(x.merchantId)) ??
      SCRATCH_PATTERNS.find((x) => x.source === source && !x.merchantId);
    if (p) item.valueRangeInr = p.rangeInr;
  }
  return item;
}

export interface RewardNotice {
  kind: 'cashback_credited' | 'scratch_card_won' | 'coins_earned' | 'payment_request';
  source: string;
  amountInr?: number;
  units?: number;
  merchantId?: string;
  text: string;
}

/** Recognise a notification such as "₹25 cashback credited", "You've got a scratch card", "You earned 120 POPcoins", "Your Uber fare is ₹87". */
export function parseNotification(text: string): RewardNotice | null {
  const source = SOURCES.find(([re]) => re.test(text))?.[1] ?? 'other';
  const merchantId = merchantsInText(text)[0];
  const amt = text.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/i);
  const coins = text.match(/([\d,]+)\s*(pop\s*coins|popcoins|coins|reward points|points)/i);
  if (/scratch\s*card/i.test(text)) return { kind: 'scratch_card_won', source, amountInr: amt ? n(amt[1]) : undefined, merchantId, text };
  if (coins && /(earn|credit|got|won|added)/i.test(text)) return { kind: 'coins_earned', source, units: n(coins[1]), merchantId, text };
  if (amt && /cash\s*back/i.test(text) && /(credit|won|got|received|added|earned)/i.test(text)) return { kind: 'cashback_credited', source, amountInr: n(amt[1]), merchantId, text };
  if (amt && /(fare|amount|bill|due|pay|total|trip|ride|order)/i.test(text)) return { kind: 'payment_request', source, amountInr: n(amt[1]), merchantId, text };
  return null;
}

function daysUntil(isoDate: string, from: Date): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const t = new Date(from.getTime() + 5.5 * 3600000);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())) / 86400000);
}

/** Coupons that fit this payment, plus unscratched cards to open first. */
export function applicableCoupons(coupons: CouponItem[], txn: Pick<ResolvedTxn, 'amountInr' | 'merchantId' | 'categories' | 'date'>): CouponMatch[] {
  const out: CouponMatch[] = [];
  for (const c of coupons) {
    if (c.used) continue;
    const left = c.expiresOn ? daysUntil(c.expiresOn, txn.date) : undefined;
    if (left != null && left < 0) continue;
    const merchantOk = !c.merchantIds?.length || (!!txn.merchantId && c.merchantIds.includes(txn.merchantId));
    const catOk = !c.categories?.length || c.categories.some((x) => txn.categories.includes(x));
    if (!merchantOk || !catOk) continue;
    const name = c.merchantIds?.length ? findMerchant(c.merchantIds[0])?.name : undefined;
    if (!c.scratched) {
      out.push({
        coupon: c,
        action: 'scratch',
        savingInr: c.valueRangeInr ? { low: c.valueRangeInr[0], high: c.valueRangeInr[1] } : undefined,
        expiresInDays: left,
        reason: `Unscratched ${c.source === 'gpay' ? 'Google Pay' : c.source} card${name ? ` for ${name}` : ''}: scratch it before paying${c.valueRangeInr ? ` (₹${c.valueRangeInr[0]}–₹${c.valueRangeInr[1]})` : ''}`,
      });
      continue;
    }
    if (c.minOrderInr && txn.amountInr < c.minOrderInr) continue;
    let saving: { low: number; high: number } | undefined;
    if (c.valueInr != null) saving = { low: c.valueInr, high: c.valueInr };
    else if (c.percentOff != null) {
      const v = Math.min((txn.amountInr * c.percentOff) / 100, c.maxDiscountInr ?? Infinity);
      saving = { low: Math.round(v * 100) / 100, high: Math.round(v * 100) / 100 };
    }
    out.push({
      coupon: c,
      action: 'apply',
      savingInr: saving,
      expiresInDays: left,
      reason: `${c.code ? `Code ${c.code}` : c.title}${saving ? ` saves ₹${saving.high}` : ''}${c.payWith?.app ? ` (pay with ${c.payWith.app === 'gpay' ? 'Google Pay' : c.payWith.app})` : ''}${left != null && left <= 7 ? `, expires in ${left} day${left === 1 ? '' : 's'}` : ''}`,
    });
  }
  return out.sort((a, b) => (b.savingInr?.high ?? 0) - (a.savingInr?.high ?? 0));
}

export interface CouponSummary {
  unscratchedBySource: Record<string, number>;
  expiringSoon: CouponItem[];
  usable: number;
  knownValueInr: number;
}

/** Counts for the Treasures view: unscratched cards per app, what expires within 7 days. */
export function couponSummary(coupons: CouponItem[], date: Date = new Date()): CouponSummary {
  const live = coupons.filter((c) => !c.used && (!c.expiresOn || daysUntil(c.expiresOn, date) >= 0));
  const unscratchedBySource: Record<string, number> = {};
  for (const c of live.filter((x) => !x.scratched)) unscratchedBySource[c.source] = (unscratchedBySource[c.source] ?? 0) + 1;
  return {
    unscratchedBySource,
    expiringSoon: live.filter((c) => c.expiresOn && daysUntil(c.expiresOn, date) <= 7),
    usable: live.filter((c) => c.scratched).length,
    knownValueInr: live.reduce((t, c) => t + (c.valueInr ?? 0), 0),
  };
}
