// Every number the engine assumed, as an editable list: caps, how much of each cap is
// used this cycle (and whether that came from a statement, the user, or payments
// recorded in the app), statement and due days, redemption values, DCC fees.

import type { Assumption, Catalogue, CatalogueCard, Usage, Wallet, WalletCard } from './types.js';
import { capKey, capsFor } from './caps.js';
import { dccMarkup, forexMarkup, shortName } from './interpretations.js';
import { inr, periodWord } from './normalize.js';
import { defaultRoute, routesFor } from './redemption.js';
import { DEFAULT_GRACE_DAYS, statementDayOf } from './timeline.js';
import { spendKey, milestonesFor } from './milestones.js';

const unitWord = (u: string) => (u === 'inr' ? '₹ reward' : u === 'points' ? 'points' : '₹ spend');

export function capAssumptions(card: CatalogueCard, wc: WalletCard, usage: Usage, date: Date, ruleIds?: string[]): Assumption[] {
  const out: Assumption[] = [];
  const seen = new Set<string>();
  const name = shortName(card);
  for (const rule of card.rules) {
    if (ruleIds && !ruleIds.includes(rule.rule_id)) continue;
    for (const cap of capsFor(rule, card, {}, [], wc)) {
      if (seen.has(cap.id)) continue;
      seen.add(cap.id);
      const what = cap.id.endsWith('#overall') ? 'all cashback' : (rule.label ?? rule.rule_id).toLowerCase();
      const amt = cap.unit === 'points' ? `${cap.amount.toLocaleString('en-IN')} points` : inr(cap.amount);
      out.push({
        id: `cap:${cap.id}`,
        cardId: card.id,
        kind: 'cap',
        label: `${name} cap on ${what}: ${amt}${cap.unit === 'spend_inr' ? ' of spend' : ''} per ${periodWord(cap.period).replace('this ', '')}`,
        value: cap.amount,
        unit: unitWord(cap.unit),
        source: cap.source,
        confidence: cap.source === 'user' ? 'high' : rule.confidence,
        editable: true,
        fix: `wallet card capOverrides['${cap.overrideKey}']`,
      });
      const key = capKey(cap, date, wc);
      const used = usage.caps[key];
      const src = usage.sources?.[key];
      out.push({
        id: `cap_used:${cap.id}`,
        cardId: card.id,
        kind: 'cap_used',
        label:
          used == null
            ? `${name}: used so far ${periodWord(cap.period)} on ${what} — no data, assumed ₹0`
            : `${name}: used so far ${periodWord(cap.period)} on ${what}: ${cap.unit === 'points' ? `${used.toLocaleString('en-IN')} points` : inr(used)}`,
        value: used ?? 0,
        unit: unitWord(cap.unit),
        source: used == null ? 'engine' : src ?? 'app',
        confidence: used == null ? 'low' : src === 'statement' || src === 'user' ? 'high' : 'medium',
        editable: true,
        fix: `setCapUsed(usage, catalogue, wallet, '${rule.rule_id}', amount${cap.id.endsWith('#overall') ? ", date, 'overall'" : ''})`,
      });
    }
  }
  return out;
}

export function timelineAssumptions(card: CatalogueCard, wc: WalletCard): Assumption[] {
  if (card.card_type === 'debit') return [];
  const name = shortName(card);
  const sd = statementDayOf(wc);
  return [
    {
      id: `statement_day:${card.id}`,
      cardId: card.id,
      kind: 'statement_day',
      label: sd.known ? `${name} statement on the ${ordinal(sd.day)}` : `${name} statement day unknown — assumed month end`,
      value: sd.known ? sd.day : null,
      source: wc.statementDay || wc.cycleStartDay ? 'user' : 'engine',
      confidence: sd.known ? 'high' : 'low',
      editable: true,
      fix: 'wallet card statementDay',
    },
    {
      id: `due_day:${card.id}`,
      cardId: card.id,
      kind: 'due_day',
      label: wc.dueDay
        ? `${name} due on the ${ordinal(wc.dueDay)}`
        : `${name} due ${wc.graceDays ?? DEFAULT_GRACE_DAYS} days after the statement${wc.graceDays ? '' : ' (assumed)'}`,
      value: wc.dueDay ?? null,
      source: wc.dueDay || wc.graceDays ? 'user' : 'engine',
      confidence: wc.dueDay || wc.graceDays ? 'high' : 'low',
      editable: true,
      fix: 'wallet card dueDay',
    },
  ];
}

export function redemptionAssumption(card: CatalogueCard, wc: WalletCard): Assumption {
  const routes = routesFor(card, wc);
  const r = defaultRoute(routes, wc);
  return {
    id: `redemption:${card.id}`,
    cardId: card.id,
    kind: 'redemption',
    label: `${shortName(card)} rewards valued ${r.label.toLowerCase().startsWith('cashback') ? 'as cashback' : `via ${r.label}`}`,
    value: r.id,
    source: wc.redeemVia || wc.pointValueInr != null ? 'user' : 'engine',
    confidence: r.confidence,
    editable: routes.length > 1 || r.id !== 'statement',
    fix: `wallet card redeemVia (one of: ${routes.map((x) => x.id).join(', ')})`,
  };
}

export function dccAssumption(card: CatalogueCard): Assumption {
  const d = dccMarkup(card);
  return {
    id: `dcc:${card.id}`,
    cardId: card.id,
    kind: 'dcc',
    label: `${shortName(card)} fee on foreign merchants billed in ₹: ${d.pct}% + GST. ${d.note}`,
    value: d.pct,
    unit: '%',
    source: d.source === 'engine' ? 'engine' : d.source === 'user' ? 'user' : d.source === 'statement' ? 'statement' : 'catalogue',
    confidence: d.confidence,
    editable: true,
    fix: 'DCC_MARKUP in interpretations.ts (per card)',
  };
}

export function forexAssumption(card: CatalogueCard): Assumption | null {
  const fx = forexMarkup(card);
  if (!fx.assumed) return null;
  return {
    id: `forex:${card.id}`,
    cardId: card.id,
    kind: 'forex',
    label: `${shortName(card)} forex markup assumed ${fx.pct}%`,
    value: fx.pct,
    unit: '%',
    source: 'engine',
    confidence: 'medium',
    editable: true,
    fix: 'catalogue fees.forex_markup_pct',
  };
}

function variantAssumptions(card: CatalogueCard, wc: WalletCard): Assumption[] {
  if (!/unknown|assumed/i.test(wc.variant ?? '')) return [];
  return [
    {
      id: `variant:${card.id}`,
      cardId: card.id,
      kind: 'variant',
      label: `${card.card_name}: exact variant ${/unknown/i.test(wc.variant ?? '') ? 'unknown' : 'assumed'} (“${wc.variant}”), so its rates are a guess`,
      value: wc.variant ?? null,
      source: 'engine',
      confidence: 'low',
      editable: true,
      fix: 'wallet card card_id / variant',
    },
  ];
}

function milestoneSpendAssumptions(card: CatalogueCard, wc: WalletCard, usage: Usage, date: Date): Assumption[] {
  const out: Assumption[] = [];
  const done = new Set<string>();
  for (const ms of milestonesFor(card)) {
    const key = spendKey(card.id, ms.period, date, wc, ms.via);
    if (done.has(key)) continue;
    done.add(key);
    const v = usage.spend[key];
    out.push({
      id: `milestone_spend:${key}`,
      cardId: card.id,
      kind: 'milestone_spend',
      label: `${shortName(card)} spend ${periodWord(ms.period)}${ms.via ? ` via ${ms.via}` : ''}: ${v == null ? 'no data, assumed ₹0' : inr(v)}`,
      value: v ?? 0,
      unit: '₹',
      source: v == null ? 'engine' : usage.sources?.[key] ?? 'app',
      confidence: v == null ? 'low' : 'medium',
      editable: true,
      fix: `setSpend(usage, wallet, '${card.id}', '${ms.period}', amount${ms.via ? `, date, '${ms.via}'` : ''})`,
    });
  }
  return out;
}

/** The whole list for a wallet (for an "Assumptions" screen the user can correct). */
export function listAssumptions(wallet: Wallet, catalogue: Catalogue, usage: Usage = { caps: {}, spend: {} }, date: Date = new Date()): Assumption[] {
  const byId = new Map(catalogue.cards.map((c) => [c.id, c]));
  const out: Assumption[] = [];
  for (const wc of wallet.cards) {
    const card = byId.get(wc.card_id);
    if (!card) continue;
    out.push(...variantAssumptions(card, wc));
    out.push(...timelineAssumptions(card, wc));
    out.push(...capAssumptions(card, wc, usage, date));
    out.push(redemptionAssumption(card, wc));
    out.push(...milestoneSpendAssumptions(card, wc, usage, date));
    out.push(dccAssumption(card));
    const fx = forexAssumption(card);
    if (fx) out.push(fx);
  }
  return out;
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
