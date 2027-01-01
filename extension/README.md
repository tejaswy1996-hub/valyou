# Valyou Chrome extension (0.5, private test)

On an Amazon.in product page it reads the price, coupon, bank offers and EMI plans, and shows one way to pay from your own cards.
On the payment page it reads only the order total and the coupon line.

## Install
1. Unzip `valyou-extension.zip`.
2. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and choose the unzipped folder.
3. Add your cards on the page that opens, or load a wallet file. Cards saved in the Valyou web app in the same Chrome are picked up when you open the app.

To update, replace the folder's contents and click the reload arrow on `chrome://extensions`.

## What it does not do
- It sends nothing anywhere and has no permission beyond storage in this Chrome.
- It never applies a coupon, selects a card or places an order. "Check all offers for me" clicks Amazon's own offers link, its two tabs and "See more", then closes the list. It runs only when you click it and clicks nothing else.
- It does not read card numbers.

## How it works
| File | Job |
|---|---|
| `reader.js` | Page text → price, coupon, offers, EMI plans. Missing numbers stay missing; two different prices are shown as a question |
| `plan.js` | Those numbers + your cards → ways to pay, using the pick engine (`../ve.js`) |
| `panel.js` | The panel. Re-reads when the page changes |
| `options.*` | Your cards, bill dates and limit used |
| `bridge.js` | Copies cards from the Valyou web app in the same Chrome |

Amazon keeps showing the previous option's offers after you pick another one. The panel is a small bubble until it is clicked, and folds away when Amazon opens something over the page. `offersFor` in `reader.js` checks each list against the price on the page and ignores it if it belongs to another option.

The panel says how much it has read. A tab counts as fully read only when nothing is left behind "See more" and the biggest saving Amazon puts on the tab has been seen (`offerTabs`).

## Known limits
- Built from screenshots. Expect misreads; "Wrong? Copy details" copies what it read, without your name or address.
- The Goal priority, exchange offers and "See all EMI plans" are not covered yet.
- UPI ways are worked out in `plan.js` but not shown, because it is not confirmed that Amazon takes a credit card on UPI from another app.
- No-cost EMI charges assume 16% bank interest, because Amazon's list does not show the rate.
- Amazon's terms may not allow tools like this, least of all one that clicks through its offers. Settle that before anyone else uses it or it goes on the Chrome Web Store.

## Wallet file
`creditCards`, `debitCards`, `bankAccounts` (with `netbanking`) and `upiApps` (each with what is `linked` in it). Card ids come from `../catalogue.json`, which also decides credit or debit. A backup from the Valyou web app works too. See `FILE` in `test/fixture.mjs`.

## Build and test
```
node extension/build.mjs
node --test extension/test/plan.test.mjs
node extension/test/browser.cjs      # needs playwright
```
