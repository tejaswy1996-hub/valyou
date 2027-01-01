// Engine 0.2: the owner's worked examples from the Dec 2026 feedback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pickCard,
  emptyUsage,
  setCapUsed,
  setSpend,
  recordPayment,
  listAssumptions,
  matchOfferToWallet,
  findCards,
  compareCheckoutOffers,
  emiSchedule,
  parseSharedCoupon,
  parseNotification,
  applicableCoupons,
  couponSummary,
  usageFromStatements,
  treasures,
  resolveTxn,
  timelineFor,
  type Profile,
} from '../src/index.js';
import { catalogue, wallet, datedWallet, DATE } from './helpers.js';

const profile: Profile = {
  salaryDay: 28,
  knownBills: [{ label: 'POP-CLUB bill', cardId: 'yes-pop-club', amountInr: 51000, dueDate: '2027-01-03' }],
};
const opt = (r: ReturnType<typeof pickCard>, label: string) => {
  const o = r.options.find((x) => x.label === label);
  assert.ok(o, `option ${label} missing`);
  return o!;
};

// ---------------------------------------------------------------- 1. Timeline

test('timeline: salary on the 28th, paying on 19 Dec (owner’s example)', () => {
  const r = pickCard({ amountInr: 2399, merchant: 'Claude', date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile });
  const scapia = opt(r, 'Scapia Visa');
  assert.equal(scapia.statementDate, '2026-12-25');
  assert.equal(scapia.dueDate, '2027-01-13');
  assert.equal(scapia.freeDays, 25);
  assert.equal(scapia.timeline.salaryDate, '2026-12-28');
  assert.equal(scapia.timeline.salariesBeforeDue, 1);
  assert.equal(scapia.timeline.salaryLoadInr, 51000); // the POP bill due 3 Jan lands on the same salary

  const icici = opt(r, 'Sapphiro');
  assert.equal(icici.statementDate, '2027-01-11');
  assert.equal(icici.dueDate, '2027-01-29');
  assert.equal(icici.freeDays, 41);
  assert.equal(icici.timeline.salaryDate, '2027-01-28');
  assert.equal(icici.timeline.salariesBeforeDue, 2);

  const pop = opt(r, 'POP-CLUB');
  assert.equal(pop.statementDate, '2027-01-15');
  assert.equal(pop.dueDate, '2027-02-03');
  assert.equal(pop.freeDays, 46);
  // Time lens: POP has the most days but costs a DCC fee here, so it goes to the longest fee-free card.
  assert.equal(r.bestBy.time.cardId, 'sbi-cashback');
  const shop = pickCard({ amountInr: 2399, merchant: 'Amazon', date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile });
  assert.equal(shop.bestBy.time.cardId, 'yes-pop-club');
  assert.equal(opt(shop, 'Bank UPI').freeDays, 0);
});

test('timeline: tomorrow vs a picked date; a payment on statement day goes on that statement', () => {
  const sc = datedWallet.cards.find((c) => c.card_id === 'federal-scapia')!;
  assert.equal(timelineFor(new Date('2026-12-25T10:00:00+05:30'), 100, sc, true).dueDate, '2027-01-13');
  assert.equal(timelineFor(new Date('2026-12-26T10:00:00+05:30'), 100, sc, true).dueDate, '2027-02-13');
  // Float value only when a rate is set
  assert.equal(timelineFor(new Date('2026-12-26T10:00:00+05:30'), 36500, sc, true, { floatRatePct: 7 }).floatValueInr, 343); // 49 days
});

test('timeline: unknown statement day is listed as an assumption, not hidden', () => {
  const r = pickCard({ amountInr: 1000, merchant: 'Amazon', date: DATE }, wallet, catalogue);
  const a = r.pick.assumptions.find((x) => x.kind === 'statement_day')!;
  assert.equal(a.confidence, 'low');
  assert.match(a.label, /unknown/);
  assert.equal(r.pick.timeline.known, false);
});

// ---------------------------------------------------------------- 2. Points vs cash

test('LIC ₹26,754: Sapphiro 267 points (as on the statement), shown as points with every route', () => {
  const r = pickCard({ amountInr: 26754, merchant: 'LIC', date: '2026-12-15' }, datedWallet, catalogue, emptyUsage(), { profile });
  assert.equal(r.pick.cardId, 'icici-sapphiro');
  assert.equal(r.pick.points?.amount, 267);
  assert.equal(r.pick.points?.currency, 'ICICI Reward Points');
  assert.equal(r.pick.points?.cashValueInr, 66.75);
  assert.equal(r.pick.cashInr, 0);
  assert.deepEqual(
    r.pick.routes.map((x) => x.id),
    ['statement', 'vouchers', 'intermiles'],
  );
  assert.deepEqual(r.pick.valueRangeInr, { low: 40.05, high: 80.1 });
  assert.match(r.pick.reason, /267 ICICI Reward Points ≈ ₹66\.8 as statement credit/);
  for (const id of ['sbi-cashback', 'federal-scapia', 'yes-pop-club']) {
    assert.match(r.options.find((o) => o.cardId === id)!.reason, /no rewards on insurance/);
  }
});

test('POP coins are never ₹1 each as cash: Zomato ₹300 → 30 coins ≈ ₹3 (POPshop up to ₹30, flagged)', () => {
  const r = pickCard({ amountInr: 300, merchant: 'Zomato', date: DATE }, wallet, catalogue);
  const pop = opt(r, 'POP-CLUB');
  assert.equal(pop.points?.amount, 30);
  assert.equal(pop.rewardInr, 3);
  const shop = pop.routes.find((x) => x.id === 'popshop')!;
  assert.deepEqual(shop.valueInr, { low: 3, high: 30 });
  assert.equal(shop.cashLike, false);
  assert.equal(shop.confidence, 'low');
});

test('POP-CLUB online ₹26,754 → 2,675 coins ≈ ₹267.5 as POP cashback (not ₹2,675)', () => {
  const r = pickCard({ amountInr: 26754, channel: 'online', date: DATE }, wallet, catalogue);
  const pop = opt(r, 'POP-CLUB');
  assert.equal(pop.points?.amount, 2675.4);
  assert.equal(pop.rewardInr, 267.54);
});

test('Scapia coins cannot become cash: cashValueInr is null and bestBy.cash ignores them', () => {
  const r = pickCard({ amountInr: 1000, merchant: 'Local restaurant', channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.points?.cashValueInr, null);
  assert.equal(r.pick.cashNetInr, 0);
  assert.equal(r.pick.valueBasis, 'as Scapia travel');
  assert.equal(r.bestBy.cash.cardId, 'sbi-cashback');
  const cashFirst = pickCard({ amountInr: 1000, merchant: 'Local restaurant', channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue, emptyUsage(), { profile: { preference: 'cash' } });
  assert.equal(cashFirst.pick.cardId, 'sbi-cashback');
  assert.equal(cashFirst.strategy, 'cash');
});

test('redeemVia changes the headline value: POPshop user sees POPshop value, still not cash', () => {
  const w = { ...wallet, cards: wallet.cards.map((c) => (c.card_id === 'yes-pop-club' ? { ...c, redeemVia: 'popshop' } : c)) };
  const r = pickCard({ amountInr: 300, merchant: 'Zomato', date: DATE }, w, catalogue);
  const pop = opt(r, 'POP-CLUB');
  assert.equal(pop.rewardInr, 3); // low end of POPshop range: never inflate
  assert.equal(pop.points?.cashValueInr, 3);
  assert.equal(pop.valueBasis, 'at POPshop value');
});

// ---------------------------------------------------------------- 3. Caps and assumptions

test('SBI caps: ₹2,000 online + ₹2,000 offline (₹4,000 total); used-so-far is an assumption until set', () => {
  const r = pickCard({ amountInr: 26754, channel: 'online', date: DATE }, wallet, catalogue);
  const sbi = r.pick;
  assert.equal(sbi.cardId, 'sbi-cashback');
  assert.equal(sbi.rewardInr, 1337.7);
  assert.match(sbi.reason, /₹662 of this cycle's cap left/);
  const capOnline = sbi.assumptions.find((a) => a.id === 'cap:sbi-cashback#1')!;
  assert.equal(capOnline.value, 2000);
  assert.equal(capOnline.source, 'catalogue');
  const overall = sbi.assumptions.find((a) => a.id === 'cap:sbi-cashback#overall')!;
  assert.equal(overall.value, 4000);
  const used = sbi.assumptions.find((a) => a.id === 'cap_used:sbi-cashback#1')!;
  assert.equal(used.source, 'engine');
  assert.match(used.label, /no data, assumed ₹0/);
});

test('cap corrections: capOverrides and setCapUsed show up as the user’s values', () => {
  const w = { ...wallet, cards: wallet.cards.map((c) => (c.card_id === 'sbi-cashback' ? { ...c, capOverrides: { 'sbi-cashback#1': 4000 } } : c)) };
  let usage = setCapUsed(emptyUsage(), catalogue, w, 'sbi-cashback#1', 500, new Date(DATE));
  const r = pickCard({ amountInr: 60000, channel: 'online', date: DATE }, w, catalogue, usage);
  const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
  assert.equal(sbi.rewardInr, 3000); // ₹4,000 overall − ₹500 used would allow 3,500; online cap 4,000 − 500 = 3,500; 5% of 60k = 3,000
  const cap = sbi.assumptions.find((a) => a.id === 'cap:sbi-cashback#1')!;
  assert.equal(cap.source, 'user');
  const used = sbi.assumptions.find((a) => a.id === 'cap_used:sbi-cashback#1')!;
  assert.equal(used.value, 500);
  assert.equal(used.source, 'user');
  usage = recordPayment(usage, sbi);
  assert.equal(usage.sources?.[sbi.ledger[0].key], 'user'); // a user-seeded key keeps its source
});

test('listAssumptions covers every card: variant, dates, caps, redemption, DCC', () => {
  const list = listAssumptions(wallet, catalogue, emptyUsage(), new Date(DATE));
  const kinds = new Set(list.map((a) => a.kind));
  for (const k of ['variant', 'statement_day', 'due_day', 'cap', 'cap_used', 'redemption', 'dcc', 'milestone_spend']) assert.ok(kinds.has(k as never), k);
  assert.ok(list.some((a) => a.kind === 'variant' && a.cardId === 'icici-debit-card'));
  assert.ok(list.every((a) => a.editable || a.kind === 'redemption'));
});

test('usage from statements: replaying purchases seeds caps and milestone spend, marked as statement', () => {
  const rows = [
    { card: 'icici-sapphiro', date: '2026-11-20', amount: 6582, kind: 'purchase', rail: 'card' as const, inp: { merchant: 'Amazon' } },
    { card: 'icici-sapphiro', date: '2026-11-25', amount: 2000, kind: 'refund' },
    { card: 'sbi-cashback', date: '2026-12-10', amount: 3000, kind: 'purchase', rail: 'card' as const, inp: { merchant: 'Amazon' } },
    { card: 'federal-scapia', date: '2026-12-10', amount: 800, kind: 'purchase', rail: 'rupay_upi' as const, payer: 'spouse', inp: { channel: 'in_store' as const } },
  ];
  const { usage, used, skipped } = usageFromStatements(rows, wallet, catalogue, { payer: 'owner' });
  assert.equal(used, 2);
  assert.equal(skipped.length, 1);
  const r = pickCard({ amountInr: 1000, merchant: 'Amazon', date: DATE }, wallet, catalogue, usage);
  const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
  const u = sbi.assumptions.find((a) => a.id === 'cap_used:sbi-cashback#1')!;
  assert.equal(u.value, 150);
  assert.equal(u.source, 'statement');
});

// ---------------------------------------------------------------- 4. Milestones

test('LIC on Sapphiro crosses ₹25,000 this quarter → BookMyShow BOGO unlocks next quarter', () => {
  const r = pickCard({ amountInr: 26754, merchant: 'LIC', date: '2026-12-15' }, wallet, catalogue);
  const hit = r.pick.milestones.find((m) => m.id === 'icici-sapphiro:bms-bogo')!;
  assert.equal(hit.crossesNow, true);
  assert.equal(hit.unlocks, 'next_period');
  assert.match(hit.unlocksText, /This payment unlocks buy one movie ticket/);
  assert.equal(r.pick.milestone?.label, 'BookMyShow buy-one-get-one');
});

test('BookMyShow checkout: Sapphiro shows whether BOGO is unlocked from last quarter’s spend', () => {
  const noData = pickCard({ amountInr: 1200, merchant: 'BookMyShow', date: DATE }, wallet, catalogue);
  assert.match(opt(noData, 'Sapphiro').perks[0], /needs ₹25,000 spend in the previous quarter/);
  const usage = setSpend(emptyUsage(), wallet, 'icici-sapphiro', 'calendar_quarter', 30000, new Date('2026-08-10T10:00:00+05:30'));
  const r = pickCard({ amountInr: 1200, merchant: 'BookMyShow', date: DATE }, wallet, catalogue, usage);
  assert.match(opt(r, 'Sapphiro').perks[0], /is unlocked on this card \(you spent ₹30,000 last quarter\)/);
});

test('reactive "close to" milestones: Scapia lounge needs ₹20k in the cycle', () => {
  const usage = setSpend(emptyUsage(), wallet, 'federal-scapia', 'statement_cycle', 17000, new Date(DATE));
  const r = pickCard({ amountInr: 1000, merchant: 'Local restaurant', channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue, usage);
  const m = opt(r, 'Scapia Visa').milestone!;
  assert.equal(m.spendInr, 20000);
  assert.equal(m.progressInr, 18000);
  assert.match(m.unlocksText, /₹2,000 more on this card/);
});

test('POP ₹20k monthly milestone counts only POP app UPI spend', () => {
  const usage = setSpend(emptyUsage(), wallet, 'yes-pop-club', 'calendar_month', 19500, new Date(DATE), 'POP app');
  const r = pickCard({ amountInr: 800, channel: 'in_store', accepts: { card: false, upi: true }, date: DATE }, wallet, catalogue, usage);
  const viaApp = opt(r, 'POP-CLUB on UPI (POP app)');
  assert.ok(viaApp.milestones.some((m) => m.id === 'yes-pop-club:monthly-20k' && m.crossesNow));
  assert.equal(viaApp.rewardInr, 5.6 + 100);
  assert.equal(r.pick.label, 'POP-CLUB on UPI (POP app)');
  assert.ok(!opt(r, 'POP-CLUB on UPI').milestones.some((m) => m.id === 'yes-pop-club:monthly-20k' && m.crossesNow));
});

// ---------------------------------------------------------------- 5. EMI in context (Amazon AC ₹36,490)

const acOffers = [
  { kind: 'full' as const, cardText: 'Axis Bank Credit Card', discountInr: 6300 },
  { kind: 'full' as const, cardText: 'Amazon Pay ICICI Bank Credit Card', discountInr: 6300 },
  { kind: 'full' as const, cardText: 'HDFC Bank Credit Card', discountInr: 6300 },
  { kind: 'full' as const, cardText: 'Any bank credit card', discountInr: 1000 },
  { kind: 'full' as const, cardText: 'SBI Debit Card', discountInr: 3000 },
  { kind: 'full' as const, cardText: 'J&K Bank Mastercard Credit Card', discountInr: 6300 },
  { kind: 'emi' as const, cardText: 'Federal Bank Credit Card', discountInr: 2975, months: 6, noCost: true, monthlyInr: 5586 },
  { kind: 'emi' as const, cardText: 'Federal Bank Credit Card', discountInr: 2975, months: 3, noCost: true, monthlyInr: 11172 },
  { kind: 'emi' as const, cardText: 'Federal Bank Credit Card', discountInr: 0, months: 12, interestPct: 16 },
];

test('offer card matching: exact product vs bank-wide vs a different product of the same bank', () => {
  const m = (t: string, id: string) => matchOfferToWallet(t, wallet, catalogue).find((x) => x.cardId === id)!;
  assert.equal(m('One Card', 'sib-onecard').eligible, true); // Amazon and Vijay Sales write it both ways
  assert.equal(m('OneCard', 'sib-onecard').eligible, true);
  assert.equal(m('Amazon Pay ICICI Bank Credit Card', 'icici-sapphiro').match, 'none');
  assert.equal(m('ICICI Bank Credit Card', 'icici-sapphiro').match, 'bank_wide');
  assert.equal(m('Federal Bank Credit Card', 'federal-scapia').match, 'bank_wide');
  assert.equal(m('SBI Credit Card', 'sbi-cashback').match, 'likely_excluded');
  assert.equal(m('SBI Credit Card', 'sbi-cashback').eligible, false);
  assert.equal(m('SBI Debit Card', 'sbi-cashback').match, 'none');
  assert.equal(m('Cashback SBI Card', 'sbi-cashback').match, 'exact');
  assert.equal(m('Any bank credit card', 'yes-pop-club').match, 'any');
  assert.equal(m('Any bank credit card', 'union-platinum-debit').match, 'none');
  assert.equal(m('Yes Bank RuPay Credit Card', 'yes-pop-club').match, 'bank_wide');
  assert.equal(m('J&K Bank Mastercard Credit Card', 'icici-sapphiro').match, 'none');
  assert.equal(findCards('sbi cashback', catalogue)[0].card.id, 'sbi-cashback');
  assert.equal(findCards('pop club', catalogue)[0].card.id, 'yes-pop-club');
});

test('no-cost EMI maths: ₹33,515 over 6 months, interest passed back upfront, GST on interest still paid', () => {
  const s = emiSchedule(33515, 6, { noCost: true, monthlyInr: 5586 });
  assert.equal(s.instalments, 33516);
  assert.ok(s.interest > 1400 && s.interest < 1600, String(s.interest)); // at the assumed 16%
  assert.equal(s.gstOnInterest, Math.round(s.interest * 0.18 * 100) / 100);
});

test('Amazon AC: compares full payment and EMI offers you can actually use, and names the ones you can’t', () => {
  const c = compareCheckoutOffers({ priceInr: 36490, offers: acOffers, link: 'https://amzn.in/d/abc', date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile });
  // The ₹6,300 offers need Axis / Amazon Pay ICICI / HDFC / J&K cards.
  assert.equal(c.missed[0].savingInr, 6300);
  assert.ok(!c.plans.some((p) => p.usable && p.upfrontDiscountInr === 6300));
  const emi6 = c.plans.find((p) => p.kind === 'emi' && p.months === 6 && p.cardId === 'federal-scapia')!;
  assert.equal(emi6.usable, true);
  assert.equal(emi6.monthlyInr, 5586);
  assert.equal(emi6.rewardsInr, 0); // Scapia: no coins on EMI
  assert.ok(emi6.gstOnInterestInr > 0);
  assert.ok(emi6.assumptions.some((a) => /interest assumed 16%/.test(a)));
  const emi12 = c.plans.find((p) => p.kind === 'emi' && p.months === 12)!;
  assert.ok(emi12.totalPaidInr > emi6.totalPaidInr);
  assert.ok(c.bestFull && c.bestEmi);
  assert.match(c.verdict, /needs a card you don't have/);
  // Paying the EMI price in full is cheaper than the no-cost EMI by the GST on interest.
  assert.ok(c.best.effectiveCostInr <= emi6.effectiveCostInr);
});

// ---------------------------------------------------------------- 6. Goal

test('goal: Feb international trip makes Scapia coins count fully and flags coins that post after the trip', () => {
  const goal = { kind: 'travel' as const, label: 'Georgia trip', date: '2027-02-10', international: true, cardId: 'federal-scapia' };
  const r = pickCard({ amountInr: 800, channel: 'in_store', accepts: { card: false, upi: true }, date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile: { ...profile, goal } });
  assert.equal(r.bestBy.goal?.cardId, 'federal-scapia');
  const late = pickCard({ amountInr: 800, channel: 'in_store', accepts: { card: false, upi: true }, date: '2027-02-05' }, datedWallet, catalogue, emptyUsage(), { profile: { ...profile, goal } });
  const sc = late.options.find((o) => o.cardId === 'federal-scapia' && o.rail === 'rupay_upi')!;
  assert.ok(sc.warnings.some((w) => /after Georgia trip/.test(w)));
  assert.equal(sc.goalValueInr, 8); // usual value, no goal weight
  // boostPct lets someone who prefers to concentrate weight goal points more.
  const boosted = pickCard({ amountInr: 300, merchant: 'Zomato', date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile: { goal: { ...goal, boostPct: 200 } }, strategy: 'goal' });
  assert.equal(boosted.pick.cardId, 'federal-scapia');
});

// ---------------------------------------------------------------- 7. Coupons

test('coupon parsing from share text: code, expiry, value, minimum order, merchant, terms', () => {
  const c = parseSharedCoupon(
    'Flat ₹150 off on Zomato orders above ₹499\nUse code ZOMGPAY150. Valid till 31 Dec 2026.\nT&C: once per user, pay using Google Pay UPI',
    { id: 'z1', source: 'gpay' },
  );
  assert.equal(c.code, 'ZOMGPAY150');
  assert.equal(c.expiresOn, '2026-12-31');
  assert.equal(c.valueInr, 150);
  assert.equal(c.minOrderInr, 499);
  assert.deepEqual(c.merchantIds, ['zomato']);
  assert.match(c.terms!, /once per user/);
  assert.equal(c.kind, 'promo_code');
  const pct = parseSharedCoupon('Get 10% cashback up to ₹100 on Swiggy. Expires on 05/01/2027');
  assert.equal(pct.percentOff, 10);
  assert.equal(pct.maxDiscountInr, 100);
  assert.equal(pct.expiresOn, '2027-01-05');
});

test('unscratched Google Pay cards: reminded at checkout with their range, and counted for Treasures', () => {
  const coupons = [
    parseSharedCoupon('You have a scratch card from Google Pay for your Zomato order', { id: 's1', source: 'gpay' }),
    parseSharedCoupon('Google Pay scratch card for a merchant payment', { id: 's2', source: 'gpay' }),
    { ...parseSharedCoupon('Flat ₹50 off on Zomato, code EAT50, valid till 20 Dec 2026', { id: 'z2' }) },
  ];
  assert.deepEqual(coupons[0].valueRangeInr, [1, 100]);
  assert.deepEqual(coupons[1].valueRangeInr, [1, 30]);
  const r = pickCard({ amountInr: 400, merchant: 'Zomato', date: DATE }, wallet, catalogue, emptyUsage(), { coupons });
  assert.equal(r.coupons.filter((m) => m.action === 'scratch').length, 2);
  assert.ok(r.coupons.some((m) => m.action === 'apply' && m.coupon.code === 'EAT50'));
  // Google Pay scratch cards need a Google Pay UPI payment, so card options don't list them.
  assert.ok(!opt(r, 'SBI Cashback').couponIds.includes('s1'));
  assert.ok(opt(r, 'Bank UPI').couponIds.includes('s1'));
  const sum = couponSummary(coupons, new Date(DATE));
  assert.equal(sum.unscratchedBySource.gpay, 2);
  assert.equal(sum.expiringSoon.length, 1);
  // Expired coupons drop out
  assert.equal(applicableCoupons(coupons, { amountInr: 400, merchantId: 'zomato', categories: [], date: new Date('2026-12-21T10:00:00+05:30') }).filter((m) => m.action === 'apply').length, 0);
});

test('notifications: cashback credited, coins earned, a ride fare to pay', () => {
  assert.deepEqual(parseNotification('₹25 cashback credited to your Google Pay account')?.kind, 'cashback_credited');
  assert.equal(parseNotification('You earned 120 POPcoins on your payment')?.units, 120);
  const uber = parseNotification('Uber Moto: your trip has ended. Fare ₹87, pay the driver in cash')!;
  assert.equal(uber.kind, 'payment_request');
  assert.equal(uber.amountInr, 87);
  assert.equal(uber.merchantId, 'uber');
});

// ---------------------------------------------------------------- 8. Merchants and links

test('Amazon share links and pasted text resolve to Amazon', () => {
  assert.equal(resolveTxn({ amountInr: 36490, link: 'https://amzn.in/d/0abcDEF' }).merchantId, 'amazon');
  const t = resolveTxn({ amountInr: 0, text: 'Daikin 1.5 Ton 3 Star AC ₹36,490 https://amzn.in/d/0abcDEF' });
  assert.equal(t.merchantId, 'amazon');
  assert.equal(t.amountInr, 36490);
  assert.equal(resolveTxn({ amountInr: 0, text: '26754 LIC premium' }).merchantId, 'lic');
});

test('Claude subscription ₹2,399: DCC fee per card; Scapia avoids it, POP 1%, Sapphiro 3.5% (95 points)', () => {
  const r = pickCard({ amountInr: 2399, merchant: 'Claude', date: '2026-12-19' }, datedWallet, catalogue, emptyUsage(), { profile });
  assert.equal(r.txn.dcc, true);
  const icici = opt(r, 'Sapphiro');
  assert.equal(icici.dccFeeInr, 99.08); // statement: ₹83.97 + ₹15.12 = ₹99.09
  assert.equal(icici.points?.amount, 95); // statement: 95 points
  assert.equal(opt(r, 'Scapia Visa').dccFeeInr, 0);
  assert.equal(opt(r, 'POP-CLUB').dccFeeInr, 28.31);
  assert.ok(opt(r, 'Scapia Visa').netInr > icici.netInr);
  assert.ok(opt(r, 'POP-CLUB').netInr > icici.netInr);
  const sbiDcc = opt(r, 'SBI Cashback').assumptions.find((a) => a.kind === 'dcc')!;
  assert.equal(sbiDcc.confidence, 'low'); // SBI's DCC fee isn't known yet
});

test('groups: best overall, best by card, best by UPI', () => {
  const r = pickCard({ amountInr: 800, channel: 'in_store', date: DATE }, wallet, catalogue);
  assert.equal(r.groups.best.label, r.pick.label);
  assert.equal(r.groups.card?.rail, 'card');
  assert.notEqual(r.groups.upi?.rail, 'card');
});

test('treasures: balances by route, milestones, unscratched coupons, things to confirm', () => {
  const w = { ...wallet, cards: wallet.cards.map((c) => (c.card_id === 'yes-pop-club' ? { ...c, pointsBalance: 205, cashbackBalanceInr: 442.03 } : c)) };
  const usage = setSpend(emptyUsage(), w, 'icici-sapphiro', 'calendar_quarter', 60000, new Date(DATE));
  const t = treasures(w, catalogue, usage, { date: new Date(DATE), coupons: [parseSharedCoupon('Google Pay scratch card', { id: 'x', source: 'gpay' })] });
  const pop = t.cards.find((c) => c.cardId === 'yes-pop-club')!;
  assert.equal(pop.cashbackBalanceInr, 442.03);
  assert.equal(pop.pointsBalance?.routes.find((r) => r.id === 'pop_cashback')?.valueInr.low, 20.5);
  assert.ok(t.reminders.some((r) => /Unscratched: 1 on Google Pay/.test(r)));
  assert.ok(t.reminders.some((r) => /₹15,000 more on Sapphiro/.test(r)));
  assert.ok(t.toConfirm.length > 0);
});

test('cash-like currencies on other wallets: Amazon Pay balance and Millennia CashPoints count as cash', () => {
  const w = { cards: [{ card_id: 'icici-amazon-pay' }, { card_id: 'hdfc-millennia' }] };
  const r = pickCard({ amountInr: 1000, merchant: 'Amazon', accepts: { card: true, upi: false }, date: DATE }, w, catalogue);
  for (const o of r.options) assert.ok(o.points == null || o.points.cashValueInr != null, o.label);
});
