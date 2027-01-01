// node --test extension/test/plan.test.mjs   (run build.mjs first)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { SAMPLE, FILE } from './fixture.mjs';

const dir = new URL('../dist/valyou-extension/', import.meta.url);
const ctx = vm.createContext({ URL, Intl, Date, console });
for (const f of ['ve.js', 'catalogue.js', 'reader.js', 'plan.js']) vm.runInContext(readFileSync(new URL(f, dir), 'utf8'), ctx);
const { ValyouReader: R, ValyouPlan: P, VALYOU_CATALOGUE: CAT } = ctx;
const plain = (x) => JSON.parse(JSON.stringify(x));
const emi = (cardText, save, extra = {}) => ({ kind: 'emi', cardText, save, cashback: false, months: 6, noCost: true, monthly: 5000, fee: 299, ...extra });
const ac = (o = {}) => ({ price: 31990, quantity: 1, coupon: { amount: 2000, expires: '2026-12-31' }, offers: [], ...o });

test('AC on 31 Dec: SBI Cashback in full, SBI EMI offer rejected', () => {
  const p = P.build(ac({ offers: [emi('SBI Credit Card', 750), emi('ICICI Bank Credit Card', 5), emi('One Card', 0, { fee: 199 })] }), SAMPLE, CAT, '2026-12-31');
  assert.equal(p.due, 29990);
  const v = p.picks.value;
  assert.deepEqual([v.cardId, v.kind, v.pay, v.back.value, v.real, v.dueDate], ['sbi-cashback', 'full', 29990, 1499.5, 28490.5, '2027-01-23']);
  assert.deepEqual(plain(p.rejected.map((r) => r.offer.cardText)), ['SBI Credit Card']);
  assert.equal(p.picks.later.cardId, 'federal-scapia');
  assert.equal(p.picks.later.freeDays, 44);
  assert.equal(p.picks.parts.kind, 'emi');
  assert.ok(p.ways.some((w) => w.cardId === 'sib-onecard' && w.kind === 'emi'), 'One Card, with a space, is the user’s OneCard');
  assert.equal(p.wait.couponDies, true);
});

test('an expired coupon is not counted', () => {
  const p = P.build(ac(), SAMPLE, CAT, '2027-01-01');
  assert.equal(p.due, 31990); assert.equal(p.couponExpired, true);
});

test('a cashback offer on a card is not added to the card’s own reward', () => {
  const s = { ...SAMPLE, cards: [{ id: 'icici-amazon-pay', networks: ['Visa'] }] };
  const p = P.build(ac({ coupon: null, offers: [{ kind: 'full', cardText: 'Amazon Pay ICICI Bank Credit Card', save: 1599.5, cashback: true }] }), s, CAT, '2026-12-31');
  assert.equal(p.ways.length, 1); assert.equal(p.ways[0].off, 0);
});

test('a big enough bank discount wins, and an EMI without a shown plan is not ranked', () => {
  const p = P.build(ac({ offers: [{ kind: 'full', cardText: 'ICICI Bank Credit Card', save: 3000, cashback: false }, { kind: 'emi', cardText: 'Federal Scapia Credit Card - EMI', save: 1500 }] }), SAMPLE, CAT, '2026-12-31');
  assert.equal(p.picks.value.cardId, 'icici-sapphiro'); assert.equal(p.picks.value.pay, 26990);
  assert.equal(p.unranked.length, 1); assert.equal(p.picks.parts, null);
});

test('limit already used counts only in the cycle it was entered', () => {
  const used = { 'sbi-cashback#1': { amount: 2000, on: '2026-12-31' } };
  assert.notEqual(P.build(ac(), { ...SAMPLE, used }, CAT, '2026-12-31').picks.value.cardId, 'sbi-cashback');
  const next = P.build(ac({ coupon: null }), { ...SAMPLE, used }, CAT, '2027-01-04');
  assert.equal(next.picks.value.cardId, 'sbi-cashback'); assert.equal(next.cap.used, null);
});

test('EMI with interest costs more than the price', () => {
  const p = P.build(ac({ coupon: null, offers: [emi('ICICI Bank Credit Card', 0, { noCost: false, interestPct: 16, fee: 199 })] }), SAMPLE, CAT, '2026-12-31');
  const w = p.ways.find((x) => x.kind === 'emi');
  assert.ok(w.extra > 1400 && w.extra < 2200, String(w.extra));
});

test('offers worked out for another option are spotted', () => {
  const rows = R.parseOfferRows(R.toLines('EMI plans\nSave ₹2,250\nSave ₹1,125\nSBI Credit Card\n₹5,978 x 6m | No Cost EMI\nTotal: ₹35,865 | ₹289 processing fee by bank Details\nOneCard\n₹6,165 x 6m | No Cost EMI\nTotal: ₹36,990 | ₹199 processing fee by bank\nSee all EMI plans'));
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[0].save, rows[0].monthly, rows[0].months, rows[0].noCost, rows[0].fee, rows[0].total], [1125, 5978, 6, true, 289, 35865]);
  assert.deepEqual(plain(R.offersFor(rows, 31990)), { state: 'other', price: 36990 });
  assert.equal(R.offersFor(rows, 36990).state, 'match');
  const full = R.parseOfferRows(R.toLines('Save ₹1,849.50 as cashback\nAmazon Pay ICICI Bank Credit Card\nDetails\nSave ₹50\nHDFC Credit Card'));
  assert.equal(R.offersFor(full, 31990, [34490, 36990]).price, 36990);
});

test('wallet file: groups, UPI links, and only linkable cards on UPI', () => {
  const s = P.settingsFrom(FILE, CAT);
  assert.equal(s.cards.length, 7);
  assert.equal(s.cards.find((c) => c.id === 'icici-debit-card').statementDay, null, 'a debit card has no bill date, whichever list it is in');
  assert.deepEqual(plain(s.upiApps[1].linked), ['sav', 'yes-pop-club'], 'SBI Cashback is Visa, so it cannot be on UPI');
  const p = P.build(ac(), s, CAT, '2026-12-31');
  const upi = p.ways.filter((w) => w.kind === 'upi');
  assert.deepEqual(plain(upi.map((w) => w.label)).sort(), ['My savings on Google Pay UPI', 'My savings on POP UPI', 'POP-CLUB on Google Pay UPI', 'POP-CLUB on POP UPI']);
  const coins = (l) => upi.find((w) => w.label === l).back?.amount;
  assert.equal(Math.round(coins('POP-CLUB on POP UPI')), 3099); assert.equal(Math.round(coins('POP-CLUB on Google Pay UPI')), 600);
  assert.equal(p.picks.value.cardId, 'sbi-cashback');
  assert.ok(!p.undated.some((l) => /debit/i.test(l)));
});
test('an unconfirmed UPI route is never the pick', () => {
  const s = P.settingsFrom({ creditCards: [SAMPLE.cards[4]], upiApps: [{ id: 'pop', linked: ['yes-pop-club'] }] }, CAT);
  const p = P.build(ac(), s, CAT, '2026-12-31');
  assert.equal(p.ways[0].kind, 'upi'); assert.equal(p.picks.value.kind, 'full');
});

test('netbanking: an account is a way to pay, and its offers never go to that bank’s card', () => {
  const s = P.settingsFrom(FILE, CAT);
  const rows = R.parseOfferRows(R.toLines('Save ₹2,500\nICICI Bank Net Banking\nDetails\nSave ₹900\nAxis Bank NetBanking\nDetails'));
  assert.equal(rows.length, 2);
  const p = P.build(ac({ offers: rows }), s, CAT, '2026-12-31');
  const nb = p.ways.filter((w) => w.kind === 'netbanking');
  assert.deepEqual(plain(nb.map((w) => [w.label, w.pay])), [['ICICI Bank savings, netbanking', 27490], ['My savings, netbanking', 29990], ['ICICI Bank savings, netbanking', 29990]]);
  assert.equal(p.picks.value.label, 'ICICI Bank savings, netbanking');
  assert.ok(!p.ways.some((w) => w.cardId === 'icici-sapphiro' && w.off), 'not applied to Sapphiro');
  assert.equal(p.missed.length, 1);
});

test('every row on the list is counted, whatever its wording', () => {
  const t = ['PAYMENT OFFERS', 'Full payment', 'Save ₹4,000', 'EMI plans', 'Save ₹2,250', 'Select card at checkout for exact savings',
    'Save ₹4,000', 'HDFC Bank Credit Cards (Regalia, Infinia) & more', 'Details', 'Save up to ₹1,500', 'BOBCARD', 'Details',
    'Flat ₹250 off', 'Visa Signature', 'Details', 'Save 10%', 'RBL Bank Credit and Debit Cards', 'Details', 'Save ₹500 extra on orders above ₹60,000', '1 offer',
    'Save ₹25 as cashback', 'Amazon Pay UPI', 'Details', 'ICICI Bank Credit Card', 'Details', 'See more', 'Products related', 'Save ₹900', 'Some other thing'];
  const rows = R.parseOfferRows(t);
  assert.deepEqual(plain(rows.map((r) => [r.cardText, r.save, !!r.unclear])), [
    ['HDFC Bank Credit Cards (Regalia, Infinia) & more', 4000, false], ['BOBCARD', null, true], ['Visa Signature', 250, false],
    ['RBL Bank Credit and Debit Cards', null, true], ['Amazon Pay UPI', 25, false], ['ICICI Bank Credit Card', null, false]]);
  assert.deepEqual(plain(R.offerTabs(t)), { top: { full: 4000, emi: 2250 }, more: true });
});
test('an applied coupon inside Amazon’s savings is not counted twice', () => {
  const rows = [{ cardText: 'ICICI Bank Credit Card', save: 2005 }, { cardText: 'Federal Scapia Credit Card', save: 3499.5 }];
  assert.deepEqual(plain(R.withoutCoupon(rows, { amount: 2000, applied: true }).map((r) => r.save)), [5, 1499.5]);
  assert.equal(R.withoutCoupon(rows, { amount: 2000, applied: false })[0].save, 2005);
  assert.equal(R.withoutCoupon([...rows, { save: 50 }], { amount: 2000, applied: true })[0].save, 2005);
});
test('a credit and debit card offer reaches the credit card; an unclear one is flagged, not ranked', () => {
  const p = P.build(ac({ offers: [{ kind: 'full', cardText: 'ICICI Bank Credit and Debit Cards', save: 3000 }, { kind: 'full', cardText: 'Yes Bank Credit Card', save: null, unclear: 'Save up to ₹5,000' }] }), SAMPLE, CAT, '2026-12-31');
  assert.equal(p.picks.value.cardId, 'icici-sapphiro');
  assert.equal(p.unranked.length, 1); assert.equal(p.unranked[0].unclear, true);
});
