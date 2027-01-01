# Valyou

At the checkout: which card, UPI app and coupon to use, what you get back, and how many interest-free days you get.

**Live app:** https://tejaswy1996-hub.github.io/valyou/ — open it on your phone and tap **Install** (Chrome on Android) or **Share → Add to Home Screen** (Safari on iPhone).

## Privacy
Everything you enter (cards, bill dates, apps, coupons, logged payments) is stored only in your browser's localStorage. Nothing is uploaded. Wallet → Export backup saves it as a file. No real wallet ships with the app: first launch asks you to add your own cards, or try a demo wallet.

The page loads fonts from Google Fonts, logos from Google's public favicon service (a fixed list of shops, apps and banks), and the screenshot reader (tesseract.js) from jsDelivr when you first use it. None of these requests carry your data.

## Files
Static files, no build step.
- `index.html` layout and styles; `app.js` the app; `data.js` card art, logos, places, demo wallet.
- `ve.js` the pick engine (bundled from `valyou-engine` with `npx esbuild src/index.ts --bundle --format=iife --global-name=VE --minify`).
- `catalogue.json` card reward rules.
- `extension/` Chrome extension that reads Amazon.in checkouts (private test, see its README).
- `sw.js` offline cache and Android share target. Bump `V` when files change so phones update.
