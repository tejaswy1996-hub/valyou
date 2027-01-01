// Reads an Amazon.in page the user has open. Works from visible text, because Amazon's class names change often.
// Anything it cannot find comes back as null, never as a guess. It makes no network requests.
globalThis.ValyouReader = (() => {
  const num = (s) => +String(s).replace(/,/g, '');
  const R = '₹\\s?([\\d,]+(?:\\.\\d{1,2})?)';
  const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;

  function toLines(text) {
    return String(text || '')
      .replace(/\u00a0|\u202f/g, ' ')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/\bRs\.?\s*(?=\d)/gi, '₹')
      .replace(/₹\s+(?=\d)/g, '₹')
      .replace(/[−–]\s*(?=₹)/g, '-')
      .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  }

  // ---------------------------------------------------------------- bank offers
  const NAME = /^(?:[\w&.' ()-]{0,45}\b(?:credit|debit) cards?(?: ?- ?EMI)?|one ?card(?: credit card)?|amazon pay (?:upi|later|balance)|[\w&.' ()-]{0,40}\bnet ?banking)$/i;
  const SAVE = new RegExp(`^save ${R}( as cashback)?$`, 'i');
  const PLAN = new RegExp(`^${R} ?[x×] ?(\\d{1,2}) ?m(?:onths?)?\\b(.*)$`, 'i');
  const TOTAL = new RegExp(`^total:? ?${R}`, 'i');
  const FEE = new RegExp(`${R} processing fee`, 'i');

  /** The rows of Amazon's payment offers list, whichever tab is showing. */
  function parseOfferRows(lines) {
    const rows = [];
    let cur = null;
    const close = () => { if (cur && (cur.save != null || cur.months)) rows.push(cur); cur = null; };
    lines.forEach((l, i) => {
      if (NAME.test(l)) {
        close();
        const s = i ? lines[i - 1].match(SAVE) : null;
        cur = { cardText: l, save: s ? num(s[1]) : null, cashback: !!(s && s[2]), at: i };
        return;
      }
      if (!cur) return;
      if (i - cur.at > 14 || /^see (all|more|less)\b/i.test(l)) return close();
      let m;
      if (!cur.months && (m = l.match(PLAN))) {
        cur.monthly = num(m[1]); cur.months = +m[2];
        // The label can wrap on to the next line.
        const label = `${m[3]} ${TOTAL.test(lines[i + 1] || '') ? '' : lines[i + 1] || ''}`;
        cur.noCost = /no[- ]cost/i.test(label);
        const rate = label.match(/(\d{1,2}(?:\.\d+)?) ?%/);
        if (rate && !cur.noCost) cur.interestPct = +rate[1];
      }
      if (cur.total == null && (m = l.match(TOTAL))) cur.total = num(m[1]);
      if (cur.fee == null && (m = l.match(FEE))) cur.fee = num(m[1]);
    });
    close();
    const emiTab = rows.some((r) => r.months);
    return rows.map(({ at, ...r }) => ({ ...r, kind: r.months || emiTab || /emi/i.test(r.cardText) ? 'emi' : 'full' }));
  }

  /**
   * How much of the open offers list is on screen. Amazon's tabs show each list's biggest saving, so a list whose
   * biggest saving I have not seen is not fully read. "See more" means the same.
   */
  function offerTabs(lines) {
    const m = lines.join(' ').match(new RegExp(`full payment(?: save (?:up to )?${R})?(?: as cashback)? emi(?: plans)?(?: save (?:up to )?${R})?`, 'i'));
    const last = lines.findLastIndex((l) => NAME.test(l));
    return { top: { full: m && m[1] ? num(m[1]) : null, emi: m && m[2] ? num(m[2]) : null }, more: last >= 0 && lines.slice(last, last + 14).some((l) => /^see more$/i.test(l)) };
  }

  /** The small offer cards on the product page: "No Cost EMI ₹4,873 x 6m / Coupon -₹2,000 / SBI Credit Card -₹750". */
  function parseOfferCards(lines) {
    const t = lines.join(' ');
    const re = new RegExp(`(?:(no cost )?emi ${R} ?[x×] ?(\\d{1,2}) ?m(?:onths?)?|buy for ${R})(?: coupon -${R})? ([\\w&.' ]{3,40}?(?:card|upi)s?) -${R}`, 'gi');
    return [...t.matchAll(re)].map((m) => {
      const coupon = m[5] ? num(m[5]) : 0;
      const save = num(m[7]);
      const after = m[4] ? num(m[4]) : num(m[2]) * +m[3];
      return {
        cardText: m[6].trim(), save, cashback: false, coupon, basis: after + coupon + save,
        ...(m[4] ? { kind: 'full' } : { kind: 'emi', noCost: !!m[1], monthly: num(m[2]), months: +m[3] }),
      };
    });
  }

  /**
   * Which price a list of offers was worked out for. Amazon keeps showing the last model's offers after you pick
   * another one, so this has to match the price on the page.
   */
  function offersFor(rows, price, otherPrices = []) {
    const totals = rows.filter((r) => r.total != null).map((r) => r.total + (r.cashback ? 0 : r.save || 0));
    if (totals.length) {
      if (totals.filter((t) => near(t, price, 6)).length * 2 > totals.length) return { state: 'match', price };
      return { state: 'other', price: Math.round(totals.sort((a, b) => a - b)[totals.length >> 1]) };
    }
    // Amazon Pay ICICI gives a flat 5% (3% without Prime), so its saving gives the price away.
    const ap = rows.find((r) => r.cashback && /amazon pay icici/i.test(r.cardText));
    if (ap) for (const pct of [0.05, 0.03]) {
      if (near(ap.save, price * pct)) return { state: 'match', price };
      const o = otherPrices.find((p) => near(ap.save, p * pct));
      if (o) return { state: 'other', price: o };
    }
    return { state: 'unknown', price: null };
  }

  // ---------------------------------------------------------------- price, coupon
  const visible = (el) => !!el && el.getClientRects().length > 0;

  function readPrice(doc, lines) {
    const found = [];
    const add = (from, v) => { const n = num(v); if (n > 0) found.push({ from, value: n }); };
    const inp = doc.querySelector('input[name*="customerVisiblePrice"][name*="amount"]');
    if (inp) add('buy box form', inp.value);
    for (const el of doc.querySelectorAll('#corePriceDisplay_desktop_feature_div .priceToPay, #corePrice_feature_div .a-price, #corePrice_desktop .apexPriceToPay, #price_inside_buybox')) {
      if (!visible(el)) continue;
      // With an EMI offer Amazon can show "₹5,332 /month" as the big price.
      if (/month/i.test((el.parentElement?.textContent || '').slice(0, 160))) continue;
      const m = toLines(el.textContent).join(' ').match(new RegExp(R));
      if (m) { add('price block', m[1]); break; }
    }
    const t = lines.join(' ');
    let m = t.match(new RegExp(`without exchange ${R}`, 'i'));
    if (m) add('without exchange', m[1]);
    m = t.match(new RegExp(`-\\d{1,2}% (?:${R} )?${R}(?! ?/ ?month)`, 'i'));
    if (m) add('discounted price', m[2]);
    const tally = new Map();
    for (const f of found) tally.set(f.value, (tally.get(f.value) || 0) + 1);
    const ranked = [...tally].sort((a, b) => b[1] - a[1]);
    // Two readings that tie are a disagreement: say so, do not choose.
    const clash = ranked.length > 1 && ranked[0][1] === ranked[1][1];
    return { price: ranked.length && !clash ? ranked[0][0] : null, clash: clash ? ranked.map((r) => r[0]) : null, found };
  }

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  function readCoupon(productLines, allLines, price, cards) {
    const t = productLines.join(' ');
    let amount = null, pct = null, m;
    if ((m = t.match(new RegExp(`coupon(?: discount)?:? (?:apply |save )?${R}`, 'i'))
      || t.match(new RegExp(`(?:apply|save) ${R} (?:with )?coupon`, 'i')))) amount = num(m[1]);
    else if ((m = t.match(/coupon(?: discount)?:? (?:apply |save )?(\d{1,2})%/i) || t.match(/(?:apply|save) (\d{1,2})% (?:with )?coupon/i))) pct = +m[1];
    else if (cards.some((c) => c.coupon)) amount = cards.find((c) => c.coupon).coupon;
    if (amount == null && pct == null) return null;
    if (amount == null && price) amount = Math.round(price * pct) / 100;
    if (amount == null || (price && amount >= price)) return null;
    const applied = /coupon (?:is |has been )?applied|applied coupon|remove coupon/i.test(t);
    const e = allLines.join(' ').match(/coupon expiry date:? (\d{1,2}) ([a-z]{3})[a-z]* (\d{4})/i);
    const mi = e ? MONTHS.indexOf(e[2].toLowerCase()) : -1;
    return { amount, pct, applied, expires: mi >= 0 ? `${e[3]}-${String(mi + 1).padStart(2, '0')}-${e[1].padStart(2, '0')}` : null };
  }

  // ---------------------------------------------------------------- pages
  const asinOf = (doc, url) => (url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/) || [])[1] || doc.querySelector('input#ASIN')?.value || null;

  function readProduct(doc, url) {
    const scope = doc.querySelector('#ppd') || doc.querySelector('#centerCol')?.parentElement;
    const all = toLines(doc.body.innerText);
    // Without the main block, stop before the carousels, which carry other products' prices and coupons.
    const cut = all.findIndex((l) => /^(about this item|products related to|frequently bought together|customers who)/i.test(l));
    const product = scope ? toLines(scope.innerText) : all.slice(0, cut > 0 ? cut : all.length);
    const p = readPrice(doc, product);
    const cards = parseOfferCards(product);
    const swatches = [...doc.querySelectorAll('[id^="tp-inline-twister"] li, [id^="variation_"] li, #twister li')]
      .map((li) => (toLines(li.innerText).join(' ').match(new RegExp(R)) || [])[1]).filter(Boolean).map(num);
    const qty = +(doc.querySelector('select#quantity')?.value || 1) || 1;
    return {
      page: 'product',
      asin: asinOf(doc, url),
      title: toLines(doc.querySelector('#productTitle')?.textContent).join(' ') || null,
      ...p,
      quantity: qty,
      otherPrices: [...new Set(swatches)].filter((s) => s !== p.price),
      coupon: readCoupon(product, all, p.price, cards),
      offerCards: cards,
      offerRows: parseOfferRows(all),
      offerTabs: offerTabs(all),
    };
  }

  /** Payment page: reads the order total and discount lines. It never looks at card fields. */
  function readCheckout(doc) {
    const t = toLines(doc.body.innerText).join(' ');
    const m = t.match(new RegExp(`order total:? ${R}`, 'i'));
    const c = t.match(new RegExp(`coupon(?: savings| discount| applied)?:? -${R}`, 'i'));
    return { page: 'checkout', price: m ? num(m[1]) : null, couponInTotal: c ? num(c[1]) : null };
  }

  const isCheckout = (url) => /amazon\.in\/(checkout|gp\/buy)\//.test(url);
  const read = (doc, url) => (isCheckout(url) ? readCheckout(doc) : readProduct(doc, url));

  /** What to send when a number is wrong. Money and offer lines only; no name, address or order details. */
  function report(doc, url, reading, version) {
    const keep = /₹|coupon|\bemi\b|credit card|debit card|offers?\b|one ?card/i;
    const drop = /deliver|hello|account|gift card|balance|pin ?code|\b\d{6}\b|\d{4,}[ -]?\d{4}|@/i;
    const path = (el) => { const out = []; for (let e = el; e && e !== doc.body && out.length < 6; e = e.parentElement) out.push(e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + [...e.classList].slice(0, 3).map((c) => `.${c}`).join('')); return out.join(' < '); };
    const spots = [];
    if (!isCheckout(url)) for (const el of doc.querySelectorAll('span, div, button, a, label, li')) {
      if (spots.length >= 40) break;
      if (el.children.length > 2 || !visible(el)) continue;
      const s = toLines(el.innerText).join(' ');
      if (s.length < 90 && /coupon|^save ₹|no cost emi|all offers|order total|₹[\d,]+ ?[x×]/i.test(s) && !drop.test(s)) spots.push(`${s} :: ${path(el)}`);
    }
    const lines = isCheckout(url) ? [] : toLines(doc.body.innerText).filter((l) => l.length < 160 && keep.test(l) && !drop.test(l)).slice(0, 220);
    return JSON.stringify({ valyou: version, page: reading.page, asin: reading.asin || null, reading, lines, spots }, null, 1);
  }

  return { toLines, parseOfferRows, offerTabs, parseOfferCards, offersFor, read, report, isCheckout, num };
})();
