// Each test is one row of the hand-made routing table in tejas-wallet.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickCard, setCapUsed, setSpend, emptyUsage } from '../src/index.js';
import { catalogue, wallet, walletJson, DATE } from './helpers.js';

const row = (s: string) => {
  const r = walletJson.routing.find((x: { situation: string }) => x.situation.startsWith(s));
  assert.ok(r, `routing row "${s}" missing`);
  return r;
};

test('Online shopping (most sites) → SBI Cashback 5%, runner-up Scapia Visa', () => {
  row('Online shopping');
  const r = pickCard({ amountInr: 2000, link: 'https://www.amazon.in/dp/B0TEST', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'sbi-cashback');
  assert.equal(r.pick.rail, 'card');
  assert.equal(r.pick.rewardInr, 100);
  assert.equal(r.pick.confidence, 'high');
  assert.match(r.pick.reason, /5% cashback = ₹100\. ₹1,900 of this cycle's cap left/);
  assert.equal(r.runnerUp?.label, 'Scapia Visa');
});

test('Online, after SBI cap is used up → Scapia Visa, runner-up POP-CLUB', () => {
  row('Online, after SBI cap');
  const usage = setCapUsed(emptyUsage(), catalogue, wallet, 'sbi-cashback#1', 2000, new Date(DATE));
  const r = pickCard({ amountInr: 2000, merchant: 'Flipkart', date: DATE }, wallet, catalogue, usage);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.rewardInr, 40);
  const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
  assert.equal(sbi.rewardInr, 0);
  assert.match(sbi.reason, /cap used up this cycle/);
  // POP-CLUB 1% online ties Scapia RuPay on UPI 1%; both are fair backups.
  assert.ok(['POP-CLUB', 'Scapia RuPay on UPI'].includes(r.runnerUp!.label));
  assert.ok(r.options.some((o) => o.label === 'POP-CLUB' && o.rewardInr === 20));
});

test('Shop / restaurant card swipe or tap → Scapia Visa 2%, then SBI 1%', () => {
  row('Shop / restaurant');
  const r = pickCard({ amountInr: 1000, merchant: 'Local restaurant', channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.rewardInr, 20);
  assert.equal(r.runnerUp?.cardId, 'sbi-cashback');
  assert.equal(r.runnerUp?.rewardInr, 10);
});

test('Shop QR (UPI), ₹500 or more → Scapia RuPay on UPI, then POP-CLUB via POP app', () => {
  row('Shop QR (UPI), ₹500');
  const r = pickCard({ amountInr: 800, channel: 'in_store', accepts: { card: false, upi: true }, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'federal-scapia');
  assert.equal(r.pick.rail, 'rupay_upi');
  assert.equal(r.pick.rewardInr, 8);
  assert.equal(r.runnerUp?.cardId, 'yes-pop-club');
  assert.equal(r.runnerUp?.upiApp, 'POP app');
});

test('Shop QR (UPI), under ₹500 → POP-CLUB via POP app (POP app coins now verified from coin history)', () => {
  row('Shop QR (UPI), under');
  const r = pickCard({ amountInr: 300, channel: 'in_store', accepts: { card: false, upi: true }, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'yes-pop-club');
  assert.equal(r.pick.upiApp, 'POP app');
  assert.equal(r.pick.confidence, 'medium');
  assert.equal(r.pick.points?.amount, 21); // 2 + 5 coins per ₹100
  assert.equal(r.pick.points?.cashValueInr, 2.1);
  const scapia = r.options.find((o) => o.cardId === 'federal-scapia')!;
  assert.match(scapia.reason, /earns nothing under ₹500/);
});

test('Travel bookings in the Scapia app → Scapia 4%', () => {
  row('Travel bookings');
  const r = pickCard({ amountInr: 8000, merchant: 'Scapia app', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'federal-scapia');
  assert.equal(r.pick.rewardInr, 320);
  assert.ok(r.options.every((o) => o.cardId === 'federal-scapia'));
});

test('Travel booked on a website → SBI Cashback 5% (the routing table backup)', () => {
  const r = pickCard({ amountInr: 8000, link: 'https://www.makemytrip.com/flights', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'sbi-cashback');
  assert.equal(r.pick.rewardInr, 400);
});

test('Foreign currency in a shop abroad → Scapia Visa (0% markup)', () => {
  row('Paying abroad in a shop');
  const r = pickCard({ amountInr: 5000, channel: 'in_store', international: true, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.netInr, 0);
  const sapphiro = r.options.find((o) => o.cardId === 'icici-sapphiro')!;
  assert.ok(sapphiro.netInr < 0, 'Sapphiro 4 pts/₹100 is erased by its 3.5% markup');
});

test('Foreign-currency website → SBI Cashback until its online cap', () => {
  row('Foreign-currency website');
  // SBI 5% online has no international exclusion: 5% − 3.5% markup − GST ≈ +0.87%.
  const r = pickCard({ amountInr: 5000, link: 'https://www.aliexpress.com/item/1', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'sbi-cashback');
  assert.equal(r.pick.netInr, 43.5);
  assert.equal(r.runnerUp?.label, 'Scapia Visa');
  const used = setCapUsed(emptyUsage(), catalogue, wallet, 'sbi-cashback#1', 2000, new Date(DATE));
  const after = pickCard({ amountInr: 5000, link: 'https://www.aliexpress.com/item/1', date: DATE }, wallet, catalogue, used);
  assert.equal(after.pick.label, 'Scapia Visa');
});

test('Electricity bill → Scapia Visa 2% (up to ₹20,000 a month), Sapphiro next', () => {
  row('Electricity, mobile, broadband');
  const r = pickCard({ amountInr: 3000, merchant: 'electricity bill', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.rewardInr, 60);
  assert.match(r.pick.reason, /₹17,000 of this month's spend limit left/);
  assert.equal(r.runnerUp?.cardId, 'federal-scapia'); // RuPay on UPI 1%
  for (const id of ['sbi-cashback', 'sib-onecard', 'yes-pop-club']) {
    assert.equal(r.options.find((o) => o.cardId === id)!.rewardInr, 0, `${id} should earn nothing on bills`);
  }
  assert.equal(r.options.find((o) => o.cardId === 'icici-sapphiro')!.rewardInr, 7.5);
});

test('Scapia Visa earns on bills only up to ₹20,000 a month', () => {
  const usage = setCapUsed(emptyUsage(), catalogue, wallet, 'federal-scapia#5', 19000, new Date(DATE));
  const r = pickCard({ amountInr: 3000, merchant: 'electricity bill', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue, usage);
  // Visa and RuPay bills rules share one ₹20,000/month limit (cap.group).
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.equal(r.pick.rewardInr, 20); // only ₹1,000 of the ₹3,000 still earns 2%
  const full = setCapUsed(emptyUsage(), catalogue, wallet, 'federal-scapia#5', 20000, new Date(DATE));
  const r2 = pickCard({ amountInr: 3000, merchant: 'electricity bill', date: DATE }, wallet, catalogue, full);
  assert.ok(r2.options.filter((o) => o.cardId === 'federal-scapia').every((o) => o.rewardInr === 0));
  assert.equal(r2.pick.cardId, 'icici-sapphiro');
});

test('Mobile bill → Scapia Visa; SBI Cashback excludes telecom', () => {
  const r = pickCard({ amountInr: 1500, merchant: 'Jio', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Scapia Visa');
  assert.match(r.options.find((o) => o.cardId === 'sbi-cashback')!.reason, /no rewards on telecom/);
});

test('Insurance premium → Sapphiro 1 pt/₹100', () => {
  row('Insurance premium');
  const r = pickCard({ amountInr: 5000, merchant: 'insurance premium', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'icici-sapphiro');
  assert.equal(r.pick.rewardInr, 12.5);
  for (const id of ['sbi-cashback', 'federal-scapia', 'yes-pop-club']) {
    assert.match(r.options.find((o) => o.cardId === id)!.reason, /no rewards on insurance/);
  }
});

test('Fuel → bank UPI through POP (GST on a waived surcharge is not refunded); SBI waiver is the best card', () => {
  row('Fuel');
  const r = pickCard({ amountInr: 2000, merchant: 'petrol pump', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.label, 'Bank UPI (POP app)');
  assert.equal(r.pick.netInr, 4); // 40 POPcoins
  const sbi = r.options.find((o) => o.cardId === 'sbi-cashback')!;
  assert.equal(sbi.netInr, -3.6); // 18% GST on the ₹20 surcharge
  assert.match(sbi.reason, /surcharge waived/);
  assert.equal(r.groups.card?.cardId, 'sbi-cashback');
  assert.equal(r.options.find((o) => o.label === 'Scapia Visa')!.netInr, -23.6);
});

test('Fuel cards above ₹3,000 → SBI waiver stops; Sapphiro waives up to ₹4,000', () => {
  const r = pickCard({ amountInr: 4000, merchant: 'petrol pump', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue);
  assert.equal(r.pick.cardId, 'icici-sapphiro');
  assert.equal(r.pick.netInr, -7.2);
  assert.equal(r.options.find((o) => o.cardId === 'sbi-cashback')!.netInr, -47.2);
  const big = pickCard({ amountInr: 5000, merchant: 'petrol pump', date: DATE }, wallet, catalogue);
  assert.equal(big.pick.rail, 'bank_upi');
});

for (const [what, merchant] of [['Rent', 'rent'], ['Education', 'school fees'], ['Wallet load', 'wallet load']] as const) {
  test(`${what} → Bank UPI (cards earn nothing and add a 1% fee)`, () => {
    row('Rent, education, wallet loads');
    const r = pickCard({ amountInr: 25000, merchant, date: DATE }, wallet, catalogue);
    assert.equal(r.pick.rail, 'bank_upi');
    assert.equal(r.pick.netInr, 5); // POP app: 2 coins/₹100, max 50 coins a payment
    assert.ok(r.options.some((o) => o.label === 'Bank UPI' && o.netInr === 0));
  });
}

test('Push Sapphiro towards milestones → Sapphiro wins when this payment crosses ₹4L', () => {
  row('Push Sapphiro');
  const usage = setSpend(emptyUsage(), wallet, 'icici-sapphiro', 'card_year', 390000, new Date(DATE));
  const r = pickCard({ amountInr: 15000, channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue, usage);
  assert.equal(r.pick.cardId, 'icici-sapphiro');
  assert.equal(r.pick.rewardInr, 75 + 1000); // 0.5% + 4,000 pts × ₹0.25
  assert.match(r.pick.reason, /crossing the ₹4 lakh yearly milestone/);
  assert.equal(r.pick.points?.amount, 4300);
  assert.ok(r.pick.milestones.some((m) => m.crossesNow && m.id === 'icici-sapphiro:yearly-points'));
  // Without the milestone, Scapia wins as usual.
  const plain = pickCard({ amountInr: 15000, channel: 'in_store', accepts: { card: true, upi: false }, date: DATE }, wallet, catalogue);
  assert.equal(plain.pick.label, 'Scapia Visa');
});

test('Paying a person → Bank UPI only', () => {
  row('Paying a person');
  const r = pickCard({ amountInr: 500, channel: 'p2p', date: DATE }, wallet, catalogue);
  assert.equal(r.pick.rail, 'bank_upi');
  assert.equal(r.options.length, 1);
});
