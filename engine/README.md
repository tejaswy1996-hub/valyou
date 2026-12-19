# Valyou pick engine (0.2)

Tells you which card and payment rail to use for one payment, why, when the bill is due, and what you're assuming.
Plain TypeScript with no runtime dependencies. The web app loads it as `ve.js` (global `VE`), built with `npm run bundle`.
It reads the card catalogue (`../catalogue.json`) and never changes it. Everything runs on the device.

## Use

```ts
import { pickCard, recordPayment, emptyUsage, walletFromJson } from '@valyou/pick-engine';

const r = pickCard(
  { amountInr: 26754, merchant: 'LIC', date: '2026-12-19' }, // or { link }, or { text: 'pasted share text with a URL and ₹ amount' }
  wallet,                // walletFromJson(...) — cards with statementDay, dueDay, capOverrides, redeemVia ...
  catalogue,
  usage,                 // ledger of caps used and milestone spend (emptyUsage() to start)
  {
    profile: { salaryDay: 28, preference: 'value', goal, floatRatePct, knownBills }, // all optional; a setting, not per payment
    strategy: 'time',    // optional: overrides profile.preference for this pick
    coupons,             // optional: the user's coupon wallet
  },
);
usage = recordPayment(usage, r.pick); // after the user pays
```

`pickCard(input, wallet, catalogue, usage?, opts?)`. Calls written for 0.1 still work.

### Input (`TxnInput`)

| field | meaning |
|---|---|
| `amountInr` | required, unless `text` contains an amount |
| `link` / `merchant` / `text` | checkout URL (Amazon `amzn.in/d/…` share links included), merchant name, or pasted text (URL, merchant and ₹ amount are pulled out of it) |
| `date` | pay date: today, tomorrow or a picked date (`YYYY-MM-DD` is read as an India date) |
| `channel` | `online`, `in_store` (tap and swipe are the same to banks), `p2p` |
| `accepts` | `{ card, upi }`, e.g. a shop QR: `{ card: false, upi: true }` |
| `categories`, `mcc`, `international`, `via` | extra hints |

### Wallet card (`WalletCard`)

| field | meaning |
|---|---|
| `card_id`, `variant` / `networks` | which card, exactly (see `findCards` for search) |
| `statementDay`, `dueDay` (or `graceDays`) | billing dates. Without them the timeline is an assumption (month end, +20 days) |
| `capOverrides` | the user's corrections: `{ 'sbi-cashback#1': 2000, overall: 4000, 'group:federal-scapia:bills': 20000 }` |
| `redeemVia` | redemption route the user uses (ids in `REDEMPTION_ROUTES`, e.g. `statement`, `popshop`) |
| `pointsBalance`, `cashbackBalanceInr` | balances today, for Treasures |
| `pointValueInr`, `cycleStartDay`, `cardYearStartMonth`, `choices`, `top2Categories` | as in 0.1 |

Wallet: `upiApps` (e.g. `['gpay', 'pop']`), `bankUpi`.

### Profile (a setting)

`salaryDay`, `preference` (`'value' | 'cash' | 'time' | 'goal'`, the default lens), `goal`
(`{ kind: 'travel', label, date, cardId?, boostPct?, budgetInr? }`), `floatRatePct` (gives interest-free days a ₹ value),
`knownBills` (`[{ label, amountInr, dueDate }]`, to show what's already due from a salary).

## Output shape

`PickResult`

| field | meaning |
|---|---|
| `pick` | the best option under `strategy` |
| `strategy` | the lens that picked it |
| `bestBy` | `{ value, cash, time, goal? }`: the best option under each lens, so the UI can offer the others |
| `groups` | `{ best, card, upi }`: best overall, best paying by card, best by UPI |
| `options` | every option, best first |
| `runnerUp` | next best, with `gapInr` and `close` |
| `summary` | one line: pick reason, close runner-up, timeline |
| `assumptions` | every assumption behind any option (deduplicated) |
| `coupons` | coupons that apply (`action: 'apply'`) and unscratched cards to open first (`action: 'scratch'`) |
| `txn` | resolved payment: merchant, categories, `dcc` (foreign merchant billing in ₹), notes |

`Option` (all fields always present)

| field | meaning |
|---|---|
| `label`, `cardId`, `rail` (`card` / `rupay_upi` / `bank_upi`), `upiApp`, `network` | how to pay |
| `rewardInr` | reward valued at the route in `valueBasis` (the user's `redeemVia`, else the first cash-like route, else the only route) |
| `cashInr` | pure cashback part |
| `points` | `{ amount, currency, valueInr, cashValueInr }`, or null for cashback. `cashValueInr` is null when the points can't become cash (Scapia) |
| `routes` | every redemption route: `{ id, label, inrPerUnit {low, high}, valueInr {low, high}, cashLike, confidence, note, used }` |
| `valueRangeInr` | `{ low, high }` across routes minus fees. Show this range rather than one number |
| `valueBasis` | e.g. "as statement credit", "as Scapia travel", "as POP cashback" |
| `costInr`, `forexFeeInr`, `dccFeeInr` | fees: forex markup, DCC on foreign merchants billing in ₹, fuel surcharge (incl. GST), card fees |
| `netInr` | `rewardInr − costInr` (ranks `value`) |
| `cashNetInr` | cash + cash-like value − costs (ranks `cash`) |
| `goalValueInr` | value under the goal lens |
| `freeDays`, `statementDate`, `dueDate` | interest-free days for this pay date. 0 and today for debit and bank UPI |
| `timeline` | `{ payDate, statementDate, dueDate, freeDays, known, salaryDate?, salariesBeforeDue?, salaryLoadInr?, floatValueInr? }` |
| `milestones` | milestones this payment crosses or brings close: `{ id, label, kind, thresholdInr, period, spentBeforeInr, spentAfterInr, remainingAfterInr, crossesNow, unlocks, unlocksText, benefitValueInr, confidence }` |
| `milestone` | the nearest one, short: `{ label, spendInr, progressInr, unlocksText }` |
| `perks` | merchant perks: e.g. BookMyShow BOGO unlocked or not on Sapphiro |
| `assumptions` | `[{ id, kind, label, value, unit, source, confidence, editable, fix }]` for this option: caps, used-so-far, dates, route, DCC |
| `couponIds` | coupons usable when paying this way (Google Pay scratch cards need a UPI payment) |
| `confidence`, `reason`, `warnings`, `capLeft`, `ruleIds`, `ledger`, `isCredit`, `netPct` | as in 0.1 |

### Lenses

- `value`: rewards at your redemption route minus fees (the 0.1 behaviour).
- `cash`: only cash and cash-like routes count. Scapia coins count as 0.
- `time`: most interest-free days, then most salaries before the due date. Options that cost over ₹1 in fees go last.
- `goal`: points that serve the goal count at their best travel value (plus `boostPct` if the user wants to concentrate).
  Coins that post after the goal date lose the goal weight and get a warning.

## Other functions

| function | does |
|---|---|
| `compareCheckoutOffers({ priceInr, offers, merchant/link, date }, wallet, catalogue, usage?, { profile })` | EMI vs full payment for one purchase. Offers are typed as the checkout shows them (`{ kind: 'emi', cardText: 'Federal Bank Credit Card', discountInr: 2975, months: 6, noCost: true, monthlyInr: 5586 }`). Returns plans with total paid, interest, GST on interest, fee, rewards lost to EMI, effective cost, plus `missed` offers your cards don't qualify for, and a `verdict` |
| `emiSchedule(amount, months, { interestPct, noCost, monthlyInr })` | instalments, interest, GST on interest |
| `matchOfferToWallet(text, wallet, catalogue)` | `exact` / `bank_wide` / `network` / `any` / `likely_excluded` / `none` per card. "SBI Credit Card" ≠ your Cashback SBI card, "Amazon Pay ICICI" ≠ Sapphiro |
| `findCards(text, catalogue)` | catalogue search for adding a card ("sbi cashback" → Cashback SBI Card) |
| `listAssumptions(wallet, catalogue, usage, date)` | the whole editable list for an Assumptions screen |
| `usageFromStatements(rows, wallet, catalogue, { payer })` | replays statement purchases on the card and rail used, to seed caps and milestone spend (marked `source: 'statement'`) |
| `treasures(wallet, catalogue, usage, { date, coupons })` | per-card balances valued by route, milestone progress, caps nearly used, unscratched coupons, assumptions to confirm |
| `milestoneProgress(...)`, `MILESTONES` | milestone data and progress |
| `parseSharedCoupon(text, { source })` | share-sheet text → coupon (code, expiry, value, % off, cap, minimum order, merchant, terms, Google Pay UPI requirement, scratch range) |
| `parseNotification(text)` | "₹25 cashback credited", "You earned 120 POPcoins", "Uber fare ₹87" → structured notice |
| `applicableCoupons`, `couponSummary` | coupons for a payment; counts for Treasures |
| `setCapUsed(usage, catalogue, wallet, ruleId, used, date?, 'rule' \| 'overall')`, `setSpend(usage, wallet, cardId, period, spent, date?, via?)` | user corrections, marked `source: 'user'` |
| `QUICK_CONTEXTS` | a short "where are you paying" list for the UI (online, shop QR, card at a shop, bills, insurance, fuel, travel, rent, foreign site, a person) |

## Data the engine adds (not card catalogue data)

- `src/redemption.ts`: redemption routes per card (ICICI cash ₹0.25, vouchers ₹0.15–0.25, InterMiles ₹0.25–0.30; POP 10 coins = ₹1 for cashback, bills and vouchers, POPshop up to ₹1 a coin but not cash; Scapia travel only).
- `src/milestones.ts`: Sapphiro BookMyShow BOGO (₹25k last quarter), domestic lounges (₹75k last quarter), golf, ₹4L yearly; Scapia lounge (₹20k last cycle); POP ₹20k monthly via POP app (1,000 coins), ₹1.5L yearly; fee waivers from the catalogue.
- `src/interpretations.ts`: DCC fees (Sapphiro 3.5% seen on a statement, POP 1% reported, Scapia 0%), POP app coin fixes, POP bank-UPI coins.
- `src/merchants.ts`: merchants and link domains (Amazon/Flipkart/Myntra/Zomato short links, LIC, Claude/OpenAI as foreign billing in ₹, FASTag, government, Urban Company, DMart).
- `src/coupons.ts`: scratch-card ranges seen (Google Pay merchant payment ₹1–30, Zomato ₹1–100).

## Run

```
npm install
npm test         # builds and runs all tests (62)
npm run pick -- 2399 claude.ai
npm run bundle   # rebuilds ../ve.js for the web app
```

Tests read `../catalogue.json` and `test/fixtures/wallet.json`; override with `VALYOU_CATALOGUE` / `VALYOU_WALLET`.
