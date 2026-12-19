import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickCard, recordPayment, emptyUsage, resolveTxn, setCapUsed } from '../src/index.js';
import { catalogue, wallet, DATE } from './helpers.js';

test('recordPayment counts cashback against the SBI cap until it runs out', () => {
  let usage = emptyUsage();
  const txn = { amountInr: 10000, merchant: 'Amazon', date: DATE };
  const rewards: number[] = [];
  for (let i = 0; i < 5; i++) {
    const r = pickCard(txn, wallet, catalogue, usage);
    const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
    rewards.push(sbi.rewardInr);
    usage = recordPayment(usage, sbi);
  }
  assert.deepEqual(rewards, [500, 500, 500, 500, 0]);
  const r = pickCard(txn, wallet, catalogue, usage);
  assert.equal(r.pick.label, 'Scapia Visa');
});

test('partial cap: only what is left of the cap is paid', () => {
  const usage = setCapUsed(emptyUsage(), catalogue, wallet, 'sbi-cashback#1', 1900, new Date(DATE));
  const r = pickCard({ amountInr: 10000, merchant: 'Amazon', date: DATE }, wallet, catalogue, usage);
  const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
  assert.equal(sbi.rewardInr, 100);
  assert.match(sbi.reason, /only part of this earns: this cycle's cap runs out/i);
  assert.equal(r.pick.label, 'Scapia Visa'); // 2% of ₹10,000 = ₹200 beats ₹100
});

test('caps reset in a new statement cycle', () => {
  let usage = setCapUsed(emptyUsage(), catalogue, wallet, 'sbi-cashback#1', 2000, new Date(DATE));
  const r = pickCard({ amountInr: 1000, merchant: 'Amazon', date: '2027-01-02T10:00:00+05:30' }, wallet, catalogue, usage);
  assert.equal(r.pick.cardId, 'sbi-cashback');
  // Custom cycle start (18th): 13 Dec still belongs to the cycle that started 18 Nov.
  const w2 = { cards: wallet.cards.map((c) => (c.card_id === 'sbi-cashback' ? { ...c, cycleStartDay: 18 } : c)) };
  usage = setCapUsed(emptyUsage(), catalogue, w2, 'sbi-cashback#1', 2000, new Date('2026-11-20T10:00:00+05:30'));
  const r2 = pickCard({ amountInr: 1000, merchant: 'Amazon', date: DATE }, w2, catalogue, usage);
  assert.notEqual(r2.pick.cardId, 'sbi-cashback');
});

test('checkout links resolve to merchants; unknown sites fall back to general online', () => {
  assert.equal(resolveTxn({ amountInr: 100, link: 'https://www.swiggy.com/restaurants/x' }).merchantId, 'swiggy');
  assert.equal(resolveTxn({ amountInr: 100, link: 'm.bookmyshow.com/x' }).merchantId, 'bookmyshow');
  assert.equal(resolveTxn({ amountInr: 100, link: 'https://www.irctc.co.in/nget' }).mcc, '4112');
  const unknown = resolveTxn({ amountInr: 100, link: 'https://some-shop.in/cart' });
  assert.equal(unknown.channel, 'online');
  assert.equal(unknown.merchantId, undefined);
  assert.match(unknown.notes[0], /Didn't recognise/);
});

test('IRCTC is excluded on SBI Cashback (railways)', () => {
  const r = pickCard({ amountInr: 2000, link: 'https://www.irctc.co.in/nget', date: DATE }, wallet, catalogue);
  assert.match(r.options.find((o) => o.cardId === 'sbi-cashback')!.reason, /no rewards on railways/);
  assert.equal(r.pick.label, 'Scapia Visa');
});

test('merchant rules beat general rules (other wallets)', () => {
  const w = { cards: [{ card_id: 'axis-ace' }, { card_id: 'sbi-cashback' }] };
  const r = pickCard({ amountInr: 1000, link: 'https://www.swiggy.com/', date: DATE }, w, catalogue);
  const ace = r.options.find((o) => o.cardId === 'axis-ace')!;
  assert.equal(ace.rewardInr, 40); // 4% on Swiggy
});

test('shared caps: Axis ACE 5% and 4% use one ₹500 cap', () => {
  const w = { cards: [{ card_id: 'axis-ace' }] };
  let usage = emptyUsage();
  const r1 = pickCard({ amountInr: 10000, merchant: 'Zomato', accepts: { card: true, upi: false }, date: DATE }, w, catalogue, usage);
  assert.equal(r1.pick.rewardInr, 400);
  usage = recordPayment(usage, r1.pick);
  const r2 = pickCard({ amountInr: 10000, merchant: 'Swiggy', accepts: { card: true, upi: false }, date: DATE }, w, catalogue, usage);
  assert.equal(r2.pick.rewardInr, 100);
});

test('user_choice rules need the user to have picked that pack', () => {
  const base = { amountInr: 2000, merchant: 'Myntra', accepts: { card: true, upi: false }, date: DATE };
  const none = pickCard(base, { cards: [{ card_id: 'hdfc-pixel-play' }] }, catalogue);
  const chosen = pickCard(base, { cards: [{ card_id: 'hdfc-pixel-play', choices: ['Nykaa+Myntra'] }] }, catalogue);
  assert.ok(chosen.pick.rewardInr > none.pick.rewardInr);
  assert.equal(chosen.pick.ruleIds[0], 'hdfc-pixel-play#1');
});

test('user can value Scapia coins lower (not travelling)', () => {
  const w = { cards: wallet.cards.map((c) => (c.card_id === 'federal-scapia' ? { ...c, pointValueInr: 0.05 } : c)) };
  const r = pickCard({ amountInr: 1000, channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, w, catalogue);
  assert.equal(r.pick.cardId, 'sbi-cashback'); // Scapia 2% → 0.5%, SBI 1% wins
});

test('runner-up is shown when close (insurance: Sapphiro vs OneCard)', () => {
  const r = pickCard({ amountInr: 5000, merchant: 'insurance', date: DATE }, wallet, catalogue);
  assert.equal(r.runnerUp?.close, true);
  assert.match(r.summary, /Runner-up: OneCard, ₹10 \(₹2.5 less\)/);
  const far = pickCard({ amountInr: 2000, merchant: 'Amazon', date: DATE }, wallet, catalogue);
  assert.equal(far.runnerUp?.close, false);
  assert.doesNotMatch(far.summary, /Runner-up/);
});

test('every option carries a reason and the pick is the best net value', () => {
  const r = pickCard({ amountInr: 1234, merchant: 'Zomato', date: DATE }, wallet, catalogue);
  for (const o of r.options) {
    assert.ok(o.reason.length > 10);
    assert.ok(o.netInr <= r.pick.netInr);
  }
});

test('unknown wallet card is skipped with a note', () => {
  const r = pickCard({ amountInr: 100, date: DATE }, { cards: [{ card_id: 'nope' }, { card_id: 'sbi-cashback' }] }, catalogue);
  assert.match(r.txn.notes.join(' '), /"nope" isn't in the catalogue/);
});

test('every catalogue card can be evaluated without throwing', () => {
  const w = { cards: catalogue.cards.map((c) => ({ card_id: c.id })) };
  for (const t of [
    { amountInr: 1500, merchant: 'Amazon' },
    { amountInr: 1500, channel: 'in_store' as const },
    { amountInr: 1500, merchant: 'electricity' },
    { amountInr: 1500, merchant: 'Swiggy' },
    { amountInr: 1500, link: 'https://www.makemytrip.com' },
    { amountInr: 1500, international: true },
  ]) {
    const r = pickCard({ ...t, date: DATE }, w, catalogue);
    assert.ok(r.options.length > 50);
    for (const o of r.options) assert.ok(Number.isFinite(o.netInr), `${o.label} gave ${o.netInr}`);
  }
});

test('SBI Cashback earns nothing under its ₹100 minimum', () => {
  const r = pickCard({ amountInr: 90, merchant: 'Amazon', date: DATE }, wallet, catalogue);
  assert.match(r.options.find((o) => o.cardId === 'sbi-cashback')!.reason, /earns nothing under ₹100/);
});

test('stacking flag from the catalogue: POP app bonus adds to the UPI rate', () => {
  const r = pickCard({ amountInr: 1000, channel: 'in_store', accepts: { card: false, upi: true }, date: DATE }, wallet, catalogue);
  const pop = r.options.find((o) => o.upiApp === 'POP app')!;
  assert.deepEqual(pop.ruleIds, ['yes-pop-club#2', 'yes-pop-club#3']);
  assert.equal(pop.rewardInr, 7);
});
