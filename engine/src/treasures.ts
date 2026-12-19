// The Treasures view, per card and reactive: balances (points and app cashback, valued
// per route), milestones you are approaching, caps nearly used, unscratched coupons,
// and the assumptions that need your confirmation.

import type { Catalogue, CatalogueCard, Profile, RouteValue, Usage, Wallet, WalletCard } from './types.js';
import { milestoneProgress, type MilestoneProgress } from './milestones.js';
import { listAssumptions } from './assumptions.js';
import { couponSummary, type CouponItem, type CouponSummary } from './coupons.js';
import { defaultRoute, routeValues, routesFor } from './redemption.js';
import { inr } from './normalize.js';
import { shortName } from './interpretations.js';

export interface CardTreasure {
  cardId: string;
  name: string;
  pointsBalance?: { amount: number; currency: string; routes: RouteValue[] };
  cashbackBalanceInr?: number;
  milestones: MilestoneProgress[];
  /** Caps with less than 25% left this period. */
  capsNearlyUsed: { label: string; left: number; unit: string }[];
  reminders: string[];
}

export interface Treasures {
  cards: CardTreasure[];
  coupons: CouponSummary;
  /** Most useful first. */
  reminders: string[];
  /** Assumptions with low confidence, for "please confirm". */
  toConfirm: ReturnType<typeof listAssumptions>;
}

export function treasures(
  wallet: Wallet,
  catalogue: Catalogue,
  usage: Usage,
  opts: { date?: Date; coupons?: CouponItem[]; profile?: Profile } = {},
): Treasures {
  const date = opts.date ?? new Date();
  const byId = new Map(catalogue.cards.map((c) => [c.id, c]));
  const pairs = wallet.cards
    .map((wc) => ({ wc, card: byId.get(wc.card_id) }))
    .filter((x): x is { wc: WalletCard; card: CatalogueCard } => !!x.card);
  const progress = milestoneProgress(pairs, usage, date);
  const assumptions = listAssumptions(wallet, catalogue, usage, date);
  const cards: CardTreasure[] = pairs.map(({ wc, card }) => {
    const ms = progress.filter((m) => m.cardId === card.id);
    const reminders: string[] = [];
    for (const m of ms) {
      if (m.unlockedNow) reminders.push(`${m.label} is unlocked now`);
      else if (!m.reached && m.remainingInr <= 0.25 * m.thresholdInr)
        reminders.push(`${inr(m.remainingInr)} more on ${shortName(card)}${m.periodEnds ? ` by ${m.periodEnds}` : ''} unlocks ${m.benefit.charAt(0).toLowerCase()}${m.benefit.slice(1)}`);
    }
    const capsNearlyUsed: CardTreasure['capsNearlyUsed'] = [];
    const caps = assumptions.filter((a) => a.cardId === card.id && a.kind === 'cap');
    for (const c of caps) {
      const used = assumptions.find((a) => a.id === c.id.replace('cap:', 'cap_used:'));
      const left = Number(c.value) - Number(used?.value ?? 0);
      if (used && Number(used.value) > 0 && left <= 0.25 * Number(c.value)) {
        capsNearlyUsed.push({ label: c.label, left, unit: c.unit ?? '' });
        reminders.push(`${c.label}: only ${c.unit === 'points' ? `${left} points` : inr(left)} left this period`);
      }
    }
    const t: CardTreasure = { cardId: card.id, name: shortName(card), milestones: ms, capsNearlyUsed, reminders };
    if (wc.pointsBalance != null) {
      const routes = routesFor(card, wc);
      t.pointsBalance = { amount: wc.pointsBalance, currency: card.reward_currency.name ?? 'points', routes: routeValues(routes, wc.pointsBalance, defaultRoute(routes, wc)) };
    }
    if (wc.cashbackBalanceInr != null) t.cashbackBalanceInr = wc.cashbackBalanceInr;
    return t;
  });
  const coupons = couponSummary(opts.coupons ?? [], date);
  const reminders: string[] = [];
  const unscratched = Object.entries(coupons.unscratchedBySource);
  if (unscratched.length) reminders.push(`Unscratched: ${unscratched.map(([s, n]) => `${n} on ${s === 'gpay' ? 'Google Pay' : s}`).join(', ')}`);
  for (const c of coupons.expiringSoon) reminders.push(`${c.code ? `Code ${c.code}` : c.title} expires on ${c.expiresOn}`);
  for (const c of cards) reminders.push(...c.reminders);
  const toConfirm = assumptions.filter((a) => a.confidence === 'low');
  if (toConfirm.length) reminders.push(`${toConfirm.length} assumptions need your confirmation`);
  return { cards, coupons, reminders, toConfirm };
}
