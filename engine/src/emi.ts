// EMI vs full payment, for one purchase. No separate EMI flow: the checkout's offers
// (as the user sees them, e.g. Amazon's "Full payment: save ₹6,300" and "EMI: Federal
// Bank 5,586 × 6m No Cost EMI") go in, and every plan the user can actually use comes
// out with its real total: upfront discount, interest, GST on interest, processing fee,
// card rewards lost to EMI conversion, and (optionally) what the money earns meanwhile.

import type { Catalogue, Option, Profile, TxnInput, Usage, Wallet } from './types.js';
import { matchOfferToWallet, type CardOfferMatch } from './cardMatch.js';
import { pickCard, emptyUsage } from './engine.js';
import { inr } from './normalize.js';
import { shortName } from './interpretations.js';

export interface CheckoutOffer {
  id?: string;
  kind: 'full' | 'emi';
  /** Card text exactly as the checkout shows it: "Federal Bank Credit Card", "Any bank credit card", "SBI Debit Card". */
  cardText: string;
  discountInr?: number;
  discountPct?: number;
  maxDiscountInr?: number;
  minOrderInr?: number;
  // ---- EMI plans
  months?: number;
  /** Annual interest rate the bank charges. For no-cost EMI the merchant gives this back as an upfront discount. */
  interestPct?: number;
  noCost?: boolean;
  processingFeeInr?: number;
  /** Monthly instalment as shown, e.g. 5586. */
  monthlyInr?: number;
}

export interface CheckoutPlan {
  offerId: string;
  kind: 'full' | 'emi' | 'no_offer';
  cardId: string;
  cardLabel: string;
  match: CardOfferMatch['match'];
  matchNote: string;
  months?: number;
  upfrontDiscountInr: number;
  /** What you pay over time, before rewards: instalments + GST on interest + fee (with GST). */
  totalPaidInr: number;
  monthlyInr?: number;
  interestInr: number;
  gstOnInterestInr: number;
  processingFeeInr: number;
  rewardsInr: number;
  rewardNote: string;
  /** What the money earns while it stays with you (only with profile.floatRatePct). */
  floatValueInr: number;
  /** totalPaid − rewards − float. Lower is better. */
  effectiveCostInr: number;
  freeDays: number;
  firstDueDate: string;
  assumptions: string[];
  usable: boolean;
}

export interface CheckoutComparison {
  priceInr: number;
  plans: CheckoutPlan[];
  best: CheckoutPlan;
  bestFull?: CheckoutPlan;
  bestEmi?: CheckoutPlan;
  /** Offers none of your cards qualify for, biggest saving first (cards worth getting). */
  missed: { offer: CheckoutOffer; savingInr: number }[];
  verdict: string;
}

const GST = 0.18;
export const DEFAULT_NO_COST_RATE_PCT = 16;

/** Instalment for principal p at annual rate r% over n months. */
export function emiAmount(p: number, ratePct: number, n: number): number {
  const i = ratePct / 1200;
  if (i === 0) return p / n;
  return (p * i * (1 + i) ** n) / ((1 + i) ** n - 1);
}

/** Principal that monthly instalments m repay at annual r% over n months. */
export function principalFor(m: number, ratePct: number, n: number): number {
  const i = ratePct / 1200;
  if (i === 0) return m * n;
  return (m * (1 - (1 + i) ** -n)) / i;
}

/** Instalments, interest and GST for one EMI plan on an amount after upfront discounts. */
export function emiSchedule(amountInr: number, months: number, opts: { interestPct?: number; noCost?: boolean; monthlyInr?: number } = {}) {
  const rate = opts.interestPct ?? (opts.noCost ? DEFAULT_NO_COST_RATE_PCT : 0);
  let monthly: number;
  let financed: number;
  if (opts.noCost) {
    // Instalments add up to the price; the bank's interest is passed back as an upfront discount.
    monthly = opts.monthlyInr ?? amountInr / months;
    financed = principalFor(monthly, rate, months);
  } else if (opts.monthlyInr) {
    monthly = opts.monthlyInr;
    financed = amountInr;
  } else {
    financed = amountInr;
    monthly = emiAmount(amountInr, rate, months);
  }
  const instalments = monthly * months;
  const interest = Math.max(0, instalments - financed);
  return {
    monthly: r2(monthly),
    instalments: r2(instalments),
    interest: r2(interest),
    gstOnInterest: r2(interest * GST),
    noCostDiscount: opts.noCost ? r2(amountInr - financed) : 0,
    rateUsed: rate,
  };
}

function offerDiscount(o: CheckoutOffer, price: number): number {
  if (o.minOrderInr && price < o.minOrderInr) return 0;
  if (o.discountInr != null) return o.discountInr;
  if (o.discountPct != null) return Math.min((price * o.discountPct) / 100, o.maxDiscountInr ?? Infinity);
  return 0;
}

function bestCardOption(input: TxnInput, wallet: Wallet, cardId: string, catalogue: Catalogue, usage: Usage, profile?: Profile): Option | undefined {
  const wc = wallet.cards.find((c) => c.card_id === cardId);
  if (!wc) return undefined;
  try {
    const r = pickCard({ ...input, accepts: { card: true, upi: false } }, { cards: [wc], bankUpi: false }, catalogue, usage, { profile });
    return r.options[0];
  } catch {
    return undefined;
  }
}

export function compareCheckoutOffers(
  checkout: { priceInr: number; offers: CheckoutOffer[]; merchant?: string; link?: string; date?: string },
  wallet: Wallet,
  catalogue: Catalogue,
  usage: Usage = emptyUsage(),
  opts: { profile?: Profile } = {},
): CheckoutComparison {
  const price = checkout.priceInr;
  const profile = opts.profile;
  const f = (profile?.floatRatePct ?? 0) / 100;
  const byId = new Map(catalogue.cards.map((c) => [c.id, c]));
  const plans: CheckoutPlan[] = [];
  const missed: CheckoutComparison['missed'] = [];
  const baseInput: TxnInput = { amountInr: price, merchant: checkout.merchant, link: checkout.link, date: checkout.date };

  const credit = wallet.cards.filter((c) => byId.get(c.card_id)?.card_type !== 'debit');

  // Baseline: no offer, best card.
  for (const wc of credit) {
    const o = bestCardOption(baseInput, wallet, wc.card_id, catalogue, usage, profile);
    if (!o) continue;
    const float = f ? (price * f * o.freeDays) / 365 : 0;
    plans.push({
      offerId: 'none',
      kind: 'no_offer',
      cardId: wc.card_id,
      cardLabel: o.label,
      match: 'any',
      matchNote: 'No offer, pay in full',
      upfrontDiscountInr: 0,
      totalPaidInr: r2(price + o.costInr),
      interestInr: 0,
      gstOnInterestInr: 0,
      processingFeeInr: 0,
      rewardsInr: o.rewardInr,
      rewardNote: o.reason,
      floatValueInr: r2(float),
      effectiveCostInr: r2(price + o.costInr - o.rewardInr - float),
      freeDays: o.freeDays,
      firstDueDate: o.dueDate,
      assumptions: [],
      usable: true,
    });
  }

  checkout.offers.forEach((offer, idx) => {
    const id = offer.id ?? `${offer.kind}-${idx + 1}`;
    const matches = matchOfferToWallet(offer.cardText, wallet, catalogue).filter((m) => m.match !== 'none');
    const discount = offerDiscount(offer, price);
    if (!matches.some((m) => m.eligible)) missed.push({ offer, savingInr: discount });
    for (const m of matches) {
      const card = byId.get(m.cardId)!;
      const payable = Math.max(0, price - discount);
      const opt = bestCardOption({ ...baseInput, amountInr: payable }, wallet, m.cardId, catalogue, usage, profile);
      const freeDays = opt?.freeDays ?? 0;
      const firstDue = opt?.dueDate ?? '';
      const assumptions: string[] = [];
      if (offer.kind === 'full') {
        const float = f ? (payable * f * freeDays) / 365 : 0;
        plans.push({
          offerId: id,
          kind: 'full',
          cardId: m.cardId,
          cardLabel: opt?.label ?? shortName(card),
          match: m.match,
          matchNote: m.note,
          upfrontDiscountInr: r2(discount),
          totalPaidInr: r2(payable + (opt?.costInr ?? 0)),
          interestInr: 0,
          gstOnInterestInr: 0,
          processingFeeInr: 0,
          rewardsInr: opt?.rewardInr ?? 0,
          rewardNote: opt?.reason ?? '',
          floatValueInr: r2(float),
          effectiveCostInr: r2(payable + (opt?.costInr ?? 0) - (opt?.rewardInr ?? 0) - float),
          freeDays,
          firstDueDate: firstDue,
          assumptions,
          usable: m.eligible,
        });
        return;
      }
      const months = offer.months ?? 6;
      if (offer.noCost && offer.interestPct == null) assumptions.push(`Bank interest assumed ${DEFAULT_NO_COST_RATE_PCT}% a year (only the GST on it costs you)`);
      if (offer.processingFeeInr == null) assumptions.push('No processing fee entered; banks often charge ₹199–₹299 + GST');
      const s = emiSchedule(payable, months, { interestPct: offer.interestPct, noCost: offer.noCost, monthlyInr: offer.monthlyInr });
      const fee = (offer.processingFeeInr ?? 0) * (1 + GST);
      const total = s.instalments + s.gstOnInterest + fee;
      const emiExcluded = (card.exclusions ?? []).some((e) => /emi/i.test(e.category));
      const rewards = emiExcluded ? 0 : opt?.rewardInr ?? 0;
      // Money kept back: balance falls from `total` to 0 over the months.
      const float = f ? total * (f / 12) * ((months + 1) / 2) : 0;
      plans.push({
        offerId: id,
        kind: 'emi',
        cardId: m.cardId,
        cardLabel: shortName(card),
        match: m.match,
        matchNote: m.note,
        months,
        upfrontDiscountInr: r2(discount),
        totalPaidInr: r2(total),
        monthlyInr: s.monthly,
        interestInr: s.interest,
        gstOnInterestInr: s.gstOnInterest,
        processingFeeInr: r2(fee),
        rewardsInr: r2(rewards),
        rewardNote: emiExcluded ? `${shortName(card)} gives no rewards on purchases converted to EMI` : opt?.reason ?? '',
        floatValueInr: r2(float),
        effectiveCostInr: r2(total - rewards - float),
        freeDays,
        firstDueDate: firstDue,
        assumptions,
        usable: m.eligible,
      });
    }
  });

  const usable = plans.filter((p) => p.usable).sort((a, b) => a.effectiveCostInr - b.effectiveCostInr);
  const best = usable[0] ?? plans[0];
  const bestFull = usable.find((p) => p.kind !== 'emi');
  const bestEmi = usable.find((p) => p.kind === 'emi');
  missed.sort((a, b) => b.savingInr - a.savingInr);

  const describe = (p: CheckoutPlan) =>
    p.kind === 'emi'
      ? `${p.cardLabel} ${p.months}-month EMI (${inr(p.monthlyInr ?? 0)} a month)`
      : p.kind === 'full'
        ? `Pay in full with ${p.cardLabel}${p.upfrontDiscountInr ? ` (${inr(p.upfrontDiscountInr)} off)` : ''}`
        : `Pay in full with ${p.cardLabel}, no offer`;
  let verdict = `${describe(best)} costs you ${inr(best.effectiveCostInr)} in effect.`;
  const other = best.kind === 'emi' ? bestFull : bestEmi;
  if (other) {
    const gap = other.effectiveCostInr - best.effectiveCostInr;
    verdict += ` ${describe(other)} costs ${inr(Math.abs(gap))} ${gap >= 0 ? 'more' : 'less'}`;
    if (other.kind === 'emi') verdict += `: ${inr(other.gstOnInterestInr)} GST on interest${other.processingFeeInr ? ` + ${inr(other.processingFeeInr)} fee` : ''}${other.rewardsInr === 0 ? ', no card rewards' : ''}`;
    verdict += '.';
  }
  if (missed[0] && missed[0].savingInr > best.upfrontDiscountInr) verdict += ` The biggest offer (${inr(missed[0].savingInr)} off, ${missed[0].offer.cardText}) needs a card you don't have.`;
  return { priceInr: price, plans: [...usable, ...plans.filter((p) => !p.usable)], best, bestFull, bestEmi, missed, verdict };
}

const r2 = (n: number) => Math.round(n * 100) / 100;
