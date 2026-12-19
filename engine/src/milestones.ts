// Spend-threshold unlocks: "this payment unlocks X" (reactive), and progress for the
// Treasures view. Engine data for the cards we have checked; other cards fall back to
// the catalogue's `milestones` and `fees.renewal_waiver_spend_inr`.

import type { CatalogueCard, Confidence, MilestoneHit, Period, Usage, WalletCard } from './types.js';
import { inr, periodEndIso, periodKey, previousPeriodDate } from './normalize.js';

export interface MilestoneDef {
  id: string;
  label: string;
  kind: MilestoneHit['kind'];
  thresholdInr: number;
  period: Period;
  /** 'now': benefit posts for this period. 'next_period': spend this period unlocks it for the next one. */
  unlocks: 'now' | 'next_period';
  benefit: string;
  /** Reward units credited (valued through the card's redemption route). */
  benefitUnits?: number;
  benefitInr?: number;
  /** Only spend made through this UPI app counts (e.g. POP's monthly milestone). */
  via?: string;
  /** Merchants where the benefit is used (perk shown at checkout). */
  merchants?: string[];
  confidence: Confidence;
  source: string;
}

export const MILESTONES: Record<string, MilestoneDef[]> = {
  'icici-sapphiro': [
    {
      id: 'icici-sapphiro:bms-bogo',
      label: 'BookMyShow buy-one-get-one',
      kind: 'offer',
      thresholdInr: 25000,
      period: 'calendar_quarter',
      unlocks: 'next_period',
      benefit: 'Buy one movie ticket, get one free on BookMyShow next quarter',
      merchants: ['bookmyshow'],
      confidence: 'medium',
      source: 'ICICI Sapphiro page (from Feb 2026)',
    },
    {
      id: 'icici-sapphiro:domestic-lounge',
      label: 'Domestic airport lounges',
      kind: 'lounge',
      thresholdInr: 75000,
      period: 'calendar_quarter',
      unlocks: 'next_period',
      benefit: 'Domestic lounge visits next quarter',
      confidence: 'medium',
      source: 'ICICI Sapphiro page (visit count is inconsistent on the page)',
    },
    {
      id: 'icici-sapphiro:golf',
      label: 'Golf round',
      kind: 'golf',
      thresholdInr: 50000,
      period: 'calendar_month',
      unlocks: 'next_period',
      benefit: '1 golf round next month per ₹50,000 spent',
      confidence: 'medium',
      source: 'ICICI Sapphiro page',
    },
    {
      id: 'icici-sapphiro:yearly-points',
      label: '₹4 lakh yearly milestone',
      kind: 'points',
      thresholdInr: 400000,
      period: 'card_year',
      unlocks: 'now',
      benefit: '4,000 bonus points (then 2,000 per extra ₹1 lakh)',
      benefitUnits: 4000,
      confidence: 'high',
      source: 'ICICI Sapphiro page',
    },
  ],
  'federal-scapia': [
    {
      id: 'federal-scapia:lounge',
      label: 'Scapia domestic lounges',
      kind: 'lounge',
      thresholdInr: 20000,
      period: 'statement_cycle',
      unlocks: 'next_period',
      benefit: 'Domestic lounge access in the next cycle',
      confidence: 'high',
      source: 'Scapia card page',
    },
  ],
  'yes-pop-club': [
    {
      id: 'yes-pop-club:monthly-20k',
      label: 'POP ₹20k monthly milestone',
      kind: 'points',
      thresholdInr: 20000,
      period: 'calendar_month',
      unlocks: 'now',
      benefit: '1,000 POPcoins',
      benefitUnits: 1000,
      via: 'POP app',
      confidence: 'medium',
      source: 'POP coin history ("20K milestone spends – Oct")',
    },
    {
      id: 'yes-pop-club:yearly',
      label: '₹1.5 lakh yearly milestone',
      kind: 'points',
      thresholdInr: 150000,
      period: 'card_year',
      unlocks: 'now',
      benefit: '1,500 bonus POPcoins and next year’s fee waived',
      benefitUnits: 1500,
      benefitInr: 399 * 1.18,
      confidence: 'high',
      source: 'Card catalogue',
    },
  ],
};

/** Milestone list for a card: engine data, else the catalogue's milestones plus a fee-waiver milestone. */
export function milestonesFor(card: CatalogueCard): MilestoneDef[] {
  const known = MILESTONES[card.id];
  const out: MilestoneDef[] = known ? [...known] : [];
  if (!known) {
    for (const [i, ms] of (card.milestones ?? []).entries()) {
      const pts = ms.benefit.match(/^([\d,]+)\s*(?:bonus\s+)?(?:pts|points|popcoins|coins|reward points)/i);
      const v = ms.benefit.match(/₹([\d,]+)\s*(?:\w+\s+)?voucher/i);
      out.push({
        id: `${card.id}:catalogue-${i}`,
        label: `${inr(ms.spend_inr)} ${ms.period === 'card_year' ? 'yearly' : ms.period === 'calendar_month' ? 'monthly' : 'quarterly'} milestone`,
        kind: pts ? 'points' : v ? 'other' : 'other',
        thresholdInr: ms.spend_inr,
        period: ms.period,
        unlocks: 'now',
        benefit: ms.benefit,
        benefitUnits: pts ? Number(pts[1].replace(/,/g, '')) : undefined,
        benefitInr: v ? Number(v[1].replace(/,/g, '')) : undefined,
        confidence: 'medium',
        source: 'Card catalogue',
      });
    }
    for (const r of card.rules.filter((x) => x.applies_to.type === 'milestone')) {
      const m = (r.applies_to.values ?? [])[0]?.match(/^₹([\d,]+) in calendar month$/i);
      if (!m || r.rate.value == null) continue;
      out.push({
        id: `${card.id}:${r.rule_id}`,
        label: r.label ?? `${inr(Number(m[1].replace(/,/g, '')))} monthly milestone`,
        kind: r.rate.kind === 'points' ? 'points' : 'other',
        thresholdInr: Number(m[1].replace(/,/g, '')),
        period: 'calendar_month',
        unlocks: 'now',
        benefit: r.rate.kind === 'points' ? `${r.rate.value} bonus points` : `${inr(r.rate.value)} bonus`,
        benefitUnits: r.rate.kind === 'points' ? r.rate.value : undefined,
        benefitInr: r.rate.kind === 'points' ? undefined : r.rate.value,
        confidence: r.confidence,
        source: 'Card catalogue',
      });
    }
  }
  const fees = card.fees as { annual_inr?: number; renewal_waiver_spend_inr?: number | null };
  if (fees.renewal_waiver_spend_inr && fees.annual_inr && !out.some((m) => m.kind === 'fee_waiver' || /fee waive/i.test(m.benefit))) {
    out.push({
      id: `${card.id}:fee-waiver`,
      label: 'Annual fee waiver',
      kind: 'fee_waiver',
      thresholdInr: fees.renewal_waiver_spend_inr,
      period: 'card_year',
      unlocks: 'next_period',
      benefit: `Next year's ${inr(fees.annual_inr)} + GST fee waived`,
      benefitInr: Math.round(fees.annual_inr * 1.18),
      confidence: 'high',
      source: 'Card catalogue',
    });
  }
  return out;
}

export function spendKey(cardId: string, period: Period, date: Date, wc?: WalletCard, via?: string) {
  return `spend|${cardId}${via ? `@${via}` : ''}|${period}|${periodKey(period, date, wc)}`;
}

/** How close counts as "close" for showing a milestone: within 25% of the threshold, or ₹15,000. */
const isClose = (remaining: number, threshold: number) => remaining <= Math.max(0.25 * threshold, Math.min(15000, threshold));

export interface MilestoneEval {
  hits: MilestoneHit[];
  /** ₹ of benefits crossed by this payment that post now (for the option's value). */
  bonusNowInr: number;
  perks: string[];
}

export function evaluateMilestones(
  card: CatalogueCard,
  wc: WalletCard,
  usage: Usage,
  date: Date,
  amountInr: number,
  opts: { upiApp?: string; merchantId?: string; unitValueInr: number; counts: boolean },
): MilestoneEval {
  const hits: MilestoneHit[] = [];
  const perks: string[] = [];
  let bonusNowInr = 0;
  for (const ms of milestonesFor(card)) {
    const counts = opts.counts && (!ms.via || ms.via === opts.upiApp);
    const before = usage.spend[spendKey(card.id, ms.period, date, wc, ms.via)] ?? 0;
    const after = before + (counts ? amountInr : 0);
    const crosses = counts && before < ms.thresholdInr && after >= ms.thresholdInr;
    const value =
      ms.benefitInr != null || ms.benefitUnits != null ? (ms.benefitInr ?? 0) + (ms.benefitUnits ?? 0) * opts.unitValueInr : undefined;
    const remainingAfter = Math.max(0, ms.thresholdInr - after);

    // Merchant perk: is it unlocked now (based on the previous period), or could it be?
    if (ms.merchants && opts.merchantId && ms.merchants.includes(opts.merchantId)) {
      const prev = usage.spend[spendKey(card.id, ms.period, previousPeriodDate(ms.period, date), wc, ms.via)];
      if (prev != null && prev >= ms.thresholdInr) perks.push(`${ms.label} is unlocked on this card (you spent ${inr(prev)} last ${periodName(ms.period)})`);
      else if (prev == null) perks.push(`${ms.label} needs ${inr(ms.thresholdInr)} spend in the previous ${periodName(ms.period)}; Valyou has no spend data for it, so check the bank app`);
      else perks.push(`${ms.label} isn't unlocked (last ${periodName(ms.period)}: ${inr(prev)} of ${inr(ms.thresholdInr)})`);
    }

    if (!crosses && !(counts && isClose(remainingAfter, ms.thresholdInr) && after < ms.thresholdInr)) continue;
    if (crosses && ms.unlocks === 'now' && value) bonusNowInr += value;
    const end = periodEndIso(ms.period, date, wc);
    const unlocksText = crosses
      ? ms.unlocks === 'now'
        ? `This payment unlocks: ${ms.benefit}`
        : `This payment unlocks ${ms.benefit.charAt(0).toLowerCase()}${ms.benefit.slice(1)}`
      : `${inr(remainingAfter)} more on this card${end ? ` by ${end}` : ''} unlocks: ${ms.benefit}`;
    hits.push({
      id: ms.id,
      cardId: card.id,
      label: ms.label,
      kind: ms.kind,
      thresholdInr: ms.thresholdInr,
      period: ms.period,
      spentBeforeInr: before,
      spentAfterInr: after,
      remainingAfterInr: remainingAfter,
      crossesNow: crosses,
      unlocks: ms.unlocks,
      unlocksText,
      benefitValueInr: value != null ? Math.round(value * 100) / 100 : undefined,
      confidence: ms.confidence,
    });
  }
  hits.sort((a, b) => Number(b.crossesNow) - Number(a.crossesNow) || a.remainingAfterInr - b.remainingAfterInr);
  return { hits, bonusNowInr, perks };
}

function periodName(p: Period) {
  return { statement_cycle: 'cycle', calendar_month: 'month', statement_quarter: 'quarter', calendar_quarter: 'quarter', card_year: 'card year' }[p];
}

export interface MilestoneProgress extends MilestoneDef {
  cardId: string;
  spentInr: number;
  remainingInr: number;
  periodEnds?: string;
  reached: boolean;
  /** For next_period unlocks: is it unlocked right now from last period's spend? (null = no data) */
  unlockedNow: boolean | null;
}

/** All milestones for the wallet with progress this period (for the Treasures view). */
export function milestoneProgress(cards: { card: CatalogueCard; wc: WalletCard }[], usage: Usage, date: Date): MilestoneProgress[] {
  const out: MilestoneProgress[] = [];
  for (const { card, wc } of cards) {
    for (const ms of milestonesFor(card)) {
      const spent = usage.spend[spendKey(card.id, ms.period, date, wc, ms.via)] ?? 0;
      const prev = usage.spend[spendKey(card.id, ms.period, previousPeriodDate(ms.period, date), wc, ms.via)];
      out.push({
        ...ms,
        cardId: card.id,
        spentInr: spent,
        remainingInr: Math.max(0, ms.thresholdInr - spent),
        periodEnds: periodEndIso(ms.period, date, wc),
        reached: spent >= ms.thresholdInr,
        unlockedNow: ms.unlocks === 'next_period' ? (prev == null ? null : prev >= ms.thresholdInr) : null,
      });
    }
  }
  return out.sort((a, b) => a.remainingInr / a.thresholdInr - b.remainingInr / b.thresholdInr);
}
