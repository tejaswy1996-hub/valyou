import type {
  Assumption,
  Catalogue,
  CatalogueCard,
  CatalogueRule,
  Confidence,
  LedgerCharge,
  Option,
  Period,
  PickResult,
  Profile,
  Rail,
  ResolvedTxn,
  Strategy,
  TxnInput,
  Usage,
  Wallet,
  WalletCard,
} from './types.js';
import { findMerchant, merchantFromLink, merchantMatches, normName, parenNote, type Merchant } from './merchants.js';
import { inr, normCategories, pct, periodKey, periodWord, walletNetworks } from './normalize.js';
import {
  CATEGORY_CARD_FEES,
  FUEL_SURCHARGE_PCT,
  GST,
  POP_BANK_UPI,
  RULE_FIXES,
  RULE_PATCHES,
  UPI_APP_CHANNELS,
  dccMarkup,
  forexMarkup,
  fuelWaiver,
  ruleNetworks,
  shortName,
} from './interpretations.js';
import { capKey, capsFor } from './caps.js';
import { UNIT_ROUNDING, basisText, defaultRoute, routeValues, routesFor, type RouteDef } from './redemption.js';
import { timelineFor, timelineText } from './timeline.js';
import { evaluateMilestones, spendKey } from './milestones.js';
import { capAssumptions, dccAssumption, forexAssumption, redemptionAssumption, timelineAssumptions } from './assumptions.js';
import { applicableCoupons, extractUrl, merchantsInText, type CouponItem, type CouponMatch } from './coupons.js';

const FUEL_MCC = ['5541', '5542', '5983'];
const SPEND_PERIODS: Period[] = ['statement_cycle', 'calendar_month', 'calendar_quarter', 'card_year'];
const CONF_ORDER: Confidence[] = ['low', 'medium', 'high'];
const minConf = (a: Confidence, b: Confidence): Confidence =>
  CONF_ORDER.indexOf(a) <= CONF_ORDER.indexOf(b) ? a : b;

export function emptyUsage(): Usage {
  return { caps: {}, spend: {}, sources: {} };
}

// ---------------------------------------------------------------- transaction

/** Amount in free text: "₹26,754", "Rs 2399", "26754 LIC", "fare is ₹87.50". */
export function amountFromText(text: string): number | undefined {
  const m =
    text.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i) ??
    text.match(/\b(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{2,7}(?:\.\d{1,2})?)\b/);
  if (!m) return undefined;
  const v = Number(m[1].replace(/,/g, ''));
  return v > 0 ? v : undefined;
}

export function resolveTxn(input: TxnInput): ResolvedTxn {
  const notes: string[] = [];
  let amountInr = input.amountInr;
  let link = input.link;
  let merchantName = input.merchant;
  if (input.text) {
    if (!link) link = extractUrl(input.text);
    if (!merchantName && !link) merchantName = merchantsInText(input.text)[0];
    if (!(amountInr > 0)) {
      const a = amountFromText(input.text.replace(/https?:\/\/\S+/g, ''));
      if (a) amountInr = a;
    }
  }
  if (!(amountInr > 0)) throw new Error('amountInr must be a positive number');
  let merchant: Merchant | undefined;
  if (link) {
    merchant = merchantFromLink(link);
    if (!merchant) notes.push("Didn't recognise this site, so treated it as general online shopping");
  }
  if (!merchant && merchantName) {
    merchant = findMerchant(merchantName);
    if (!merchant) notes.push(`Don't know "${merchantName}" yet, so only general card rules were used`);
  }
  const channel = input.channel ?? (link ? 'online' : merchant?.channel ?? (merchant ? 'online' : 'in_store'));
  const international = input.international ?? merchant?.international ?? false;
  const dcc = !!merchant?.foreignBilledInInr && input.international !== false;
  if (dcc) notes.push(`${merchant!.name} is a foreign company billing in rupees, so cards may add a DCC / cross-border fee`);
  const defaultAccepts =
    channel === 'p2p' ? { card: false, upi: true } : international ? { card: true, upi: false } : { card: true, upi: true };
  return {
    amountInr,
    merchantId: merchant?.id,
    merchantName: merchant?.name ?? merchantName,
    channel,
    accepts: {
      card: channel === 'p2p' ? false : input.accepts?.card ?? defaultAccepts.card,
      upi: input.accepts?.upi ?? defaultAccepts.upi,
    },
    categories: normCategories([...(merchant?.categories ?? []), ...(input.categories ?? [])]),
    mcc: input.mcc ?? merchant?.mcc,
    international,
    via: input.via ?? merchant?.via,
    date: input.date ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(input.date) ? `${input.date}T12:00:00+05:30` : input.date) : new Date(),
    onlyCards: merchant?.onlyCards,
    dcc,
    notes,
  };
}

// ---------------------------------------------------------------- rule matching

interface Ctx {
  txn: ResolvedTxn;
  card: CatalogueCard;
  wc: WalletCard;
  network: string;
  rail: Rail;
  upiApp?: string;
  usage: Usage;
  profile?: Profile;
  coupons?: CouponMatch[];
}

interface Match {
  rule: CatalogueRule;
  spec: number;
  stack: boolean;
  effPct: number;
  notes: string[];
  conf: Confidence;
  patched: boolean;
}

function channelMatch(value: string, ctx: Ctx): number | null {
  const v = value.toLowerCase().trim();
  const { txn, rail, network } = ctx;
  if (v === 'online') return txn.channel === 'online' && rail === 'card' ? 10 : null;
  if (['offline', 'offline pos', 'pos', 'in-store'].includes(v)) return txn.channel === 'in_store' && rail === 'card' ? 10 : null;
  if (v === 'upi' || v === 'upi via rupay') return rail === 'rupay_upi' ? 20 : null;
  if (v === 'rupay card') return network === 'RuPay' && rail !== 'bank_upi' ? 20 : null;
  if (UPI_APP_CHANNELS[v]) return rail === 'rupay_upi' && ctx.upiApp === UPI_APP_CHANNELS[v] ? 40 : null;
  if (txn.via && normName(txn.via) === normName(value)) return 40;
  return null;
}

function matchRule(rule: CatalogueRule, ctx: Ctx): Match | null {
  const patch = RULE_PATCHES[rule.rule_id];
  const fix = RULE_FIXES[rule.rule_id];
  const effPct = patch?.effectivePctByNetwork
    ? patch.effectivePctByNetwork[ctx.network] ?? null
    : patch?.effectivePct ?? rule.rate.effective_pct;
  if (effPct == null) return null;
  const nets = ruleNetworks(rule);
  if (nets && !nets.includes(ctx.network)) return null;
  const { txn } = ctx;
  const values = rule.applies_to.values ?? [];
  const notes: string[] = [];
  let conf = fix?.confidence ?? rule.confidence;
  let spec: number | null = null;

  switch (rule.applies_to.type) {
    case 'all':
      spec = 0;
      break;
    case 'channel':
      for (const v of values) {
        const s = channelMatch(v, ctx);
        if (s != null) spec = Math.max(spec ?? -1, s);
      }
      break;
    case 'category': {
      const cats = normCategories(values);
      if (cats.includes('international')) {
        if (txn.international) spec = 30;
      } else if (cats.some((c) => txn.categories.includes(c))) spec = 30;
      break;
    }
    case 'merchant': {
      const m = txn.merchantId ? findMerchant(txn.merchantId) : undefined;
      const hit = m && values.find((v) => merchantMatches(m, v));
      if (hit) {
        spec = 50;
        const note = parenNote(hit);
        if (note) notes.push(`Only counts for ${m!.name} ${note}`);
      }
      break;
    }
    case 'user_choice': {
      const m = txn.merchantId ? findMerchant(txn.merchantId) : undefined;
      const chosen = (ctx.wc.choices ?? []).map((c) => c.toLowerCase());
      for (const v of values) {
        if (!chosen.includes(v.toLowerCase())) continue;
        if (m && v.split('+').some((part) => merchantMatches(m, part.trim()))) spec = 50;
      }
      break;
    }
    case 'dynamic_top2': {
      const top2 = normCategories(ctx.wc.top2Categories);
      if (top2.some((c) => txn.categories.includes(c))) {
        spec = 30;
        conf = 'low';
        notes.push('Bonus depends on this being one of your top 2 categories this month');
      }
      break;
    }
    default:
      return null;
  }
  if (spec == null) return null;
  if (patch) {
    notes.push(patch.note);
    conf = minConf(conf, 'medium');
  }
  return { rule, spec, stack: !!(rule.stacks || patch?.stack), effPct, notes, conf, patched: !!patch };
}

function exclusionHit(card: CatalogueCard, txn: ResolvedTxn, best: Match | undefined): string | null {
  for (const ex of card.exclusions ?? []) {
    const cats = normCategories([ex.category]);
    const catHit = cats.some((c) => (c === 'international' ? txn.international : txn.categories.includes(c)));
    const mccHit = !!txn.mcc && (ex.mcc ?? []).includes(txn.mcc);
    if (!catHit && !mccHit) continue;
    if (best && best.spec >= 30 && best.rule.applies_to.type !== 'dynamic_top2') {
      const ruleCats = normCategories(best.rule.applies_to.values);
      if (best.spec === 50 || cats.some((c) => ruleCats.includes(c))) continue;
    }
    return cats[0] ?? ex.category;
  }
  return null;
}

// ---------------------------------------------------------------- caps

interface Earned {
  rewardCat: number; // in catalogue ₹ value
  ledger: LedgerCharge[];
  capLeft?: Option['capLeft'];
  capLimited: boolean;
  capExhausted: boolean;
  capIds: string[];
}

function earn(m: Match, ctx: Ctx, amount: number, warnings: string[]): Earned {
  const { card, wc, txn, usage } = ctx;
  const valueInr = card.reward_currency.value_inr ?? 1;
  const caps = capsFor(m.rule, card, txn, warnings, wc);
  let eligible = amount;
  for (const cap of caps.filter((c) => c.unit === 'spend_inr')) {
    eligible = Math.min(eligible, Math.max(0, cap.amount - (usage.caps[capKey(cap, txn.date, wc)] ?? 0)));
  }
  let reward = (eligible * m.effPct) / 100;
  const uncapped = (amount * m.effPct) / 100;
  for (const cap of caps.filter((c) => c.unit !== 'spend_inr')) {
    const left = Math.max(0, cap.amount - (usage.caps[capKey(cap, txn.date, wc)] ?? 0));
    reward = Math.min(reward, cap.unit === 'points' ? left * valueInr : left);
  }
  const ledger: LedgerCharge[] = [];
  let capLeft: Option['capLeft'];
  let tightest = Infinity;
  for (const cap of caps) {
    const key = capKey(cap, txn.date, wc);
    const charge = cap.unit === 'spend_inr' ? eligible : cap.unit === 'points' ? reward / valueInr : reward;
    if (charge > 0) ledger.push({ key, amount: round2(charge) });
    const leftAfter = Math.max(0, cap.amount - (usage.caps[key] ?? 0) - charge);
    const leftInr = cap.unit === 'spend_inr' ? (leftAfter * m.effPct) / 100 : cap.unit === 'points' ? leftAfter * valueInr : leftAfter;
    if (leftInr < tightest) {
      tightest = leftInr;
      capLeft = { amount: round2(leftAfter), unit: cap.unit, period: cap.period, inr: round2(leftInr) };
    }
  }
  return {
    rewardCat: reward,
    ledger,
    capLeft,
    capLimited: reward < uncapped - 0.005,
    capExhausted: caps.length > 0 && reward <= 0.005 && uncapped > 0,
    capIds: caps.map((c) => c.id),
  };
}

function thresholdExtra(ctx: Ctx, base: Match, amount: number): number {
  if (base.spec !== 0) return 0;
  let extra = 0;
  for (const r of ctx.card.rules.filter((x) => x.applies_to.type === 'threshold')) {
    const m = (r.applies_to.values ?? [])[0]?.match(/beyond ₹([\d,]+) in calendar month/i);
    if (!m || r.rate.effective_pct == null) continue;
    const t = Number(m[1].replace(/,/g, ''));
    const before = ctx.usage.spend[spendKey(ctx.card.id, 'calendar_month', ctx.txn.date, ctx.wc)] ?? 0;
    const above = Math.max(0, before + amount - t) - Math.max(0, before - t);
    extra += (above * (r.rate.effective_pct - base.effPct)) / 100;
  }
  return Math.max(0, extra);
}

// ---------------------------------------------------------------- evaluate one option

function verificationConf(card: CatalogueCard): Confidence {
  return card.verification_level === 'official' ? 'high' : card.verification_level === 'official_partial' ? 'medium' : 'low';
}

function railLabel(card: CatalogueCard, network: string, multiNet: boolean, rail: Rail, upiApp?: string) {
  const name = shortName(card);
  if (rail === 'rupay_upi') return `${name}${multiNet ? ' RuPay' : ''} on UPI${upiApp ? ` (${upiApp})` : ''}`;
  return multiNet ? `${name} ${network}` : name;
}

function unitsText(units: number, currency: string) {
  const u = units >= 100 ? Math.round(units) : Math.round(units * 10) / 10;
  return `${u.toLocaleString('en-IN')} ${currency}`;
}

/** Value of `units` reward units: headline (default route), cash-only, goal lens. */
function valueUnits(routes: RouteDef[], used: RouteDef, units: number, goalTravel: boolean, goalUsable: boolean, goalBoost = 0) {
  const cashRoute = routes.filter((r) => r.cashLike).sort((a, b) => b.inrPerUnit[0] - a.inrPerUnit[0])[0];
  const travelRoute = routes.filter((r) => r.travel).sort((a, b) => b.inrPerUnit[1] - a.inrPerUnit[1])[0];
  const headline = units * used.inrPerUnit[0];
  const cash = cashRoute ? units * cashRoute.inrPerUnit[0] : null;
  let goal = headline;
  if (goalTravel) {
    if (travelRoute && goalUsable) goal = Math.max(units * travelRoute.inrPerUnit[1] * (1 + goalBoost / 100), cash ?? 0);
    else goal = cash ?? headline; // posts after the goal: still worth its usual value later, just no goal weight
  }
  return { headline, cash, goal };
}

function evaluate(ctx: Ctx, multiNet: boolean): Option {
  const { card, wc, txn, rail, profile } = ctx;
  const amount = txn.amountInr;
  const warnings: string[] = [];
  const parts: string[] = [];
  const catValue = card.reward_currency.value_inr ?? 1;
  const label = railLabel(card, ctx.network, multiNet, rail, ctx.upiApp);
  const ledger: LedgerCharge[] = [];
  const ruleIds: string[] = [];
  const capIds: string[] = [];

  const matches = card.rules.map((r) => matchRule(r, ctx)).filter((m): m is Match => !!m);
  const main = matches.filter((m) => !m.stack).sort((a, b) => b.spec - a.spec || b.effPct - a.effPct)[0];
  const stacks = matches.filter((m) => m.stack);
  const excludedCat = exclusionHit(card, txn, main);

  let conf: Confidence = main ? main.conf : verificationConf(card);
  let rewardCat = 0;
  let capLeft: Option['capLeft'];
  let counts = false;

  const runStacks = (onlyExcludedOk: string | null) => {
    for (const m of stacks) {
      const fix = RULE_FIXES[m.rule.rule_id];
      if (onlyExcludedOk && !fix?.earnsOnExcluded?.includes(onlyExcludedOk)) continue;
      if (m.rule.min_txn_inr && amount < m.rule.min_txn_inr) continue;
      const e = earn(m, ctx, amount, warnings);
      rewardCat += e.rewardCat;
      ledger.push(...e.ledger);
      capIds.push(...e.capIds);
      ruleIds.push(m.rule.rule_id);
      warnings.push(...m.notes);
      if (m.rule.flag && !fix) warnings.push(m.rule.flag);
      if (fix) warnings.push(fix.note);
      if (e.rewardCat > 0) conf = minConf(conf, m.conf);
      if (onlyExcludedOk && e.rewardCat > 0) parts.push(`the ${ctx.upiApp ?? 'app'} still gives its coins`);
    }
  };

  if (excludedCat) {
    parts.push(`no rewards on ${excludedCat}`);
    conf = minConf(verificationConf(card), 'high');
    runStacks(excludedCat);
  } else if (!main) {
    parts.push('no reward rule covers this');
  } else if (main.effPct === 0) {
    parts.push(`no rewards (${(main.rule.label ?? 'card rule').replace(/^./, (c) => c.toLowerCase())})`);
    ruleIds.push(main.rule.rule_id);
    warnings.push(...main.notes);
    counts = true;
  } else if (main.rule.min_txn_inr && amount < main.rule.min_txn_inr) {
    parts.push(`earns nothing under ${inr(main.rule.min_txn_inr)}`);
    ruleIds.push(main.rule.rule_id);
    counts = true;
    runStacks(null);
  } else {
    const e = earn(main, ctx, amount, warnings);
    rewardCat += e.rewardCat;
    ledger.push(...e.ledger);
    capIds.push(...e.capIds);
    ruleIds.push(main.rule.rule_id);
    warnings.push(...main.notes);
    if (main.rule.flag) warnings.push(main.rule.flag);
    capLeft = e.capLeft;
    if (e.capExhausted) parts.push(`cap used up ${periodWord(e.capLeft?.period ?? 'calendar_month')}`);
    else if (e.capLimited) parts.push(`only part of this earns: ${periodWord(e.capLeft?.period ?? 'calendar_month')}'s cap runs out`);
    runStacks(null);
    rewardCat += thresholdExtra(ctx, main, amount);
    if (rail === 'rupay_upi' && main.spec === 0 && !ruleNetworks(main.rule)?.includes('RuPay')) {
      warnings.push(`${shortName(card)} doesn't state a UPI rate; assumed the card rate`);
      conf = minConf(conf, 'medium');
    }
    counts = true;
  }

  // ---- Units and value
  const isCash = (card.reward_currency.name ?? '').toLowerCase() === 'cashback';
  const currency = card.reward_currency.name ?? 'points';
  let units = rewardCat / catValue;
  const rounding = UNIT_ROUNDING[card.id];
  if (rounding && units > 0) {
    const r = rounding === 'floor' ? Math.floor(units + 1e-9) : Math.round(units);
    rewardCat = r * catValue;
    units = r;
  }

  const routes = routesFor(card, wc);
  const used = defaultRoute(routes, wc);
  const tl = timelineFor(txn.date, amount, wc, card.card_type !== 'debit', profile);
  const goal = profile?.goal;
  const goalTravel = goal?.kind === 'travel';
  const goalUsable = !goal?.date || tl.statementDate <= goal.date;

  // Milestones (value of units crossed now goes into the reward)
  const ms = evaluateMilestones(card, wc, ctx.usage, txn.date, amount, {
    upiApp: ctx.upiApp,
    merchantId: txn.merchantId,
    unitValueInr: used.inrPerUnit[0],
    counts,
  });
  let bonusUnits = 0;
  let bonusInr = 0;
  for (const h of ms.hits.filter((x) => x.crossesNow && x.unlocks === 'now' && x.benefitValueInr)) {
    const def = h; // benefit units are valued at the default route by evaluateMilestones
    bonusInr += def.benefitValueInr!;
    parts.push(`includes ${inr(def.benefitValueInr!)} for crossing the ${h.label}`);
  }
  if (bonusInr > 0 && used.inrPerUnit[0] > 0) bonusUnits = bonusInr / used.inrPerUnit[0];
  if (counts) {
    for (const p of SPEND_PERIODS) ledger.push({ key: spendKey(card.id, p, txn.date, wc), amount });
    if (ctx.upiApp) for (const p of SPEND_PERIODS) ledger.push({ key: spendKey(card.id, p, txn.date, wc, ctx.upiApp), amount });
  }
  units += bonusUnits;

  const onGoalCard = !goal?.cardId || goal.cardId === card.id;
  const v = valueUnits(routes, used, units, goalTravel && onGoalCard, goalUsable, goal?.boostPct ?? 0);
  if (goalTravel && !onGoalCard && !isCash) v.goal = v.cash ?? 0;
  if (goalTravel && !goalUsable && routes.some((r) => r.travel) && units > 0)
    warnings.push(`These ${currency} post on ${tl.statementDate}, after ${goal!.label} (${goal!.date})`);
  const reward = isCash ? units * used.inrPerUnit[0] : v.headline;
  const cashValue = isCash ? reward : v.cash;
  if (wc.pointValueInr != null && reward > 0) warnings.push(`Using your value of ${inr(wc.pointValueInr)} per ${card.reward_currency.name ?? 'point'}`);
  if (!isCash && reward > 0 && !used.cashLike && used.id !== 'user') warnings.push(used.note ?? `Valued ${basisText(used)}; not cash`);

  // ---- Costs
  let cost = 0;
  let forexFee = 0;
  let dccFee = 0;
  const costParts: string[] = [];
  if (txn.dcc) {
    const d = dccMarkup(card);
    dccFee = (amount * d.pct * (1 + GST)) / 100;
    cost += dccFee;
    costParts.push(dccFee > 0 ? `minus ${inr(dccFee)} DCC fee (${d.pct}% + GST)` : 'no DCC fee');
    if (d.confidence !== 'high') conf = minConf(conf, d.confidence === 'low' ? 'medium' : d.confidence);
  } else if (txn.international) {
    const fx = forexMarkup(card);
    forexFee = (amount * fx.pct * (1 + GST)) / 100;
    cost += forexFee;
    costParts.push(forexFee > 0 ? `minus ${inr(forexFee)} forex markup (${fx.pct}% + GST)` : 'no forex markup');
    if (fx.assumed) {
      warnings.push(`Forex markup for ${shortName(card)} assumed at ${fx.pct}%`);
      conf = minConf(conf, 'medium');
    }
  }
  for (const c of txn.categories) {
    const feePct = CATEGORY_CARD_FEES[c];
    if (feePct) {
      const f = (amount * feePct) / 100;
      cost += f;
      costParts.push(`minus ${inr(f)} card fee on ${c} (${feePct}%)`);
    }
  }
  if (txn.categories.includes('fuel') || (txn.mcc && FUEL_MCC.includes(txn.mcc))) {
    const surcharge = (amount * FUEL_SURCHARGE_PCT) / 100;
    const gstOnSurcharge = surcharge * GST;
    const w = fuelWaiver(card);
    let waived = 0;
    if (w && (rail === 'card' || !w.cardRailOnly) && amount >= w.minInr && amount <= w.maxInr) {
      const key = `cap|${card.id}#fuel-waiver|${periodKey(w.period, txn.date, wc)}`;
      waived = Math.min(surcharge, Math.max(0, w.capInr - (ctx.usage.caps[key] ?? 0)));
      if (waived > 0) ledger.push({ key, amount: round2(waived) });
    }
    cost += surcharge - waived + gstOnSurcharge;
    costParts.push(
      waived >= surcharge - 0.005
        ? `${FUEL_SURCHARGE_PCT}% fuel surcharge waived (the ${inr(gstOnSurcharge)} GST on it isn't)`
        : `minus ${inr(surcharge - waived + gstOnSurcharge)} fuel surcharge incl. GST`,
    );
  }

  for (const f of card.flags ?? []) if (reward > 0 && /value|coin|earn rate|rates/i.test(f) && !/value is only realised/i.test(f)) warnings.push(f);

  const net = reward - cost;
  const cashNet = (cashValue ?? 0) - cost;
  const goalNet = (isCash ? reward : v.goal) - cost;

  // ---- Reason
  let head: string;
  if (reward > 0) {
    if (isCash) head = `${label}: ${pct((reward / amount) * 100)} cashback = ${inr(reward)}`;
    else {
      const alt = cashValue != null && Math.abs(cashValue - reward) > 0.005 ? `, ${inr(cashValue)} as cash` : cashValue == null ? ', not cash' : '';
      head = `${label}: ${unitsText(units, currency)} ≈ ${inr(reward)} ${basisText(used)}${alt}`;
    }
  } else head = `${label}: ${parts.shift() ?? 'no rewards'}`;
  const tail = [...parts, ...costParts];
  if (capLeft && reward > 0 && capLeft.inr > 0) {
    tail.push(
      capLeft.unit === 'spend_inr'
        ? `${inr(capLeft.amount)} of ${periodWord(capLeft.period)}'s spend limit left after this`
        : capLeft.unit === 'points'
          ? `${Math.round(capLeft.amount).toLocaleString('en-IN')} points (${inr(capLeft.inr)}) of ${periodWord(capLeft.period)}'s cap left after this`
          : `${inr(capLeft.amount)} of ${periodWord(capLeft.period)}'s cap left after this`,
    );
  } else if (capLeft && reward > 0 && capLeft.inr <= 0 && !parts.some((p) => p.includes('cap runs out'))) {
    tail.push(`this uses up ${periodWord(capLeft.period)}'s cap`);
  }
  let reason = head + (tail.length ? `. ${cap1(tail.join('; '))}` : '');
  if (cost > 0.005 && reward > 0) reason += `. Net ${inr(net)}`;
  if (cost > 0.005 && reward <= 0) reason += `. Costs you ${inr(cost)}`;

  // ---- Assumptions behind this option
  const assumptions: Assumption[] = [
    ...timelineAssumptions(card, wc),
    ...capAssumptions(card, wc, ctx.usage, txn.date, ruleIds),
  ];
  if (!isCash || routes.length > 1) assumptions.push(redemptionAssumption(card, wc));
  if (txn.dcc) assumptions.push(dccAssumption(card));
  else if (txn.international) {
    const fa = forexAssumption(card);
    if (fa) assumptions.push(fa);
  }

  const nearest = ms.hits[0];
  return {
    cardId: card.id,
    cardName: card.card_name,
    network: rail === 'rupay_upi' ? 'RuPay' : ctx.network,
    rail,
    upiApp: ctx.upiApp,
    label,
    rewardInr: round2(reward),
    costInr: round2(cost),
    netInr: round2(net),
    netPct: round2((net / amount) * 100),
    ruleIds,
    confidence: conf,
    reason: reason + '.',
    warnings: [...new Set(warnings)],
    capLeft,
    ledger,
    isCredit: card.card_type !== 'debit',
    cashInr: isCash ? round2(reward) : 0,
    points: isCash || units <= 0 ? null : { amount: round2(units), currency, valueInr: round2(reward), cashValueInr: cashValue == null ? null : round2(cashValue) },
    cashNetInr: round2(cashNet),
    valueBasis: isCash ? 'as statement credit' : basisText(used),
    routes: units > 0 ? routeValues(routes, units, used) : [],
    valueRangeInr: rangeOf(isCash ? [reward, reward] : routes.flatMap((r) => r.inrPerUnit.map((x) => units * x)), cost),
    freeDays: tl.freeDays,
    statementDate: tl.statementDate,
    dueDate: tl.dueDate,
    timeline: tl,
    forexFeeInr: round2(forexFee),
    dccFeeInr: round2(dccFee),
    milestones: ms.hits,
    milestone: nearest
      ? { label: nearest.label, spendInr: nearest.thresholdInr, progressInr: nearest.spentAfterInr, unlocksText: nearest.unlocksText }
      : null,
    perks: ms.perks,
    assumptions,
    goalValueInr: round2(goalNet),
    couponIds: couponIdsFor(ctx.coupons, rail, card.id),
  };
}

function couponIdsFor(coupons: CouponMatch[] | undefined, rail: Rail, cardId: string | null): string[] {
  if (!coupons) return [];
  return coupons
    .filter((m) => {
      const p = m.coupon.payWith;
      if (!p) return true;
      if (p.rail === 'upi' && rail === 'card') return false;
      if (p.rail === 'card' && rail !== 'card') return false;
      if (p.cardIds && (!cardId || !p.cardIds.includes(cardId))) return false;
      return true;
    })
    .map((m) => m.coupon.id);
}

function baseNonCard(txn: ResolvedTxn, profile: Profile | undefined, coupons: CouponMatch[] | undefined) {
  const tl = timelineFor(txn.date, txn.amountInr, null, false, profile);
  return {
    cashInr: 0,
    points: null,
    cashNetInr: 0,
    valueBasis: 'no rewards',
    routes: [],
    valueRangeInr: { low: 0, high: 0 },
    freeDays: 0,
    statementDate: tl.payDate,
    dueDate: tl.payDate,
    timeline: tl,
    forexFeeInr: 0,
    dccFeeInr: 0,
    milestones: [],
    milestone: null,
    perks: [],
    assumptions: [],
    goalValueInr: 0,
    couponIds: couponIdsFor(coupons, 'bank_upi', null),
  };
}

function bankUpiOption(txn: ResolvedTxn, profile?: Profile, coupons?: CouponMatch[]): Option {
  return {
    cardId: null,
    cardName: 'Bank account UPI',
    rail: 'bank_upi',
    label: 'Bank UPI',
    rewardInr: 0,
    costInr: 0,
    netInr: 0,
    netPct: 0,
    ruleIds: [],
    confidence: 'high',
    reason:
      txn.channel === 'p2p'
        ? 'Bank UPI: credit cards on UPI only work for merchants, not people.'
        : 'Bank UPI: no rewards, but no fees either.',
    warnings: [],
    ledger: [],
    isCredit: false,
    ...baseNonCard(txn, profile, coupons),
  };
}

/** Bank-account UPI through the POP app: 2 coins/₹100, max 50 coins a payment. */
function popBankUpiOption(txn: ResolvedTxn, profile?: Profile, coupons?: CouponMatch[]): Option | null {
  if (txn.channel === 'p2p') return null;
  const coins = Math.min((txn.amountInr * POP_BANK_UPI.coinsPer100) / 100, POP_BANK_UPI.maxCoinsPerPayment);
  if (coins <= 0) return null;
  const routes = routesFor(null);
  const used = defaultRoute(routes);
  const value = coins * used.inrPerUnit[0];
  return {
    cardId: null,
    cardName: 'Bank account UPI in the POP app',
    rail: 'bank_upi',
    upiApp: 'POP app',
    label: 'Bank UPI (POP app)',
    rewardInr: round2(value),
    costInr: 0,
    netInr: round2(value),
    netPct: round2((value / txn.amountInr) * 100),
    ruleIds: [],
    confidence: POP_BANK_UPI.confidence,
    reason: `Bank UPI (POP app): ${unitsText(coins, 'POPcoins')} ≈ ${inr(value)} ${basisText(used)}${coins >= POP_BANK_UPI.maxCoinsPerPayment ? ' (50-coin limit per payment)' : ''}.`,
    warnings: [POP_BANK_UPI.note],
    ledger: [],
    isCredit: false,
    ...baseNonCard(txn, profile, coupons),
    points: { amount: round2(coins), currency: 'POPcoins', valueInr: round2(value), cashValueInr: round2(value) },
    cashNetInr: round2(value),
    valueBasis: basisText(used),
    routes: routeValues(routes, coins, used),
    valueRangeInr: rangeOf(routes.flatMap((r) => r.inrPerUnit.map((x) => coins * x)), 0),
    goalValueInr: round2(value),
  };
}

// ---------------------------------------------------------------- pick

export interface PickOptions {
  /** Gap (₹) at or below which the runner-up counts as close. Default: max(₹5, 25% of the pick, 0.5% of amount). */
  closeGapInr?: number;
  /** Salary day, goal, float rate, known bills. */
  profile?: Profile;
  /** Which lens picks `pick`. Default 'value' (rewards at your redemption route, minus fees). */
  strategy?: Strategy;
  /** The user's coupon wallet; applicable ones come back in result.coupons. */
  coupons?: CouponItem[];
}

function compareBy(key: 'netInr' | 'cashNetInr' | 'goalValueInr') {
  return (a: Option, b: Option): number => {
    const d = b[key] - a[key];
    if (Math.abs(d) > 0.01) return d;
    if (a.isCredit !== b.isCredit) return a.isCredit ? -1 : 1;
    const c = CONF_ORDER.indexOf(b.confidence) - CONF_ORDER.indexOf(a.confidence);
    if (c) return c;
    return (a.rail === 'card' ? 0 : 1) - (b.rail === 'card' ? 0 : 1);
  };
}

/** Time lens: most interest-free days, then most salaries before the bill is due, then value. Costs above ₹1 lose. */
function compareTime(a: Option, b: Option): number {
  const fee = (o: Option) => (o.netInr < -1 ? 1 : 0);
  if (fee(a) !== fee(b)) return fee(a) - fee(b);
  const s = (b.timeline.salariesBeforeDue ?? 0) - (a.timeline.salariesBeforeDue ?? 0);
  if (b.freeDays !== a.freeDays) return b.freeDays - a.freeDays;
  if (s) return s;
  return compareBy('netInr')(a, b);
}

export function pickCard(
  input: TxnInput,
  wallet: Wallet,
  catalogue: Catalogue,
  usage: Usage = emptyUsage(),
  opts: PickOptions = {},
): PickResult {
  const txn = resolveTxn(input);
  const profile = opts.profile;
  const coupons = opts.coupons ? applicableCoupons(opts.coupons, txn) : [];
  const byId = new Map(catalogue.cards.map((c) => [c.id, c]));
  const options: Option[] = [];

  for (const wc of wallet.cards) {
    const card = byId.get(wc.card_id);
    if (!card) {
      txn.notes.push(`Card "${wc.card_id}" isn't in the catalogue, so it was skipped`);
      continue;
    }
    if (txn.onlyCards && !txn.onlyCards.includes(card.id)) continue;
    const nets = walletNetworks(wc, card.networks);
    const multiNet = nets.length > 1 && new Set(nets).size > 1 && nets.includes('RuPay');
    const base = { txn, card, wc, usage, profile, coupons };
    if (txn.accepts.card && txn.channel !== 'p2p') {
      for (const network of nets) options.push(evaluate({ ...base, network, rail: 'card' }, multiNet));
    }
    if (txn.accepts.upi && txn.channel !== 'p2p' && card.card_type !== 'debit' && nets.includes('RuPay')) {
      options.push(evaluate({ ...base, network: 'RuPay', rail: 'rupay_upi' }, multiNet));
      const apps = new Set(
        card.rules
          .flatMap((r) => (r.applies_to.type === 'channel' ? r.applies_to.values ?? [] : []))
          .map((v) => UPI_APP_CHANNELS[v.toLowerCase().trim()])
          .filter(Boolean),
      );
      for (const app of apps) options.push(evaluate({ ...base, network: 'RuPay', rail: 'rupay_upi', upiApp: app }, multiNet));
    }
  }
  if (wallet.bankUpi !== false && txn.accepts.upi && !txn.onlyCards) {
    options.push(bankUpiOption(txn, profile, coupons));
    const hasPop = wallet.cards.some((c) => c.card_id === 'yes-pop-club') || (wallet.upiApps ?? []).includes('pop');
    const pop = hasPop ? popBankUpiOption(txn, profile, coupons) : null;
    if (pop) options.push(pop);
  }
  if (!options.length) throw new Error('No way to pay this with the cards in the wallet');

  // Keep the best option per card, rail and app (Sapphiro Mastercard vs Amex earn the same).
  options.sort(compareBy('netInr'));
  const seen = new Set<string>();
  const deduped = options.filter((o) => {
    const k = `${o.cardId}|${o.rail}|${o.upiApp ?? ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const strategy: Strategy = opts.strategy ?? profile?.preference ?? 'value';
  const sorters: Record<Strategy, (a: Option, b: Option) => number> = {
    value: compareBy('netInr'),
    cash: compareBy('cashNetInr'),
    time: compareTime,
    goal: compareBy('goalValueInr'),
  };
  const best = [...deduped].sort(sorters[strategy]);
  const bestBy: PickResult['bestBy'] = {
    value: [...deduped].sort(sorters.value)[0],
    cash: [...deduped].sort(sorters.cash)[0],
    time: [...deduped].sort(sorters.time)[0],
  };
  if (profile?.goal) bestBy.goal = [...deduped].sort(sorters.goal)[0];

  const pick = best[0];
  const scoreKey = strategy === 'cash' ? 'cashNetInr' : strategy === 'goal' ? 'goalValueInr' : 'netInr';
  let runnerUp: PickResult['runnerUp'];
  if (best[1]) {
    const gap = round2(pick[scoreKey] - best[1][scoreKey]);
    const threshold = opts.closeGapInr ?? Math.max(5, 0.25 * Math.abs(pick[scoreKey]), 0.005 * txn.amountInr);
    runnerUp = { ...best[1], gapInr: gap, close: gap <= threshold };
  }

  let summary = pick.reason;
  if (pick.confidence === 'low') summary += ' Low confidence: check this card rule.';
  if (runnerUp && (runnerUp.close || pick.confidence === 'low')) {
    summary += ` Runner-up: ${runnerUp.label}, ${inr(runnerUp[scoreKey])}${runnerUp.gapInr > 0.01 ? ` (${inr(runnerUp.gapInr)} less)` : ' (same value)'}.`;
  }
  if (pick.isCredit && (profile?.salaryDay || pick.timeline.known)) summary += ` ${timelineText(pick.timeline)}.`;

  const groups: PickResult['groups'] = {
    best: pick,
    card: best.find((o) => o.rail === 'card'),
    upi: best.find((o) => o.rail !== 'card'),
  };

  const assumptions = dedupeAssumptions(best.flatMap((o) => o.assumptions));
  return { txn, pick, runnerUp, options: best, summary, bestBy, groups, assumptions, coupons, strategy };
}

function dedupeAssumptions(list: Assumption[]): Assumption[] {
  const seen = new Set<string>();
  return list.filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
}

// ---------------------------------------------------------------- ledger

/** Returns a new Usage with this payment counted against caps and milestone spend. */
export function recordPayment(usage: Usage, option: Pick<Option, 'ledger'>, source: 'app' | 'statement' = 'app'): Usage {
  const next: Usage = { caps: { ...usage.caps }, spend: { ...usage.spend }, sources: { ...(usage.sources ?? {}) } };
  for (const { key, amount } of option.ledger) {
    const bucket = key.startsWith('spend|') ? next.spend : next.caps;
    bucket[key] = round2((bucket[key] ?? 0) + amount);
    const prev = next.sources![key];
    // A key seeded by the user or a statement keeps that source; app payments only add on top.
    if (!prev || (prev === 'app' && source === 'statement')) next.sources![key] = source;
  }
  return next;
}

/**
 * Seed or correct how much of a rule's cap is used this period (e.g. from the bank app or a statement).
 * `used` is in the cap's own unit (₹ cashback, points, or ₹ spend). `which` = 'overall' sets the card-wide cap.
 */
export function setCapUsed(
  usage: Usage,
  catalogue: Catalogue,
  wallet: Wallet,
  ruleId: string,
  used: number,
  date: Date = new Date(),
  which: 'rule' | 'overall' = 'rule',
  source: 'user' | 'statement' = 'user',
): Usage {
  const cardId = ruleId.split('#')[0];
  const card = catalogue.cards.find((c) => c.id === cardId);
  const rule = card?.rules.find((r) => r.rule_id === ruleId);
  if (!card || !rule) throw new Error(`Unknown rule ${ruleId}`);
  const wc = wallet.cards.find((w) => w.card_id === cardId) ?? { card_id: cardId };
  const caps = capsFor(rule, card, {}, [], wc);
  const cap = which === 'overall' ? caps.find((c) => c.id.endsWith('#overall')) : caps[0];
  if (!cap) throw new Error(`${ruleId} has no ${which === 'overall' ? 'overall ' : ''}cap`);
  const key = capKey(cap, date, wc);
  return {
    caps: { ...usage.caps, [key]: used },
    spend: { ...usage.spend },
    sources: { ...(usage.sources ?? {}), [key]: source },
  };
}

/** Seed spend so far in a period (for milestones), e.g. Sapphiro spend this card year. */
export function setSpend(
  usage: Usage,
  wallet: Wallet,
  cardId: string,
  period: Period,
  spent: number,
  date: Date = new Date(),
  via?: string,
  source: 'user' | 'statement' = 'user',
): Usage {
  const wc = wallet.cards.find((w) => w.card_id === cardId) ?? { card_id: cardId };
  const key = spendKey(cardId, period, date, wc, via);
  return { caps: { ...usage.caps }, spend: { ...usage.spend, [key]: spent }, sources: { ...(usage.sources ?? {}), [key]: source } };
}

function rangeOf(values: number[], cost: number) {
  if (!values.length) return { low: round2(-cost), high: round2(-cost) };
  return { low: round2(Math.min(...values) - cost), high: round2(Math.max(...values) - cost) };
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}
function cap1(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
