// node extension/test/browser.cjs [screenshot-dir]   Loads the built extension in Chromium on made-up pages. Needs playwright.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
(async () => {
  const { productPage, checkoutPage, FILE } = await import('./fixture.mjs');
  const ext = path.join(__dirname, '..', 'dist', 'valyou-extension');
  const shots = process.argv[2];
  const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'valyou-')), { channel: 'chromium', headless: true, viewport: { width: 1360, height: 860 }, deviceScaleFactor: shots ? 2 : 1, args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] });
  try {
    let opts = {}; const outside = [];
    await ctx.route(/^https?:/, (r) => {
      const u = r.request().url();
      if (/amazon\.in\/checkout/.test(u)) return r.fulfill({ contentType: 'text/html', body: checkoutPage(29990) });
      if (/amazon\.in\/.*dp\//.test(u)) return r.fulfill({ contentType: 'text/html', body: productPage(opts) });
      if (!/favicon/.test(u)) outside.push(u);
      return r.abort();
    });
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    // Installing opens the wallet page by itself. Let that finish, or it can land in the tab under test.
    for (let i = 0; i < 50 && !ctx.pages().some((p) => p.url().endsWith('/options.html')); i++) await new Promise((r) => setTimeout(r, 100));
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => { if (/valyou/i.test(m.text())) errors.push(m.text()); });
    const panel = page.locator('#valyou-panel');
    const text = () => panel.locator('section').innerText();
    const has = (re) => page.waitForFunction((s) => new RegExp(s, 'i').test(document.querySelector('#valyou-panel')?.shadowRoot.querySelector('section')?.innerText || ''), re.source, { timeout: 6000 }).catch(async () => assert.fail(`no ${re} in:\n${await text()}`));
    const shot = (n) => shots && page.screenshot({ path: path.join(shots, n + '.png') });
    const go = (o = {}, url = 'https://www.amazon.in/Sample-AC/dp/B0GMD5NPX6/') => { opts = o; return page.goto(url); };

    await go(); await has(/Add the cards you have/);
    // Settings page: load a wallet file, check it is kept.
    const id = new URL(sw.url()).host; const op = await ctx.newPage(); await op.goto(`chrome-extension://${id}/options.html`);
    await op.setInputFiles('#file', { name: 'w.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(process.env.WALLET ? JSON.parse(fs.readFileSync(process.env.WALLET)) : FILE)) });
    await op.getByText('Loaded 7 cards').waitFor(); await op.getByText('Credit cards (5)').waitFor(); await op.getByText('Debit cards (2)').waitFor(); await op.getByText('Added in POP').waitFor(); await op.reload(); await op.getByText('Debit cards (2)').waitFor(); assert.equal(await op.locator('#upi article input:checked').count(), 4); if (shots) await op.screenshot({ fullPage: true, path: path.join(shots, 'settings.png') });

    const d = new Date(Date.now() + 5.5 * 36e5), today = `${d.getUTCDate()} ${d.toLocaleString('en', { month: 'long', timeZone: 'UTC' })} ${d.getUTCFullYear()}`;
    await go({ expires: today }); await has(/SBI Cashback\s+Pay in full/); await has(/Ends tonight/); await has(/Click Apply Coupon first/);
    let t = await text(); assert.match(t, /Price ₹31,990/); assert.match(t, /₹1,500 cashback/); assert.match(t, /Full payment\s+not read yet/); await shot('1-product');
    await page.click('#apply'); await has(/coupon applied/);
    // Offers: opened by the user's click on our button. "See more" hides the biggest saving until it is clicked.
    await panel.getByText('Read the bank offers').click(); await has(/3 read, more hidden/); await page.click('#more'); await has(/Full payment\s+\d offers read/); await has(/Click the EMI plans tab/);
    await page.waitForFunction(() => { const a = document.querySelector('#valyou-panel').getBoundingClientRect(), b = document.querySelector('#sheet').getBoundingClientRect(); return a.right <= b.left; }); await shot('2-docked');
    await page.click('#t-emi'); await has(/EMI plans\s+\d offers read/);
    t = await text(); assert.doesNotMatch(t, /not read|hidden|couldn’t confirm/); assert.match(t, /Best offer on your cards: ₹5 off with Sapphiro/); await shot('3-read');
    assert.ok(t.split(/\s+/).length < 90, `panel is ${t.split(/\s+/).length} words`);
    await panel.getByText(/See all \d+ offers/).click(); await has(/Not your cards/); t = await text();
    assert.match(t, /SBI\s*EMI\s*₹1,125 off\s+leaves out your card/i); assert.match(t, /OneCard\s*EMI/); assert.match(t, /Indian Bank\s+₹3,500 off/); assert.match(t, /Scapia Visa\s*EMI\s*₹1,500 off\s+can’t beat SBI Cashback/); assert.match(t, /Amazon Pay ICICI Bank\s+₹1,600 cashback/); await panel.locator('.p').evaluate((e) => { e.scrollTop = 9999; }); await page.evaluate(() => document.querySelector('#sheet').append(' ')); await shot('4-offers');
    await page.click('#x'); await page.waitForFunction(() => document.querySelector('#valyou-panel').getBoundingClientRect().right > innerWidth - 40);
    await panel.getByText('Hide offers').click();
    await panel.getByText('Time', { exact: true }).click(); await has(/Scapia Visa\s+Pay in full/); await shot('5-later');
    await panel.getByText('Pay in parts').click(); await has(/× 6 months/); await shot('6-parts');
    // A stale offers list for another option.
    await go({ panelPrice: 36990 }); await has(/SBI Cashback/); await page.click('#all'); await page.click('#t-emi'); await has(/for a ₹36,990 item, not this one/); assert.doesNotMatch(await text(), /No discount here/); await shot('7-stale');
    await page.click('#t-full'); await page.waitForTimeout(1500); await has(/for a ₹36,990 item/);
    // No coupon, ordinary price block; quantity.
    await go({ coupon: 0, emiFirst: false }); await has(/Price ₹31,990/); assert.doesNotMatch(await text(), /Apply Coupon/);
    await page.selectOption('#quantity', '2'); await has(/Price ₹63,980/);
    // The report leaves out name, address and pin code.
    const rep = await page.evaluate(() => 0).then(async () => { await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'https://www.amazon.in' }); await panel.getByText('Wrong? Copy details').click(); await panel.getByText('Copied').waitFor(); return page.evaluate(() => navigator.clipboard.readText()); });
    assert.match(rep, /31,990/); assert.doesNotMatch(rep, /Asha|Hyderabad|500001/);
    await go({}, 'https://www.amazon.in/checkout/p/p-1/pay'); await has(/Order total ₹29,990/); await has(/₹2,000 coupon is in this total/); await shot('8-checkout');
    assert.deepEqual(errors, []); assert.deepEqual(outside, [], 'the extension must not contact anyone');
    console.log('browser checks passed');
  } finally { await ctx.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
