# Catalogue issues found by the pick engine

## Fixed in the catalogue update (13 Dec 2026), engine now uses the new fields

- SBI Cashback now excludes telecom, so mobile and broadband bills go to Scapia Visa.
- SBI 5% applies to foreign-currency websites (routing table updated to match).
- `fees.forex_markup_pct`, `fees.fuel_surcharge_waiver`, `applies_to.networks` and `rules[].stacks`
  are read directly. The engine's old stop-gaps for these are gone.
- Scapia bills are a Visa rule with a ₹20,000/month spend cap. Union debit exclusions added.
  Rules with no rate removed. Category values lowercased.

- Scapia's ₹20,000/month bills limit covers Visa and RuPay through `cap.group`, which the engine supports.
- Sapphiro's fuel waiver (up to ₹4,000, no minimum, no cap) matches what ICICI states.
- When `forex_markup_pct` is null, the engine assumes 3.5%, as agreed.

## Still open (engine side)

1. **`x_base_cashback` caps** on `axis-airtel#1` and `#2` aren't supported yet, so those rules are uncapped. This is not in the owner's wallet.
2. **Card fees on rent, education and wallet loads** are a flat 1% engine assumption.
3. **`icici-debit-card`** variant is still unknown. Ask the owner.

## Found by testing on the owner's real statements (13 Dec 2026)

Details in `private/statements/statement-eval-dec-2026.md`.

Catalogue:
1. `icici-sapphiro#4`: a FASTag top-up earned 1 pt/₹100 on the statement, not 2.
2. `sbi-cashback` fees missing (from 1 Dec 2026): 1% on transport payments (4111/4784/4131) above ₹30,000; 1% on a cycle's fuel once it passes ₹50,000.
3. `yes-pop-club` fuel waiver `works_on_upi: false`: one waiver posted when all fuel was paid by UPI. Keep it at medium confidence.
4. `sib-onecard` has no government exclusion, so it wins tiny government payments. Check this.

Engine:
5. The fuel surcharge cost leaves out 18% GST (YES charged ₹46.24 on ₹3,919, the engine says ₹39.19).
6. Foreign merchants billed in INR (Anthropic, for example) still get a 3.5% DCC markup on Sapphiro. The merchant directory should mark these as international.
7. An add-on holder (the spouse, on Scapia) needs her own wallet.
8. Merchants missing from the directory: Urban Company, District dining, DMart, FASTag, foreign SaaS, GHMC and other government payments.
9. Wallet-load fee: SBI charges it only above ₹1,000; the engine applies a flat 1%.
10. POP-CLUB has been checked against the POP coin history. 2 coins/₹100 base + 5 coins/₹100 via the POP app is right, so `yes-pop-club#3` can be raised to high confidence. The app coins are earned on fuel too. Still missing: the monthly "₹20k milestone" (1,000 coins) and bank-account UPI through POP (2 coins/₹100, capped at 50 per payment).

## Engine 0.2 (19 Dec 2026)

Fixed in the engine:
- #5 Fuel surcharge now includes 18% GST, and the GST is not waived (so fuel by card costs a little even with a waiver).
- #6 Foreign merchants billing in ₹ (Claude, ChatGPT, Google Workspace) are marked in the merchant directory and get each card's DCC fee: Sapphiro 3.5% (statement), POP 1% (owner), Scapia 0%. Other cards assume their forex markup, flagged low confidence.
- #8 Added Urban Company, District dining, DMart, FASTag, government payments (GHMC), LIC, Claude/OpenAI.
- #10 POP app coins (`yes-pop-club#3`) raised to high confidence and earned on fuel too; bank-account UPI through POP (2 coins/₹100, max 50) and the ₹20k monthly milestone (1,000 coins, POP app UPI only) are modelled.
- Unit rounding per payment: ICICI drops fractions (₹26,754 → 267 points, as on the statement), Scapia rounds.

Still open:
- SBI's DCC fee on foreign merchants billing in ₹ is unknown (3.5% assumed, low confidence).
- SBI Cashback's new 1% fees (transport above ₹30k, fuel above ₹50k a cycle) are not modelled yet.
- Whether Scapia earns coins on a foreign merchant billing in ₹ is unknown (catalogue says international earns 0).
- An add-on holder needs her own wallet.
- Bank offers that exclude specific cards: only SBI Cashback is listed (`OFFER_EXCLUSIONS`), from the Amazon checkout rejection.
