// The panel on the Amazon page. Re-reads when the page changes; never clicks anything on its own.
(() => {
  const { build, inr, fmtDate, todayIst } = ValyouPlan;
  const VERSION = chrome.runtime.getManifest().version;
  const CAT = VALYOU_CATALOGUE;
  const KNOWN = new Map(CAT.cards.map((c) => [c.id, c]));

  let settings = null;      // { cards, salaryDay, used }
  let reading = null;
  let lens = 'value', part = 'later', open = false, more = false, chosenPrice = null;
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
    .big{font-size:22px;font-weight:700;line-height:1.2;letter-spacing:-.01em}
    .sub{color:#4b5160}
    dl{display:grid;grid-template-columns:auto 1fr;gap:6px 0}
    dt{color:#5a6070}
    dd{text-align:right;padding-left:14px;font-variant-numeric:tabular-nums}
    .seg{display:flex;background:#f1f3f7;border-radius:10px;padding:3px}
    .seg button{flex:1;padding:7px 6px;border-radius:8px;color:#4b5160}
    .seg button[aria-pressed=true]{background:#fff;color:#16181d;font-weight:650;box-shadow:0 1px 3px rgba(16,20,30,.16)}
    .act{width:100%;padding:10px 12px;border-radius:10px;background:#2447c8;color:#fff;font-weight:650}
    .act:hover{background:#1c3aa8}
    .ln{color:#2447c8;text-decoration:underline;text-underline-offset:2px;padding:4px 0;text-align:left}
    ul{list-style:none;padding:0}
    .how{font-size:15px;color:#4b5160}
    .proof{border-top:1px solid #eceef2;padding-top:12px;display:grid;gap:9px}
    .n{margin-left:auto;font-variant-numeric:tabular-nums;white-space:nowrap}
    .tabs{display:grid;gap:5px}
    .tabs li{display:flex;align-items:center;gap:8px}
    .tabs .n{color:#5a6070}
    .tick{width:18px;height:18px;border-radius:50%;border:1.5px solid #b9bfcb;display:grid;place-items:center;font-size:11px;line-height:1;color:#fff}
    .read .tick{background:#1c7a45;border-color:#1c7a45}
    .partly .tick{background:#b07300;border-color:#b07300}
    .list{display:grid;gap:7px}
    .list h3+ul{margin-bottom:5px}
    .list li{display:flex;flex-wrap:wrap;gap:0 10px;padding:6px 0;border-top:1px solid #f1f3f7}
    .list small{flex-basis:100%;color:#5a6070;font-size:12.5px}
    .list i{font-style:normal;font-size:11px;color:#4b5160;background:#f1f3f7;border-radius:5px;padding:1px 5px;margin-left:6px}
    .dim{color:#5a6070}
    h3{font-size:13px;font-weight:650;color:#4b5160}
    footer{display:flex;justify-content:space-between;gap:10px;border-top:1px solid #eceef2;padding:8px 16px;font-size:12.5px}
.pill{display:flex;align-items:center;gap:8px;background:#16181d;color:#fff;border-radius:999px;padding:6px 14px 6px 6px;font-size:13.5px;font-weight:600;box-shadow:0 4px 14px rgba(16,20,30,.28)}
    .pill:hover{background:#2a2e38}
    .pill b{width:26px;height:26px;border-radius:50%;background:#2447c8;display:grid;place-items:center;font-size:14px}
    .dot{width:8px;height:8px;border-radius:50%;background:#ffb52e}`;
  const box = h('div');
  root.append(css, box);

  // ------------------------------------------------------------- reading
  const itemKey = (r, price) => `${r.asin}|${price}`;

  function update() {
    if (location.href !== lastUrl) { lastUrl = location.href; chosenPrice = null; scanNote = null; }
    const r = ValyouReader.read(document, location.href);
    if (r.page === 'product') {
      if (r.price == null && r.clash && r.clash.includes(chosenPrice)) { r.price = chosenPrice; r.clash = null; }
      r.offersState = 'none'; r.offers = [];
      if (r.price) {
        const key = itemKey(r, r.price);
        const kept = offersByItem.get(key) || { rows: new Map(), sure: false };
        const id = (o) => `${o.kind}|${o.cardText.toLowerCase()}|${o.cashback}|${o.save}`;
        // Short offer cards: only those worked out for this exact price. ₹6 covers instalment rounding.
        for (const o of r.offerCards) if (Math.abs(o.basis - r.price) <= 6 && ![...kept.rows.values()].some((x) => !x.short && x.kind === o.kind)) kept.rows.set(id(o), { ...o, short: true });
        if (r.offerRows.length) {
          const f = ValyouReader.offersFor(r.offerRows, r.price, r.otherPrices);
          r.offerRows = ValyouReader.withoutCoupon(r.offerRows, r.coupon);
          if (f.state === 'other') { r.offersState = 'other'; r.offersPrice = f.price; for (const [k, o] of kept.rows) if (!o.short) kept.rows.delete(k); kept.sure = false; }
          else { for (const o of r.offerRows) { for (const [k, x] of kept.rows) if (x.short && x.kind === o.kind) kept.rows.delete(k); kept.rows.set(id(o), o); } if (f.state === 'match') kept.sure = true; }
        }
        offersByItem.set(key, kept);
        r.offers = [...kept.rows.values()];
        const longOnes = r.offers.filter((o) => !o.short);
        if (r.offersState !== 'other' && longOnes.length) r.offersState = kept.sure ? 'read' : 'unsure';
const shown = r.offerRows[0]?.kind;
        kept.top ||= {}; kept.more ||= {}; kept.count ||= {};
        if (shown && r.offersState !== 'other') {
          const most = Math.max(0, ...r.offerRows.map((o) => o.save || 0)), cut = r.coupon?.applied ? r.coupon.amount : 0;
          const top = r.offerTabs.top[shown];
          kept.count[shown] = Math.max(kept.count[shown] || 0, r.offerRows.length);
          // Either sign means rows are still hidden. Once the whole list has been seen, closing "See more" does not undo it.
          const all = !r.offerTabs.more && !(top && most < top - cut - 1 && !r.offerRows.some((o) => o.unclear));
          kept.more[shown] = all ? false : kept.more[shown] !== false;
        }
        r.tabs = {};
        for (const k of ['full', 'emi']) {
          const rows = longOnes.filter((o) => o.kind === k);
          r.tabs[k] = { count: kept.count[k] || 0, unclear: rows.filter((o) => o.unclear).length, state: !rows.length ? 'unread' : kept.more[k] ? 'partly' : 'read' };
        }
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

  const rs = (n) => inr(Math.round(n)); // whole rupees everywhere: paise add noise, not meaning
  const how = (w) => (w.kind === 'emi' ? `${rs(w.monthly)} × ${w.months} months` : w.kind === 'netbanking' ? 'From your bank account' : 'Pay in full');
  const shortCard = (t) => t.replace(/\s*-\s*EMI$/i, '').replace(/\s*\b(credit )?cards?$/i, '').trim();
  const small = (...k) => h('p', { class: 'sub' }, ...k);
  const link = (t, on) => h('button', { class: 'ln', onclick: on }, t);

  /** Three numbers at most: what you pay, what comes back, when the bill is due. */
  function facts(w) {
    const rows = [['You pay', rs(w.pay)]];
    if (w.kind === 'emi') rows.push(['EMI charges', `${w.feeKnown ? 'about' : 'at least'} ${rs(w.extra)}`]);
    else if (w.back) rows.push(['You get later', w.back.type === 'cashback' ? `${rs(w.back.value)} cashback` : `about ${rs(w.back.value)} in points`]);
    rows.push(w.credit ? [w.kind === 'emi' ? 'First bill' : 'Bill due', w.datesKnown ? fmtDate(w.dueDate) + (w.kind === 'full' ? ` (${w.freeDays} days)` : '') : 'dates missing'] : ['Leaves your account', 'today']);
    return h('dl', {}, rows.flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]));
  }

  /** Every offer that was read, and what became of it. */
  function checked(plan) {
    const v = plan.picks.value;
    const mine = [];
    const seen = new Set();
    for (const w of plan.ways) if (w.offer) {
      seen.add(w.offer);
      const gap = Math.round(w.real - v.real);
      mine.push({ name: w.label.replace(/, netbanking$/, ''), emi: w.kind === 'emi', save: w.off, gap, text: w === v ? 'the pick' : gap <= 0 ? 'same cost' : `costs ${rs(gap)} more` });
    }
    for (const x of plan.rejected) { seen.add(x.offer); mine.push({ name: shortCard(x.offer.cardText), emi: x.offer.kind === 'emi', save: x.offer.save, text: /leave out/i.test(x.why) ? 'leaves out your card' : 'not for your card' }); }
    for (const x of plan.unranked) {
      seen.add(x.offer);
      // Even with no EMI charges at all, would it win? If not, the missing plan does not matter.
      const open = x.unclear || plan.due - (x.offer.save || 0) < v.real - 1;
      mine.push({ name: x.label, emi: x.offer.kind === 'emi', save: x.offer.save, open, unclear: x.offer.unclear, text: x.unclear ? `Amazon says “${x.offer.unclear}”. Check it yourself` : open ? 'monthly plan not shown, so not compared' : `can’t beat ${v.label}, even with no charges` });
    }
    const others = (reading.offers || []).filter((o) => !seen.has(o));
    return { mine, others, total: (reading.offers || []).length };
  }

  /** Why nothing else won: one sentence, in rupees. */
  function verdict(plan, c) {
    const v = plan.picks.value;
    const name = v.label;
    if (v.offer) return `The ${rs(v.off)} discount makes ${name} the cheapest of your cards.`;
    const offers = c.mine.filter((m) => m.gap != null);
    const done = ['full', 'emi'].every((k) => reading.tabs?.[k]?.state === 'read');
    const unsure = c.mine.find((m) => m.open);
    if (unsure?.unclear) return `${unsure.name} has an offer I can’t work out: “${unsure.unclear}”. Check it before you pay.`;
    if (unsure) return `${unsure.name} EMI has ${rs(unsure.save)} off and could beat this, but Amazon hasn’t shown its monthly plan. Open “See all EMI plans” to check.`;
    const best = offers.sort((a, b) => a.gap - b.gap)[0];
    const next = plan.ways.find((w) => !w.offer && w.kind === 'full' && w.cardId !== v.cardId);
    const need = next ? ` Another card needs more than ${rs(next.real - v.real)} off to win.` : '';
    if (best && best.save) return `Best offer ${done ? '' : 'so far '}on your cards: ${rs(best.save)} off with ${best.name}${best.emi ? ' EMI' : ''}. ${name} still costs ${rs(best.gap)} less.`;
    return `${done ? 'No discount here works on your cards.' : `${name} gives the most back.`}${need}`;
  }

  function proof(plan, c) {
    const r = reading;
    const line = (k, label) => {
      const t = r.tabs?.[k] || { state: 'unread', count: 0 };
      const txt = t.state === 'read' ? `${t.count} ${t.count === 1 ? 'offer' : 'offers'} read` : t.state === 'partly' ? `${t.count} read, more hidden` : 'not read yet';
      return h('li', { class: t.state }, h('span', { class: 'tick', 'aria-hidden': 'true' }, t.state === 'read' ? '✓' : t.state === 'partly' ? '…' : ''), h('span', {}, label), h('span', { class: 'n' }, txt));
    };
    const todo = ['full', 'emi'].filter((k) => r.tabs?.[k]?.state !== 'read');
    return h('div', { class: 'proof' },
      h('ul', { class: 'tabs' }, line('full', 'Full payment'), line('emi', 'EMI plans')),
      scanNote ? small(scanNote) : null,
      todo.length && (findOffersLink() || ValyouReader.offersBox(document)) ? h('button', { class: 'act', onclick: scan }, 'Check all offers for me') : null,
      c.total ? link(more ? 'Hide offers' : `See all ${c.total} offers I checked`, () => { more = !more; draw(); }) : null,
      more ? offerList(c) : null);
  }

  function offerList(c) {
    const row = (name, emi, save, text, back) => h('li', {}, h('span', {}, name, emi ? h('i', {}, 'EMI') : null), h('span', { class: 'n' }, save == null && text && /^Amazon says/.test(text) ? 'not clear' : save ? `${rs(save)} ${back ? 'cashback' : 'off'}` : 'no discount'), text ? h('small', {}, text) : null);
    return h('div', { class: 'list' },
      h('h3', {}, c.mine.length ? 'On your cards' : 'None are on your cards'),
      c.mine.length ? h('ul', {}, c.mine.map((m) => row(m.name, m.emi, m.save, m.text))) : null,
      c.others.length ? h('h3', {}, 'Not your cards') : null,
      c.others.length ? h('ul', { class: 'dim' }, [...c.others].sort((a, b) => (b.save || 0) - (a.save || 0)).map((o) => row(shortCard(o.cardText), o.kind === 'emi', o.save, o.unclear ? `Amazon says “${o.unclear}”` : null, o.cashback))) : null);
  }

  function body() {
    const out = [];
    const r = reading;
    if (!settings || !settings.cards.length) return [h('p', {}, 'Add the cards you have, and Valyou will pick one for this payment.'), h('button', { class: 'act', onclick: openSettings }, 'Add my cards')];
    if (r.clash) return [h('p', {}, 'This page shows more than one price. Which one are you paying?'), ...r.clash.slice(0, 3).map((p) => h('button', { class: 'act', onclick: () => { chosenPrice = p; reading = null; update(); } }, inr(p)))];
    if (!r.price) return [h('p', {}, r.page === 'checkout' ? 'I can’t see an order total on this page yet.' : 'I can’t read the price on this page.')];

    const plan = build(r.page === 'checkout' ? { ...r, offers: [] } : r, settings, CAT, todayIst());
    const v = plan.picks.value;
    if (!v) return [h('p', {}, 'None of your saved cards could be worked out for this payment.')];
    const c = checked(plan);

    const cp = r.coupon;
    if (plan.coupon) out.push(h('p', { class: 'warn' }, `${cp.applied ? `${rs(plan.coupon)} coupon applied.` : `Click Apply Coupon first: ${rs(plan.coupon)} off.`} ${cp.expires === plan.date ? 'Ends tonight.' : cp.expires ? `Ends ${fmtDate(cp.expires)}.` : 'End date not shown.'}`));
    else if (plan.couponExpired) out.push(h('p', { class: 'warn' }, `The coupon ended on ${fmtDate(cp.expires)}.`));
    if (r.offersState === 'other') out.push(h('p', { class: 'warn' }, `Amazon’s open list is for a ${rs(r.offersPrice)} item, not this one. Close it and open it again.`));

    const seg = (label, items, cur, set) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, items.map(([k, t]) => h('button', { 'aria-pressed': String(cur === k), onclick: () => { set(k); draw(); } }, t)));
    out.push(seg('What matters most', [['value', 'Value'], ['time', 'Time']], lens, (k) => { lens = k; }));
    if (lens === 'time') out.push(seg('Pay later or in parts', [['later', 'Pay later'], ['parts', 'Pay in parts']], part, (k) => { part = k; }));

    const w = lens === 'value' ? v : plan.picks[part];
    if (w) {
      out.push(h('div', {}, h('div', { class: 'big' }, w.label.replace(/, netbanking$/, '')), h('div', { class: 'how' }, how(w))), facts(w));
      const gap = Math.round(w.real - v.real);
      if (lens === 'value') out.push(h('p', {}, verdict(plan, c)));
      else out.push(h('p', {}, gap <= 0 ? 'Also your cheapest way to pay.' : `Costs about ${rs(gap)} more than ${v.label} in full.`));
      if (w.offer && w.note && w.off) {
        const safe = plan.ways.find((x) => x.kind !== 'upi' && !(x.offer && x.note));
        out.push(small(`Check that ${rs(w.off)} comes off once you select the card.${safe && safe !== w ? ` If it doesn’t, use ${safe.label} in full.` : ''}`));
      }
      if (lens === 'value' && plan.cap && plan.cap.unit === 'inr') out.push(small(plan.cap.used == null ? `If this cycle’s ${rs(plan.cap.amount)} cashback limit is unused. ` : `Counts ${rs(plan.cap.used)} cashback already used this cycle. `, link('Change', openSettings)));
      if (lens === 'value' && plan.wait && !plan.wait.couponDies) out.push(small(`Pay from ${fmtDate(plan.wait.on)} instead and the bill is due ${fmtDate(plan.wait.dueDate)}.`));
    } else if (part === 'later') out.push(h('p', {}, 'I need your bill and due dates for this.'), h('button', { class: 'act', onclick: openSettings }, 'Add bill dates'));
    else out.push(h('p', {}, r.tabs?.emi?.state === 'read' ? 'No EMI plan here works on your cards.' : 'I haven’t seen an EMI plan for your cards yet.'));

    if (r.installation) out.push(small(`Installation is ${rs(r.installation)} extra and isn’t counted here.`));
    if (r.quantity > 1) out.push(small(`For ${r.quantity} items. Amazon may discount only one.`));
    if (r.page === 'checkout') out.push(small(r.couponInTotal ? `${rs(r.couponInTotal)} coupon is in this total.` : 'No coupon line on this page.'));
    else out.push(proof(plan, c));
    if (r.offersState === 'unsure') out.push(small('I couldn’t confirm these offers are for the option you selected.'));
    return out;
  }

  // ------------------------------------------------------------- read every offer, on the user's click
  let scanning = false, scanNote = null;
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const until = async (test, ms = 4000) => { for (let t = 0; t < ms; t += 150) { const v = test(); if (v) return v; await wait(150); } return null; };
  /** The innermost visible element in the offers list with exactly this text. Nothing outside the list is ever clicked. */
  const inList = (re) => { const b = ValyouReader.offersBox(document); return b ? [...b.querySelectorAll('*')].reverse().find((e) => re.test((e.innerText || '').replace(/\s+/g, ' ').trim()) && e.getClientRects().length) : null; };
  const TAB = { full: /^full payment( save .*)?$/i, emi: /^emi( plans?)?( save .*)?$/i };

  async function scan() {
    if (scanning) return;
    const url = location.href;
    const same = () => { if (location.href !== url) throw new Error('moved'); };
    scanning = true; scanNote = null; open = false; draw();
    let openedHere = false;
    try {
      if (!ValyouReader.offersBox(document)) { findOffersLink()?.click(); openedHere = true; await until(() => ValyouReader.offersBox(document), 6000); }
      for (const k of ['full', 'emi']) {
        same();
        const tab = await until(() => inList(TAB[k]), 1500);
        if (!tab) continue;
        tab.click(); await wait(500);
        for (let n = 0; n < 6; n++) {
          same(); update();
          const btn = inList(/^(see|show|view) more( offers)?$/i);
          if (!btn) break;
          btn.click(); await wait(500);
        }
        update();
      }
      const left = ['full', 'emi'].filter((k) => reading?.tabs?.[k]?.state !== 'read');
      if (left.length) scanNote = `I couldn’t read all of ${left.map((k) => (k === 'full' ? 'Full payment' : 'EMI plans')).join(' and ')}. Use “Wrong? Copy details” so it can be fixed.`;
      if (openedHere) closeList();
    } catch (e) { if (e.message !== 'moved') { console.warn('Valyou', e); scanNote = 'I couldn’t finish checking the offers.'; } }
    scanning = false; listWasOpen = false; open = true; draw();
  }
  function closeList() {
    let e = ValyouReader.offersBox(document);
    for (let i = 0; e && e !== document.body && i < 8; i++, e = e.parentElement) {
      const x = [...e.querySelectorAll('button, a, i, span, div')].find((b) => /^close$/i.test(b.getAttribute('aria-label') || '') || /(^|[ -])(sheet|popover|panel)-close/i.test(b.getAttribute('data-action') || '') || (b.tagName === 'BUTTON' && /^(close|×|✕)$/i.test(b.textContent.trim())));
      if (x && x.getClientRects().length) return x.click();
    }
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true }));
  }

  // ------------------------------------------------------------- keep out of Amazon's way
  let listWasOpen = false, side = 'right';
  /** Something of Amazon's that slides over the right of the page, whatever is inside it. */
  function sheetOpen() {
    const x = window.innerWidth, y = window.innerHeight;
    for (let e of document.elementsFromPoint(x - 120, y * 0.4)) {
      if (e === host) continue;
      for (; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
        if (getComputedStyle(e).position !== 'fixed') continue;
        const b = e.getBoundingClientRect();
        if (b.width > 240 && b.left > 60 && b.width < x * 0.85 && b.height > y * 0.6) return true;
      }
    }
    return false;
  }
  function keepClear() {
    const on = sheetOpen();
    if (on && !listWasOpen && open && !scanning) { open = false; draw(); } // the user is reading Amazon's panel now
    listWasOpen = on;
    const next = on ? 'left' : 'right';
    if (next !== side) { side = next; host.style.left = side === 'left' ? '16px' : 'auto'; host.style.right = side === 'left' ? 'auto' : '16px'; }
  }
  setInterval(() => { if (host.isConnected && !document.hidden) keepClear(); }, 500);
  document.addEventListener('pointerdown', (e) => { if (open && !e.composedPath().includes(host) && !scanning) { open = false; draw(); } }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { open = false; draw(); } });

  /** The bubble: the pick in two words, and a dot while there are offers left to check. */
  function bubble() {
    let text = 'How to pay', todo = false;
    if (scanning) text = 'Checking offers…';
    else if (settings?.cards.length && reading.price) {
      try {
        const v = build(reading.page === 'checkout' ? { ...reading, offers: [] } : reading, settings, CAT, todayIst()).picks.value;
        if (v) text = v.label.replace(/, netbanking$/, '') + (v.kind === 'emi' ? ' EMI' : '');
      } catch (e) { /* the panel says what went wrong */ }
      todo = reading.page === 'product' && ['full', 'emi'].some((k) => reading.tabs?.[k]?.state !== 'read');
    }
    return h('button', { class: 'pill', 'aria-label': `Valyou: ${text}${todo ? '. Offers not fully checked' : ''}`, onclick: () => { if (!scanning) { open = true; draw(); } } }, h('b', {}, 'V'), todo && text !== 'How to pay' ? `So far: ${text}` : text, todo ? h('span', { class: 'dot' }) : null);
  }

  function draw() {
    if (!reading) return;
    if (!host.isConnected) document.documentElement.append(host);
    if (!open) return box.replaceChildren(bubble());
    let content;
    try { content = body(); } catch (e) { console.warn('Valyou', e); content = [h('p', {}, 'Something went wrong working this out. Use “Wrong?” below and send me what it copies.')]; }
    const head = reading.price ? `${reading.page === 'checkout' ? 'Order total' : 'Price'} ${rs(reading.price * (reading.quantity || 1))}` : 'Valyou';
    const copy = h('button', { class: 'ln', onclick: async (e) => {
      const b = e.currentTarget;
      try { await navigator.clipboard.writeText(ValyouReader.report(document, location.href, { ...reading, sig: undefined }, VERSION)); b.textContent = 'Copied. Paste it to Claude'; } catch (err) { b.textContent = 'Copy was blocked'; }
    } }, 'Wrong? Copy details');
    const at = box.querySelector('.p')?.scrollTop || 0;
    box.replaceChildren(h('section', { class: 'p', 'aria-label': 'Valyou' },
      h('header', {}, h('b', {}, head), h('button', { class: 'x', 'aria-label': 'Close Valyou', onclick: () => { open = false; draw(); } }, '×')),
      h('div', { class: 'b' }, content),
      h('footer', {}, copy, h('button', { class: 'ln', onclick: openSettings }, 'My cards'))));
    box.querySelector('.p').scrollTop = at; // a re-read must not throw the reader back to the top
  }

  // ------------------------------------------------------------- start
  async function loadSettings() {
    const s = await chrome.storage.local.get(['wallet', 'fromApp']);
    settings = s.wallet?.cards?.length ? s.wallet : s.fromApp ? ValyouPlan.settingsFrom(s.fromApp, CAT) : { cards: [], used: {} };
    settings.cards = settings.cards.filter((c) => KNOWN.has(c.id));
  }
  chrome.storage.onChanged.addListener(() => loadSettings().then(draw));
  loadSettings().then(() => {
    update();
    new MutationObserver(soon).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'aria-hidden', 'value', 'aria-selected'] });
    document.addEventListener('change', soon, true);
  });
})();
