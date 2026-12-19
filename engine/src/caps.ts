// Cap definitions for a rule, with the user's corrections applied.

import type { CapUnit, CatalogueCard, CatalogueRule, Period, ResolvedTxn, WalletCard } from './types.js';
import { RULE_PATCHES, num } from './interpretations.js';
import { periodKey } from './normalize.js';

export interface CapDef {
  id: string;
  amount: number;
  unit: CapUnit;
  period: Period;
  /** Where the amount came from. */
  source: 'catalogue' | 'user';
  /** The override key that corrects this cap. */
  overrideKey: string;
  ruleId: string;
}

export function capsFor(
  rule: CatalogueRule,
  card: CatalogueCard,
  txn: Pick<ResolvedTxn, 'merchantId'>,
  warnings: string[],
  wc?: WalletCard,
): CapDef[] {
  const patch = RULE_PATCHES[rule.rule_id];
  const base = (id: string, amount: number, unit: CapUnit, period: Period, overrideKey: string): CapDef => {
    const o = wc?.capOverrides?.[overrideKey];
    return { id, amount: o ?? amount, unit, period, source: o != null ? 'user' : 'catalogue', overrideKey, ruleId: rule.rule_id };
  };
  if (patch?.cap) return [base(rule.rule_id, patch.cap.amount, patch.cap.unit, patch.cap.period, rule.rule_id)];
  const c = rule.cap;
  if (!c) {
    const o = wc?.capOverrides?.[rule.rule_id];
    return o != null ? [base(rule.rule_id, o, 'inr', 'statement_cycle', rule.rule_id)] : [];
  }
  if (typeof c.amount !== 'number' || !['inr', 'points', 'spend_inr'].includes(c.unit)) {
    warnings.push(`Cap (${c.amount} ${c.unit}) isn't supported yet, so it was ignored`);
    return [];
  }
  const unit = c.unit as CapUnit;
  const out: CapDef[] = [];
  const sw = c.shared_with ?? '';
  const overall = sw.match(/overall\s*₹\s*([\d,]+)/i);
  const sharers = sw ? card.rules.filter((r) => r.cap?.shared_with === sw) : [];
  if (c.group) {
    out.push(base(`group:${c.group}`, c.amount, unit, c.period, `group:${c.group}`));
  } else if (/per partner/i.test(sw)) {
    out.push(base(`${rule.rule_id}@${txn.merchantId ?? 'unknown'}`, c.amount, unit, c.period, rule.rule_id));
  } else if (!overall && sharers.length > 1) {
    out.push(base(`${card.id}#shared:${sharers.map((r) => r.rule_id).join('+')}`, c.amount, unit, c.period, rule.rule_id));
  } else {
    out.push(base(rule.rule_id, c.amount, unit, c.period, rule.rule_id));
  }
  if (overall) out.push(base(`${card.id}#overall`, num(overall[1]), unit, c.period, 'overall'));
  return out;
}

export const capKey = (cap: Pick<CapDef, 'id' | 'period'>, date: Date, wc?: WalletCard) => `cap|${cap.id}|${periodKey(cap.period, date, wc)}`;
