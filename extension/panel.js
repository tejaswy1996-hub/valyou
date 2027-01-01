// The panel on the Amazon page. Re-reads when the page changes; never clicks anything on its own.
(() => {
  const { build, inr, fmtDate, todayIst } = ValyouPlan;
  const VERSION = chrome.runtime.getManifest().version;
  const CAT = VALYOU_CATALOGUE;
  const SNAP = new Map(CAT.cards.map((c) => [c.id, c]));

  let settings = null;      // { cards, salaryDay, used }
  let reading = null;
  let lens = 'value', part = 'later', open = true, more = false, chosenPrice = null;
  let lastUrl = location.href;
  const offersByItem = new Map(); // asin|price → { rows: Map, state }

  // ------------------------------------------------------------- small DOM helper (text only, never HTML from the page)
  const h = (tag, props = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k.startsWith('on') ? e.addEventListener(k.slice(2), v) : k === 'class' ? (e.className = v) : e.setAttribute(k, v);
    e.append(...kids.flat().filter((k) => k != null && k !== false));
    return e;
  };

  const host = document.createElement('div');
  host.id = 'valyou-panel';
  host.style.cssText = 'all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483000';
  const root = host.attachShadow({ mode: 'open' });
  const css = document.createElement('style');
  css.textContent = `
    :host{color-scheme:light}
    *{box-sizing:border-box;margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
    .p{width:336px;max-height:min(620px,calc(100vh - 32px));overflow:auto;background:#fff;color:#16181d;border:1px solid #d9dce3;border-radius:14px;box-shadow:0 10px 32px rgba(16,20,30,.2);font-size:14px;line-height:1.42}
    header{display:flex;align-items:center;gap:8px;padding:10px 12px 10px 16px;border-bottom:1px solid #eceef2}
    header b{font-size:14px;flex:1}
    button{font:inherit;cursor:pointer;background:none;border:0;color:inherit}
    button:focus-visible{outline:2px solid #2447c8;outline-offset:2px}
    .x{min-width:32px;height:32px;border-radius:8px;color:#5a6070;font-size:18px;line-height:1}
    .x:hover{background:#f1f3f7}
    .b{padding:14px 16px;display:grid;gap:12px}
    .warn{background:#fff4dc;color:#5f4200;border-radius:10px;padding:9px 11px}
    .big{font-size:21px;font-weight:700;line-height:1.22;letter-spacing:-.01em}
    .sub{color:#4b5160}
    dl{display:grid;grid-template-columns:auto 1fr;gap:6px 0}
    dt{color:#5a6070}
    dd{text-align:right;padding-left:14px;font-variant-numeric:tabular-nums}
    dd small{display:block;color:#5a6070;font-size:12.5px}
    .real{border-top:1px solid #eceef2;padding-top:6px;font-weight:650;color:#16181d}
    .seg{display:flex;background:#f1f3f7;border-radius:10px;padding:3px}
    .seg button{flex:1;padding:7px 6px;border-radius:8px;color:#4b5160}
    .seg button[aria-pressed=true]{background:#fff;color:#16181d;font-weight:650;box-shadow:0 1px 3px rgba(16,20,30,.16)}
    .act{width:100%;padding:10px 12px;border-radius:10px;background:#2447c8;color:#fff;font-weight:650}
    .act:hover{background:#1c3aa8}
    .ln{color:#2447c8;text-decoration:underline;text-underline-offset:2px;padding:4px 0;text-align:left}
    ul{list-style:none;padding:0;display:grid;gap:9px}
    li{display:grid;gap:1px}
    li div{display:flex;justify-content:space-between;gap:12px}
    li span:last-child{font-variant-numeric:tabular-nums;white-space:nowrap}
    li small{color:#5a6070;font-size:12.5px}
    h3{font-size:13px;font-weight:650;color:#4b5160}
    footer{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #eceef2;padding:8px 16px;font-size:12.5px}
    .pill{background:#16181d;color:#fff;border-radius:999px;padding:11px 16px;font-size:14px;font-weight:650;box-shadow:0 6px 20px rgba(16,20,30,.3)}`;
  const box = h('div');
  root.append(css, box);

  // ------------------------------------------------------------- reading
  const itemKey = (r, price) => `${r.asin}|${price}`;

  function update() {
    if (location.href !== lastUrl) { lastUrl = location.href; chosenPrice = null; }
    const r = ValyouReader.read(document, location.href);
    if (r.page === 'product') {
      if (r.price == null && r.clash && r.clash.includes(chosenPrice)) { r.price = chosenPrice; r.clash = null; }
      r.offersState = 'none'; r.offers = [];
      if (r.price) {
        const key = itemKey(r, r.price);
        const kept = offersByItem.get(key) || { rows: new Map(), sure: false };
        const id = (o) => `${o.kind}|${o.cardText.toLowerCase()}|${o.cashback}`;
        // Short offer cards: only those worked out for this exact price. ₹6 covers instalment rounding.
        for (const o of r.offerCards) if (Math.abs(o.basis - r.price) <= 6 && !kept.rows.has(id(o))) kept.rows.set(id(o), { ...o, short: true });
        if (r.offerRows.length) {
          const f = ValyouReader.offersFor(r.offerRows, r.price, r.otherPrices);
          if (f.state === 'other') { r.offersState = 'other'; r.offersPrice = f.price; for (const [k, o] of kept.rows) if (!o.short) kept.rows.delete(k); kept.sure = false; }
          else { for (const o of r.offerRows) kept.rows.set(id(o), o); if (f.state === 'match') kept.sure = true; }
        }
        offersByItem.set(key, kept);
        r.offers = [...kept.rows.values()];
        const longOnes = r.offers.filter((o) => !o.short);
        if (r.offersState !== 'other' && longOnes.length) r.offersState = kept.sure ? 'read' : 'unsure';
        r.seenFull = longOnes.some((o) => o.kind === 'full'); r.seenEmi = longOnes.some((o) => o.kind === 'emi');
      }
    }
    const sig = JSON.stringify(r);
    if (reading && reading.sig === sig) return;
    reading = { ...r, sig };
    draw();
  }

  let timer = null, lastRun = 0;
  const soon = () => { if (!timer) timer = setTimeout(() => { timer = null; lastRun = Date.now(); try { update(); } catch (e) { console.warn('Valyou could not read this page', e); } }, Math.max(350, 1200 - (Date.now() - lastRun))); };

  // ------------------------------------------------------------- drawing
  const openSettings = () => chrome.runtime.sendMessage('open-settings');
  const findOffersLink = () => [...document.querySelectorAll('a, button, [role=button], span')].find((e) => /^(see )?all offers( & | and )discounts|^see all offers/i.test((e.textContent || '').trim()) && (e.textContent || '').trim().length < 40 && e.getClientRects().length);

  function wayLine(w) {
    if (w.kind === 'emi') return `${w.label}, ${abt(w.monthly)} × ${w.months} months`;
    return w.kind === 'upi' || w.kind === 'netbanking' ? w.label : `${w.label}, in full`;
  }
  const abt = (n) => inr(Math.round(n)); // estimates are shown to the rupee
  const costText = (w) => (w.kind === 'emi' || w.back?.type === 'points' ? `About ${abt(w.real)}` : inr(w.real));
  const backText = (b) => (!b ? 'Nothing' : b.type === 'cashback' ? inr(b.value) : b.amount ? `${Math.round(b.amount).toLocaleString('en-IN')} ${/scapia/i.test(b.currency) ? 'coins' : b.currency}, worth about ${abt(b.value)}` : `Worth about ${abt(b.value)}`);

  function facts(w, plan) {
    const rows = [];
    const row = (k, v, small) => rows.push(h('dt', {}, k), h('dd', {}, v, small ? h('small', {}, small) : null));
    if (plan.coupon) row('Coupon now', '−' + inr(plan.coupon));
    if (w.off) row('Card discount now', '−' + inr(w.off));
    row('You pay', inr(w.pay), w.kind === 'emi' ? `${abt(w.monthly)} a month for ${w.months} months` : null);
    if (w.kind === 'emi') row('EMI charges', (w.feeKnown ? 'About ' : 'At least ') + abt(w.extra), w.noCost ? (w.feeKnown ? 'GST on interest, plus the bank’s fee' : 'GST on interest. The bank’s fee isn’t shown') : 'Interest, GST and fees');
    if (w.back) row(w.back.type === 'cashback' ? 'Cashback later' : 'Points later', backText(w.back), w.back.type === 'cashback' ? 'On your card statement, not off the price' : null);
    if (w.credit) row(w.kind === 'emi' ? 'First bill due' : 'Bill due', w.datesKnown ? fmtDate(w.dueDate) : 'Add bill dates', w.datesKnown && w.kind === 'full' ? `${w.freeDays} days from today` : null);
    else row('Leaves your account', 'Today');
    rows.push(h('dt', { class: 'real' }, 'Real cost'), h('dd', { class: 'real' }, costText(w)));
    return h('dl', {}, rows);
  }

  function reason(w, plan) {
    const v = plan.picks.value;
    if (lens === 'time' && part === 'later') {
      const gap = w.real - v.real;
      return w === v ? 'Longest time to pay, and also the lowest real cost.' : `Longest time to pay. It costs about ${abt(gap)} more than ${v.label}${v.kind === 'emi' ? ' on EMI' : ''}.`;
    }
    if (lens === 'time') { const gap = w.real - v.real; return gap > 0 ? `Cheapest way to split it. ${wayLine(v)}, costs about ${abt(gap)} less.` : 'Cheapest way to split it, and the lowest real cost.'; }
    const next = plan.ways.find((x) => x.cardId !== v.cardId && x.kind !== 'upi');
    return next ? `Lowest real cost. Next best is ${wayLine(next)}, about ${abt(next.real - v.real)} more.` : 'Lowest real cost.';
  }

  function body() {
    const out = [];
    const r = reading;
    if (!settings || !settings.cards.length) {
      return [h('p', {}, 'Add the cards you have, and Valyou will pick one for this payment.'), h('button', { class: 'act', onclick: openSettings }, 'Add my cards')];
    }
    if (r.clash) {
      return [h('p', {}, 'This page shows more than one price. Which one are you paying?'), ...r.clash.slice(0, 3).map((p) => h('button', { class: 'act', onclick: () => { chosenPrice = p; reading = null; update(); } }, inr(p)))];
    }
    if (!r.price) return [h('p', {}, r.page === 'checkout' ? 'I can’t see an order total on this page yet.' : 'I can’t read the price on this page.')];

    const plan = build(r.page === 'checkout' ? { ...r, offers: [] } : r, settings, CAT, todayIst());
    if (!plan.picks.value) return [h('p', {}, 'None of your saved cards could be worked out for this payment.')];

    // Deadlines and traps come before the answer.
    const c = r.coupon;
    if (plan.coupon) {
      const end = c.expires === plan.date ? 'It ends tonight.' : c.expires ? `It ends ${fmtDate(c.expires)}.` : 'I can’t see when it ends. Open its Details to check.';
      out.push(h('p', { class: 'warn' }, `${c.applied ? `Your ${inr(plan.coupon)} coupon is applied.` : `Click Apply Coupon on the page first: ${inr(plan.coupon)} off.`} ${end}`));
    } else if (plan.couponExpired) out.push(h('p', { class: 'warn' }, `The coupon ended on ${fmtDate(c.expires)}, so it isn’t counted.`));
    if (r.offersState === 'other') out.push(h('p', { class: 'warn' }, `The open offers list is for a ${inr(r.offersPrice)} item, not this one at ${inr(r.price)}. I’m ignoring it. Close it and open it again.`));

    out.push(h('div', { class: 'seg', role: 'group', 'aria-label': 'What matters most' },
      ...[['value', 'Value'], ['time', 'Time']].map(([k, t]) => h('button', { 'aria-pressed': String(lens === k), onclick: () => { lens = k; more = false; draw(); } }, t))));
    if (lens === 'time') out.push(h('div', { class: 'seg', role: 'group', 'aria-label': 'Pay later or in parts' },
      ...[['later', 'Pay later'], ['parts', 'Pay in parts']].map(([k, t]) => h('button', { 'aria-pressed': String(part === k), onclick: () => { part = k; draw(); } }, t))));

    const w = lens === 'value' ? plan.picks.value : plan.picks[part];
    const needOffers = r.page === 'product' && (r.offersState === 'none' || r.offersState === 'other' || !r.seenFull || !r.seenEmi);
    if (w) {
      out.push(h('div', {}, h('div', { class: 'big' }, wayLine(w)), h('p', { class: 'sub' }, reason(w, plan))));
      out.push(facts(w, plan));
      const nets = settings.cards.find((x) => x.id === w.cardId)?.networks || [];
      if (w.cardId === 'icici-sapphiro' && nets.length > 1) out.push(h('p', { class: 'sub' }, `Your ${nets.join(' or ')} both earn the same here.`));
      if (w.note) out.push(h('p', { class: 'warn' }, w.note + '.'));
      if (lens === 'value' && plan.cap) out.push(h('p', { class: 'sub' }, plan.cap.used == null ? `Assumes you have earned nothing towards this card’s ${plan.cap.unit === 'inr' ? inr(plan.cap.amount) : plan.cap.amount.toLocaleString('en-IN') + ' point'} limit this cycle. ` : `Counts the ${plan.cap.unit === 'inr' ? inr(plan.cap.used) : plan.cap.used + ' points'} you have already earned this cycle. `, h('button', { class: 'ln', onclick: openSettings }, 'Change')));
      if (lens === 'value' && plan.wait && !plan.wait.couponDies) out.push(h('p', { class: 'sub' }, `Not in a hurry? From ${fmtDate(plan.wait.on)} the bill moves to ${fmtDate(plan.wait.dueDate)}${plan.wait.more > 0 ? `, and you get ${inr(plan.wait.more)} more back` : ''}${plan.wait.couponUnknown ? ', if the coupon is still there' : ''}. The price could change.`));
      if (lens === 'time' && part === 'later' && plan.undated.length) out.push(h('p', { class: 'sub' }, `Not compared, because I don’t have their bill dates: ${plan.undated.join(', ')}. `, h('button', { class: 'ln', onclick: openSettings }, 'Add dates')));
    } else if (part === 'later') {
      out.push(h('p', {}, 'I need your bill and due dates to compare how long each card gives you.'), h('button', { class: 'act', onclick: openSettings }, 'Add bill dates'));
    } else {
      out.push(h('p', {}, needOffers ? 'I haven’t seen an EMI plan for your cards yet. Open the offers list and its EMI tab.' : 'Amazon shows no EMI plan that your cards can use.'));
    }

    if (r.page === 'product' && r.quantity > 1) out.push(h('p', { class: 'sub' }, `For ${r.quantity} items. Amazon may apply the coupon and offers to one only.`));
    if (r.page === 'checkout') out.push(h('p', { class: 'sub' }, `Worked out on the order total of ${inr(r.price)}. ${r.couponInTotal ? `The ${inr(r.couponInTotal)} coupon is in it.` : 'I don’t see a coupon line on this page.'} A bank discount may appear only after you select its card.`));
    if (needOffers) {
      const link = findOffersLink();
      out.push(h('p', { class: 'sub' }, r.offersState === 'none' || r.offersState === 'other' ? 'I haven’t read the full bank offers, so this could change.' : `I have read the ${r.seenFull ? 'full payment' : 'EMI'} tab. Open the ${r.seenFull ? 'EMI plans' : 'full payment'} tab too.`));
      if (link && (r.offersState === 'none' || r.offersState === 'other')) out.push(h('button', { class: 'act', onclick: () => link.click() }, 'Open the bank offers'));
    } else if (r.offersState === 'unsure') out.push(h('p', { class: 'sub' }, 'I couldn’t confirm these offers are for the option you selected. Check the discount at payment.'));

    out.push(h('button', { class: 'ln', 'aria-expanded': String(more), onclick: () => { more = !more; draw(); } }, more ? 'Hide other ways' : 'Other ways and offers'));
    if (more) {
      const best = new Map();
      for (const x of plan.ways) { const k = x.kind === 'upi' ? x.label : x.cardId + x.kind; if (!best.has(k)) best.set(k, x); }
      out.push(h('h3', {}, 'Your cards, lowest real cost first'));
      out.push(h('ul', {}, [...best.values()].map((x) => h('li', {}, h('div', {}, h('span', {}, wayLine(x)), h('span', {}, costText(x))), h('small', {}, [x.off ? `${inr(x.off)} off now` : null, x.back ? `${backText(x.back)} later` : null, x.kind === 'emi' ? `about ${abt(x.extra)} charges` : x.credit && x.datesKnown ? `due ${fmtDate(x.dueDate)}` : null, x.bonus ? `includes ${abt(x.bonus)} for passing ₹20,000 in POP this month` : null, x.kind === 'upi' && x.credit ? 'check that Amazon takes a credit card on UPI' : null].filter(Boolean).join(' · ') || 'No reward, leaves your account today')))));
      const no = [
        ...plan.rejected.map((x) => [`${x.offer.cardText}: ${inr(x.offer.save || 0)} off${x.offer.kind === 'emi' ? ' on EMI' : ''}`, /likely|leave out/i.test(x.why) ? `Your ${SNAP.get(x.cardId)?.card_name || 'card'} is usually left out of this one` : x.why]),
        ...plan.unranked.map((x) => [`${x.offer.cardText}: ${inr(x.offer.save || 0)} off`, 'Your card fits, but Amazon hasn’t shown its monthly plan, so I can’t work out the cost']),
        ...plan.missed.slice(0, 2).map((x) => [`${x.cardText}: ${inr(x.save)} off`, /net ?banking/i.test(x.cardText) ? 'You don’t have an account there' : 'You don’t have this card']),
      ];
      if (no.length) out.push(h('h3', {}, 'Offers not used'), h('ul', {}, no.map(([a, b]) => h('li', {}, h('span', { style: 'white-space:normal' }, a), h('small', {}, b)))));
    }
    return out;
  }

  function draw() {
    if (!reading) return;
    if (!host.isConnected) document.documentElement.append(host);
    if (!open) return box.replaceChildren(h('button', { class: 'pill', onclick: () => { open = true; draw(); } }, 'Valyou: how to pay'));
    let content;
    try { content = body(); } catch (e) { console.warn('Valyou', e); content = [h('p', {}, 'Something went wrong working this out. Use “Number wrong?” below and send me what it copies.')]; }
    const head = reading.price ? `${reading.page === 'checkout' ? 'Order total' : 'Price'} ${inr(reading.price * (reading.quantity || 1))}` : 'Valyou';
    const copy = h('button', { class: 'ln', onclick: async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(ValyouReader.report(document, location.href, { ...reading, sig: undefined }, VERSION)); b.textContent = 'Copied. Paste it to Claude'; } catch (err) { b.textContent = 'Copy was blocked'; }
    } }, 'Number wrong? Copy details');
    box.replaceChildren(h('section', { class: 'p', 'aria-label': 'Valyou' },
      h('header', {}, h('b', {}, head), h('button', { class: 'x', 'aria-label': 'Close Valyou', onclick: () => { open = false; draw(); } }, '×')),
      h('div', { class: 'b' }, content),
      h('footer', {}, copy, h('button', { class: 'ln', onclick: openSettings }, 'My cards'))));
  }

  // ------------------------------------------------------------- start
  async function loadSettings() {
    const s = await chrome.storage.local.get(['wallet', 'fromApp']);
    settings = s.wallet?.cards?.length ? s.wallet : s.fromApp ? ValyouPlan.settingsFrom(s.fromApp, CAT) : { cards: [], used: {} };
    settings.cards = settings.cards.filter((c) => SNAP.has(c.id));
  }
  chrome.storage.onChanged.addListener(() => loadSettings().then(draw));
  loadSettings().then(() => {
    update();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'aria-hidden', 'value', 'aria-selected'] });
    document.addEventListener('change', soon, true);
  });
})();
