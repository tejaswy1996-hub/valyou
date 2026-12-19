// Valyou app. Everything the user enters stays in this browser's localStorage.
(() => {
'use strict';
// ================================================================ helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n, dp) => { const a = Math.abs(n); const v = a < 100 && dp !== 0 && Math.round(a) !== a ? a.toLocaleString('en-IN', { maximumFractionDigits: dp ?? 1 }) : Math.round(a).toLocaleString('en-IN'); return (n < 0 ? '−' : '') + '₹' + v; };
const num = (n) => Math.round(n).toLocaleString('en-IN');
const pad2 = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const D = (s) => new Date(s + 'T12:00:00');
const today = () => iso(new Date());
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return iso(d); };
const dayDiff = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const fmtD = (s) => D(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const ord = (n) => n + ([, 'st', 'nd', 'rd'][n % 10 > 3 || [11, 12, 13].includes(n % 100) ? 0 : n % 10] || 'th');
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
const clone = (o) => JSON.parse(JSON.stringify(o));
let toastT;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ================================================================ state
const LS = 'valyou.v2';
const blank = () => ({ v: 2, setupDone: false, demo: false, cards: [], apps: [], bankUpi: true, appRules: [], usage: { caps: {}, spend: {} }, recent: [], coupons: [], prefs: { salaryDay: null, motive: 'money', goal: null }, over: { caps: {} } });
let S = blank();
try {
  const raw = localStorage.getItem(LS);
  if (raw) S = { ...blank(), ...JSON.parse(raw) };
  else {
    const old = localStorage.getItem('valyou.v1'); // carry over a v1 wallet on this device
    if (old) {
      const o = JSON.parse(old).S || {};
      S.cards = (o.cards || []).map((c) => ({ id: c.id, networks: c.networks, statementDay: c.cycle > 1 ? c.cycle - 1 : null, dueDay: null }));
      S.apps = (o.apps || []).map((id) => ({ id, why: [] }));
      S.appRules = o.appRules || []; S.usage = o.usage || S.usage; S.bankUpi = o.bankUpi !== false; S.setupDone = !!o.setupDone;
    }
  }
} catch (e) { console.warn(e); }
S.prefs = { ...blank().prefs, ...(S.prefs || {}) }; S.appRules = (S.appRules || []).filter((r) => r.seed !== 'pop-bank'); // the engine now knows POP's own coins S.over = { caps: {}, ...(S.over || {}) };
const save = () => { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { toast('Could not save on this device'); } };

let CAT = null, CATX = null, byId = new Map();
function rebuildCat() { // the catalogue with the user's own corrections (e.g. a cap the bank changed)
  CATX = clone(CAT);
  for (const k of CATX.cards) for (const r of k.rules) { const o = S.over.caps[r.rule_id]; if (o != null && r.cap) r.cap.amount = o; }
  byId = new Map(CATX.cards.map((x) => [x.id, x]));
}
const card = (id) => byId.get(id);
const mine = (id) => S.cards.find((c) => c.id === id);
const appOf = (id) => VD.APPS.find((a) => a.id === id);
const hasApp = (id) => S.apps.some((a) => a.id === id);
const short = (k) => k ? k.card_name.replace(/ Credit Card$| Card$/, '').replace(/^(CASHBACK) SBI$/, 'SBI Cashback') : '';
function cardName(id) { const k = card(id); if (!k) return id; const n = short(k); return /SBI|HDFC|ICICI|Axis|Kotak|IDFC|YES|AU|HSBC/i.test(n) ? n : n; }

function wallet() {
  return {
    bankUpi: S.bankUpi !== false,
    cards: S.cards.map((c) => ({ card_id: c.id, networks: c.networks, cycleStartDay: c.statementDay ? (c.statementDay % 28) + 1 : 1, statementDay: c.statementDay || undefined, dueDay: c.dueDay || undefined, pointValueInr: c.pointValueInr || undefined, pointsBalance: c.points ?? undefined, capOverrides: capOverridesFor(c.id) })),
  };
}
function capOverridesFor(id) { const o = {}; for (const [rid, v] of Object.entries(S.over.caps)) if (rid.startsWith(id + '#')) o[rid] = v; return Object.keys(o).length ? o : undefined; }
const PREF = { money: 'value', cash: 'cash', time: 'time', goal: 'goal' };
const profile = () => { const g = S.prefs.goal; return { preference: PREF[S.prefs.motive] || 'value', salaryDay: S.prefs.salaryDay || undefined, goal: g && g.text ? { kind: 'travel', label: g.text, cardId: g.cardId || undefined, date: g.date || undefined } : undefined }; };

// ================================================================ visuals
function logo(o, cls = '') { // o: {name, domain, bg, ink, mono}
  const m = esc(o.mono || (o.name || '?').replace(/[^A-Za-z0-9]/g, '').charAt(0));
  const img = o.domain ? `<img src="${VD.fav(o.domain)}" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<span class="lg ${cls}" style="background:${o.bg || '#2a2e40'};color:${o.ink || '#fff'}">${m}${img}</span>`;
}
const bankLogo = (bank, cls) => { const b = VD.BANKS[bank] || {}; return logo({ name: bank, domain: b.domain, bg: b.color, mono: bank.charAt(0) }, cls); };
const NET = {
  Visa: '<svg viewBox="0 0 60 20"><text x="0" y="17" font-family="Arial Black,Arial" font-weight="900" font-style="italic" font-size="20" fill="currentColor">VISA</text></svg>',
  Mastercard: '<svg viewBox="0 0 38 24"><circle cx="13" cy="12" r="11" fill="#eb001b"/><circle cx="25" cy="12" r="11" fill="#f79e1b"/><path d="M19 3.3a11 11 0 0 1 0 17.4 11 11 0 0 1 0-17.4z" fill="#ff5f00"/></svg>',
  RuPay: '<svg viewBox="0 0 64 20"><text x="0" y="16" font-family="Arial" font-weight="900" font-style="italic" font-size="17" fill="currentColor">RuPay</text><path d="M54 3l8 7-8 7z" fill="#f47920"/><path d="M50 3l8 7-8 7z" fill="#139847" opacity=".9"/></svg>',
  'American Express': '<svg viewBox="0 0 40 24"><rect width="40" height="24" rx="3" fill="#2e77bc"/><text x="20" y="16" text-anchor="middle" font-family="Arial" font-weight="900" font-size="10" fill="#fff">AMEX</text></svg>',
  'Diners Club': '<svg viewBox="0 0 30 24"><circle cx="15" cy="12" r="11" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M11 6v12M19 6v12" stroke="currentColor" stroke-width="2.5"/></svg>',
};
const NFC = '<svg class="nfc" viewBox="0 0 24 28" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 8c2 3.5 2 8.5 0 12M10 5c3.5 5 3.5 13 0 18M15 2c5 7 5 17 0 24"/></svg>';
function cardArt(id, network, extra = '', style = '', attrs = '') {
  const k = card(id) || { bank: '', card_name: id, networks: [] };
  const b = VD.BANKS[k.bank] || { color: '#333', short: k.bank };
  const a = VD.ART[id] || { bg: `linear-gradient(135deg,${b.color},#111 130%)`, pat: 'arc' };
  const net = network || (mine(id)?.networks || k.networks)[0];
  const last4 = String(Math.abs([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 9000 + 1000);
  return `<div class="cc ${a.metal ? 'metal' : ''} ${extra}" ${attrs} data-pat="${a.pat || 'arc'}" style="background:${a.bg};--ink2:${a.ink || '#fff'};color:${a.ink || '#fff'};${style}">
    <div class="row" style="gap:.6em"><div class="bk">${esc(b.short || k.bank)}</div><div class="mk">${esc(a.mark || '')}</div></div>
    <span class="chip"></span>${NFC}
    <div class="num">•••• ${last4}</div>
    <div class="ft"><div class="cn">${esc(short(k))}</div><div class="net">${NET[net] || ''}</div></div></div>`;
}
const confDot = (c) => `<span class="cf ${c}">${c === 'high' ? 'Sure' : c === 'medium' ? 'Likely' : 'Check'}</span>`;

// ================================================================ timeline
function dim(y, m) { return new Date(y, m + 1, 0).getDate(); }
function mk(y, m, d) { const t = new Date(y, m, 1, 12); return iso(new Date(t.getFullYear(), t.getMonth(), Math.min(d, dim(t.getFullYear(), t.getMonth())), 12)); }
function nextStatement(pay, sd) { const d = D(pay); return d.getDate() <= sd ? mk(d.getFullYear(), d.getMonth(), sd) : mk(d.getFullYear(), d.getMonth() + 1, sd); }
function dueAfter(stmt, dd) { const s = D(stmt); return dd > s.getDate() ? mk(s.getFullYear(), s.getMonth(), dd) : mk(s.getFullYear(), s.getMonth() + 1, dd); }
function salaryCovering(due, pay) { // latest salary day on or before the due date, and whether it comes after the payment
  const sd = S.prefs.salaryDay; if (!sd) return null;
  const d = D(due); let s = mk(d.getFullYear(), d.getMonth(), sd); if (s > due) s = mk(d.getFullYear(), d.getMonth() - 1, sd);
  let n = 0; for (let x = s; x > pay; x = mk(D(x).getFullYear(), D(x).getMonth() - 1, sd)) n++;
  return { date: s, after: s > pay, count: n };
}
function timeline(o, pay) {
  if (o.freeDays != null && o.timeline) {
    if (o.rail === 'bank_upi' || !o.isCredit) return { pay, now: true, days: 0 };
    if (o.timeline.known === false) return { pay, unknown: true };
    const sal = o.timeline.salaryDate ? { date: o.timeline.salaryDate, after: o.timeline.salaryDate > pay, count: o.timeline.salariesBeforeDue || 0 } : salaryCovering(o.dueDate, pay);
    return { pay, stmt: o.statementDate, due: o.dueDate, days: o.freeDays, sal, float: o.timeline.floatValueInr };
  }
  if (o.rail === 'bank_upi' || !o.isCredit) return { pay, now: true, days: 0 };
  const c = mine(o.cardId);
  if (!c || !c.statementDay) return { pay, unknown: true };
  const stmt = nextStatement(pay, c.statementDay);
  const due = dueAfter(stmt, c.dueDay || ((c.statementDay + 19) % 28) + 1);
  return { pay, stmt, due, days: dayDiff(pay, due), sal: salaryCovering(due, pay), guessDue: !c.dueDay };
}

// ================================================================ engine glue
function pointsOf(o) {
  if ('points' in o) return o.points ? { ...o.points, amount: o.points.amount } : null;
  const k = card(o.cardId); if (!k || !(o.rewardInr > 0)) return null;
  const cur = k.reward_currency || {};
  const isPts = k.card_type !== 'cashback' && k.card_type !== 'debit' && !/cash ?back|balance/i.test(cur.name || '');
  if (!isPts) return null;
  const val = mine(o.cardId)?.pointValueInr || cur.value_inr || 1;
  const travelOnly = /scapia|myCash|miles/i.test(cur.name || '');
  return { amount: Math.round((o.rewardInr - (o.appValue || 0)) / val), currency: cur.name || 'points', valueInr: o.rewardInr - (o.appValue || 0), cashValueInr: travelOnly ? null : o.rewardInr - (o.appValue || 0), note: cur.value_note };
}
function matchWhere(rule, txn) {
  const w = (rule.where || '').trim().toLowerCase(); if (!w) return true;
  const name = (txn.merchantName || '').toLowerCase();
  return w.split(',').map((s) => s.trim()).filter(Boolean).some((x) => name.includes(x) || txn.categories.includes(x) || (x === 'qr' && txn.channel === 'in_store'));
}
const CONF = ['low', 'medium', 'high'];
const minC = (a, b) => (CONF.indexOf(a) <= CONF.indexOf(b) ? a : b);
function ask(input) {
  const res = VE.pickCard(input, wallet(), CATX, S.usage, { profile: profile() });
  const amt = res.txn.amountInr, t = today();
  const extra = [];
  for (const r of S.appRules) { // app cashback the user added (e.g. PhonePe 2% up to ₹50)
    if (r.off || !hasApp(r.app) || (r.until && r.until < t) || amt < (+r.min || 0) || !matchWhere(r, res.txn)) continue;
    for (const o of res.options) {
      if (o.rail === 'card' || o.upiApp) continue;
      if (r.rail === 'bank' && o.rail !== 'bank_upi') continue;
      if (r.rail === 'credit' && o.rail !== 'rupay_upi') continue;
      let v = r.kind === 'pct' ? (amt * +r.value) / 100 : +r.value; if (+r.max) v = Math.min(v, +r.max); v = Math.round(v * 100) / 100;
      if (!(v > 0)) continue;
      const an = appOf(r.app)?.name || r.app;
      extra.push({ ...o, upiApp: an, appId: r.app, appRule: r, appValue: v, label: (o.rail === 'bank_upi' ? 'Bank UPI' : o.label.replace(/ on UPI.*$/, '') + ' on UPI') + ' · ' + an,
        rewardInr: o.rewardInr + v, netInr: Math.round((o.netInr + v) * 100) / 100, netPct: ((o.netInr + v) / amt) * 100,
        reason: (o.netInr > 0 ? o.reason.replace(/\.$/, '') + '. Plus ' : '') + an + ' ' + (r.label || 'offer') + ' = ' + inr(v) + '.', confidence: minC(o.confidence, r.conf || 'medium') });
    }
  }
  let all = [...res.options, ...extra];
  // bank offers shown at this checkout (e.g. ₹6,300 off with Axis cards)
  for (const off of A.offers) {
    all = all.map((o) => (o.cardId === off.cardId && o.rail === 'card' ? { ...o, offerInr: (o.offerInr || 0) + off.amount, netInr: o.netInr + off.amount, reason: o.reason.replace(/\.$/, '') + `. Plus ${inr(off.amount)} instant bank discount at checkout.` } : o));
  }
  const seen = new Set();
  all = all.sort((a, b) => b.netInr - a.netInr).filter((o) => { const k = o.cardId + '|' + o.rail + '|' + (o.appId || o.upiApp || ''); if (seen.has(k)) return false; seen.add(k); return true; });
  const pay = A.date;
  all = all.map((o) => { const pts = pointsOf(o); const cash = o.cashInr != null ? o.cashInr + (o.appValue || 0) + (o.offerInr || 0) : pts ? (o.appValue || 0) + (o.offerInr || 0) : o.rewardInr + (o.offerInr || 0); return { ...o, pts, cash, tl: timeline(o, pay) }; });
  return { txn: res.txn, options: all, raw: res };
}
function goalCard() { const g = S.prefs.goal; return g && g.cardId && mine(g.cardId) ? g.cardId : null; }
function rank(list, lens) {
  const L = list.slice();
  const byNet = (a, b) => b.netInr - a.netInr || (a.isCredit === b.isCredit ? 0 : a.isCredit ? -1 : 1) || CONF.indexOf(b.confidence) - CONF.indexOf(a.confidence);
  if (lens === 'time') {
    const best = Math.max(...L.map((o) => o.netInr));
    const ok = (o) => o.netInr >= best - Math.max(30, Math.abs(best) * 0.5); // don't trade real money for days
    const days = (o) => (o.tl.days ?? -1) + (o.tl.sal ? o.tl.sal.count * 0.01 : 0);
    return L.sort((a, b) => ok(b) - ok(a) || days(b) - days(a) || byNet(a, b));
  }
  if (lens === 'cash' && L.every((o) => o.cashNetInr != null)) return L.sort((a, b) => (b.cashNetInr + (b.appValue || 0) + (b.offerInr || 0)) - (a.cashNetInr + (a.appValue || 0) + (a.offerInr || 0)) || byNet(a, b));
  if (lens === 'goal' && L.every((o) => o.goalValueInr != null) && S.prefs.goal) return L.sort((a, b) => b.goalValueInr - a.goalValueInr || byNet(a, b));
  if (lens === 'goal') {
    const g = goalCard();
    const gv = (o) => (g && o.cardId === g && o.rewardInr > 0 && o.netInr >= 0 ? 1 : 0);
    return L.sort((a, b) => gv(b) - gv(a) || byNet(a, b));
  }
  return L.sort(byNet);
}

// ================================================================ tabs
const TABS = [
  { id: 'pay', label: 'Pay', svg: '<rect x="3" y="6" width="18" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 15h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M15 3l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id: 'tr', label: 'Treasures', svg: '<path d="M4 9h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 9l2-5h14l2 5M12 9v12M9 13h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' },
  { id: 'vault', label: 'Vault', svg: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 6v12" stroke="currentColor" stroke-width="2" stroke-dasharray="2 2"/>' },
  { id: 'wal', label: 'Wallet', svg: '<path d="M4 7a2 2 0 0 1 2-2h11v4" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="8" width="18" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16.5" cy="14" r="1.5" fill="currentColor"/>' },
];
let cur = 'pay';
function go(id) {
  cur = id; document.body.dataset.tab = id;
  $$('.scr').forEach((s) => s.classList.toggle('on', s.id === 's-' + id));
  $('#boot').hidden = true; $('#nav').hidden = id === 'setup';
  $('#app').style.paddingBottom = id === 'setup' ? '0' : '';
  renderTabs();
  ({ pay: renderPay, tr: renderTr, vault: renderVault, wal: renderWal, setup: renderWelcome })[id]();
  if (id !== 'setup' && location.hash !== '#' + id) try { history.replaceState(null, '', '#' + id); } catch (e) {}
  window.scrollTo(0, 0);
}
function renderTabs() {
  const tn = treasureCount(), vn = S.coupons.filter((c) => !c.used && c.expires && dayDiff(today(), c.expires) <= 3 && dayDiff(today(), c.expires) >= 0).length;
  $('#tabs').innerHTML = TABS.map((t) => `<button data-tab="${t.id}" class="${cur === t.id ? 'on' : ''}" aria-label="${t.label}"><svg viewBox="0 0 24 24">${t.svg}</svg>${t.label}${t.id === 'tr' && tn ? `<span class="dot">${tn}</span>` : ''}${t.id === 'vault' && vn ? `<span class="dot">${vn}</span>` : ''}</button>`).join('');
}
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });

// ================================================================ sheet
let onSheetClose = null;
function openSheet(html, full) { $('#sheetin').innerHTML = (full ? '' : '<div class="grab"></div>') + html; $('#sheet').classList.toggle('full', !!full); $('#sheet').classList.add('on'); $('#sheetin').scrollTop = 0; }
function closeSheet() { $('#sheet').classList.remove('on'); const f = onSheetClose; onSheetClose = null; if (f) f(); }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet' || e.target.closest('[data-close]')) closeSheet(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('#sheet').classList.contains('on')) closeSheet(); });

// ================================================================ PAY
const A = { amt: '', where: null, qrOnly: false, when: 'today', date: today(), src: null, offers: [], lens: null, seg: 'best', result: null, stale: false };
const amtEl = $('#amt');
amtEl.addEventListener('input', () => {
  const d = amtEl.value.replace(/[^0-9]/g, '').slice(0, 8).replace(/^0+/, '');
  A.amt = d; amtEl.value = d ? (+d).toLocaleString('en-IN') : ''; A.src = null; $('#amtsrc').textContent = '';
  markStale();
});
amtEl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { amtEl.blur(); run(); } });
function markStale() { if (A.result) { A.stale = true; $('#result').style.opacity = '.45'; } updateCta(); }
function updateCta() {
  const b = $('#go'); const n = +A.amt;
  b.textContent = A.result && A.stale && n > 0 ? `Update for ₹${num(n)}` : A.result && !A.stale ? 'Check again' : 'Find my best way to pay';
  b.classList.toggle('stale', !!(n > 0 && (A.stale || !A.result)));
}
function whereInput() {
  const w = A.where; if (!w) return { channel: 'online' };
  const inp = { ...(w.inp || {}) };
  if (A.qrOnly) inp.accepts = { card: false, upi: true };
  if (w.link) inp.link = w.link;
  return inp;
}
function renderWhere() {
  const w = A.where;
  let h = `<div class="lab">Where are you paying?</div>`;
  if (w && (w.type === 'merchant' || w.type === 'link' || w.type === 'shot')) {
    h += `<div class="selrow">${logo({ name: w.name, domain: w.domain, bg: '#2a2e40' })}<div class="sp"><b>${esc(w.name)}</b><div class="xs mut">${w.type === 'link' ? 'From the link you pasted' : w.type === 'shot' ? 'Read from your screenshot' : 'Picked from the list'}${w.guess ? ' · treated as an online shop' : ''}</div></div><button class="ib" data-clearwhere aria-label="Change place">✕</button></div>`;
  } else {
    h += `<div class="places">${VD.PLACES.slice(0, 7).map((p) => `<button class="place ${w && w.id === p.id ? 'on' : ''}" data-place="${p.id}">${logo(p)}<span>${esc(p.name)}</span></button>`).join('')}<button class="place" data-more>${logo({ name: '+', mono: '⌕', bg: '#1d2030', ink: '#c8f560' })}<span>Search all</span></button></div>`;
    h += `<div class="lab" style="margin-top:14px">or what kind of payment</div><div class="chips">${VD.KINDS.map((k) => `<button class="chip ${w && w.id === k.id ? 'on' : ''}" data-kind="${k.id}">${k.icon} ${esc(k.name)}</button>`).join('')}</div>`;
    const more = w && w.type === 'place' && VD.PLACES.findIndex((p) => p.id === w.id) >= 7;
    if (more) h += `<div class="selrow" style="margin-top:8px">${logo(w)}<b class="sp">${esc(w.name)}</b><button class="ib" data-clearwhere aria-label="Clear">✕</button></div>`;
    const k = w && w.type === 'kind' && VD.KINDS.find((x) => x.id === w.id);
    if (k && k.qrToggle) h += `<div class="wrap" style="margin-top:8px"><button class="chip ${A.qrOnly ? 'on' : ''}" data-qr>${A.qrOnly ? '✓ ' : ''}Only QR / UPI accepted here</button></div>`;
  }
  $('#wherebox').innerHTML = h;
}
$('#wherebox').addEventListener('click', (e) => {
  const p = e.target.closest('[data-place]'), k = e.target.closest('[data-kind]');
  if (p) { const x = VD.PLACES.find((y) => y.id === p.dataset.place); A.where = A.where?.id === x.id ? null : { type: 'place', ...x }; A.qrOnly = false; }
  else if (k) { const x = VD.KINDS.find((y) => y.id === k.dataset.kind); A.where = A.where?.id === x.id ? null : { type: 'kind', ...x }; A.qrOnly = false; }
  else if (e.target.closest('[data-qr]')) A.qrOnly = !A.qrOnly;
  else if (e.target.closest('[data-clearwhere]')) A.where = null;
  else if (e.target.closest('[data-more]')) { openMerchants(); return; }
  else return;
  renderWhere(); markStale();
});
function renderWhen() {
  const sd = S.prefs.salaryDay;
  const lbl = A.when === 'date' ? fmtD(A.date) : 'Pick a date';
  $('#whenbox').innerHTML = `<div class="lab">When will you pay? <span class="sp"></span>${sd ? `<button class="xs mut" data-sal>💼 Salary on the ${ord(sd)}</button>` : `<button class="xs" style="color:var(--pay)" data-sal>+ Add salary day</button>`}</div>
   <div class="wrap"><button class="chip ${A.when === 'today' ? 'on' : ''}" data-when="today">Today</button><button class="chip ${A.when === 'tomorrow' ? 'on' : ''}" data-when="tomorrow">Tomorrow</button>
   <label class="chip ${A.when === 'date' ? 'on' : ''}" style="position:relative;cursor:pointer">📅 ${lbl}<input type="date" id="pdate" min="${today()}" value="${A.date}" style="position:absolute;inset:0;opacity:0;min-height:0;cursor:pointer"></label></div>`;
}
$('#whenbox').addEventListener('click', (e) => {
  const b = e.target.closest('[data-when]');
  if (b) { A.when = b.dataset.when; A.date = A.when === 'tomorrow' ? addDays(today(), 1) : today(); renderWhen(); markStale(); }
  if (e.target.closest('[data-sal]')) openPrefs();
});
$('#whenbox').addEventListener('change', (e) => { if (e.target.id === 'pdate' && e.target.value) { A.when = 'date'; A.date = e.target.value < today() ? today() : e.target.value; renderWhen(); markStale(); } });
$('#go').addEventListener('click', () => run());
function renderPay() {
  if (!CAT) return;
  if (!S.cards.length && !S.setupDone) { go('setup'); return; }
  amtEl.value = A.amt ? (+A.amt).toLocaleString('en-IN') : '';
  renderWhere(); renderWhen(); updateCta();
  if (A.result) renderResult(false);
}
function run() {
  const amt = +A.amt;
  if (!(amt > 0)) { amtEl.focus(); toast('Type the amount first'); return; }
  if (!S.cards.length) { toast('Add a card in Wallet first'); go('wal'); return; }
  amtEl.blur();
  let r;
  try { r = ask({ amountInr: amt, date: A.date, ...whereInput() }); } catch (e) { $('#result').innerHTML = `<div class="hint">${esc(e.message)}</div>`; return; }
  A.result = r; A.stale = false; A.seg = 'best'; $('#result').style.opacity = '';
  if (!A.lens) A.lens = S.prefs.motive || 'money';
  renderResult(true); updateCta();
  setTimeout(() => $('#result').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }), 60);
}
function headline(o, lens, r) {
  if (lens === 'time') { const d = o.tl.days; return d == null ? { txt: '—', lbl: 'days to pay', sub: 'Add bill dates in Wallet to see this' } : { txt: String(d), lbl: d === 1 ? 'day to pay' : 'days to pay, interest-free', sub: o.tl.due ? `Due ${fmtD(o.tl.due)}` : '' }; }
  if (lens === 'goal' && o.pts && o.cardId === goalCard()) return { txt: num(o.pts.amount), lbl: esc(o.pts.currency), sub: `towards ${esc(S.prefs.goal.text || 'your goal')}` };
  const n = Math.max(0, lens === 'cash' && o.cashNetInr != null ? o.cashNetInr + (o.appValue || 0) + (o.offerInr || 0) : o.netInr);
  return { txt: '₹' + num(n), lbl: n > 0 ? 'back on this payment' : 'no rewards here', sub: o.pts ? `as ${num(o.pts.amount)} ${esc(o.pts.currency)}${o.valueBasis ? ' · valued ' + esc(o.valueBasis) : ''}` : n > 0 ? 'as cashback' : r.options.length > 1 ? 'Every option earns about the same' : '' };
}
function slotHTML(txt) {
  return [...txt].map((ch, i) => (/\d/.test(ch) ? `<span class="reel" data-d="${ch}" style="transition-delay:${i * 90}ms">${[...'0123456789012345678901234567890123456789'.slice(0, 30)].map((x) => `<span>${x}</span>`).join('')}<span>${ch}</span></span>` : `<span class="st">${esc(ch)}</span>`)).join('');
}
function spinSlot(el, animate) {
  const reels = $$('.reel', el);
  reels.forEach((r) => { const n = r.children.length - 1; if (!animate || reduced) { r.style.transition = 'none'; r.style.transform = `translateY(-${n}em)`; } });
  if (animate && !reduced) requestAnimationFrame(() => requestAnimationFrame(() => reels.forEach((r) => { r.style.transform = `translateY(-${r.children.length - 1}em)`; })));
}
function howTo(o, txn) {
  const multi = (mine(o.cardId)?.networks || []).length > 1;
  if (o.rail === 'card') return (txn.channel === 'online' ? 'Enter this card at checkout' : 'Tap or swipe this card') + (multi && o.network ? ` (${o.network})` : '');
  if (o.rail === 'rupay_upi') return 'Pay by UPI with this RuPay card' + (o.upiApp ? ' in ' + o.upiApp : '');
  if (o.rail === 'bank_upi') return 'Pay by UPI from your bank account' + (o.upiApp ? ' in ' + o.upiApp : '');
  return '';
}
function vals(o, compact) {
  const v = [];
  if (o.cash > 0.4) v.push(`<span class="vc cash">${inr(o.cash, 0)} cash</span>`);
  if (o.pts && o.pts.amount > 0) v.push(`<span class="vc pts">${num(o.pts.amount)} ${esc(compact ? o.pts.currency.replace(/ ?Reward Points|Points/i, ' pts') : o.pts.currency)}${o.pts.cashValueInr != null ? ` ≈ ${inr(o.pts.cashValueInr, 0)} cash` : ` ≈ ${inr(o.pts.valueInr, 0)}${o.valueBasis ? ' ' + esc(o.valueBasis) : ''}`}</span>`);
  if (o.valueRangeInr && o.valueRangeInr.high - o.valueRangeInr.low >= 1) v.push(`<span class="vc pts" style="background:rgba(124,200,255,.12);color:var(--days)">worth ${inr(o.valueRangeInr.low + (o.appValue || 0) + (o.offerInr || 0), 0)} to ${inr(o.valueRangeInr.high + (o.appValue || 0) + (o.offerInr || 0), 0)}</span>`);
  if (o.dccFeeInr > 0.4) v.push(`<span class="vc cost">−${inr(o.dccFeeInr, 0)} DCC</span>`);
  if (o.forexFeeInr > 0.4) v.push(`<span class="vc cost">−${inr(o.forexFeeInr, 0)} forex</span>`);
  const other = o.costInr - (o.dccFeeInr || 0) - (o.forexFeeInr || 0);
  if (other > 0.4) v.push(`<span class="vc cost">−${inr(other, 0)} fees</span>`);
  if (!v.length) v.push('<span class="vc zero">No rewards</span>');
  if (o.tl && o.tl.days != null) v.push(`<span class="vc days">${o.tl.days ? o.tl.days + ' days to pay' : 'Paid today'}</span>`);
  if (goalCard() && o.cardId === goalCard() && o.rewardInr > 0) v.push(`<span class="vc goal">★ Goal card</span>`);
  return v.join('');
}
function optThumb(o) {
  if (o.cardId && card(o.cardId)) return `<div class="thumb">${cardArt(o.cardId, o.network, 'mini')}</div>`;
  const a = o.appId ? appOf(o.appId) : null;
  return `<div style="width:58px;display:grid;place-items:center">${a ? logo(a) : logo({ name: 'UPI', mono: 'UPI', bg: '#1d2030', ink: '#7cc8ff' })}</div>`;
}
function tlHTML(t) {
  if (!t) return '';
  if (t.now) return `<div class="tl sm"><b>Money leaves your account today.</b> <span class="mut">UPI from a bank account gives no interest-free days.</span></div>`;
  if (t.unknown) return `<div class="tl sm"><span class="mut">Add this card's bill date and due date in Wallet to see how long you get to pay.</span></div>`;
  const sal = t.sal ? (t.sal.after ? `Paid from your ${fmtD(t.sal.date)} salary` : `⚠ Due before your next salary`) : '';
  return `<div class="tl"><div class="row xs"><b style="color:var(--days)">${t.days} interest-free days</b><span class="sp"></span><span class="mut">${sal}</span></div>
    <div class="bar"><b></b><i></i><b></b><i></i><b style="background:var(--days)"></b></div>
    <div class="lbls"><span><b>${fmtD(t.pay)}</b>You pay</span><span><b>${fmtD(t.stmt)}</b>Bill date</span><span><b>${fmtD(t.due)}</b>Pay by${t.guessDue ? ' (est.)' : ''}</span></div></div>`;
}
function renderResult(animate) {
  const r = A.result; if (!r) { $('#result').innerHTML = ''; return; }
  const lens = A.lens;
  const ranked = rank(r.options, lens);
  const p = ranked[0];
  const hd = headline(p, lens, r);
  const app = p.appId ? appOf(p.appId) : p.upiApp && /pop/i.test(p.upiApp) ? appOf('pop') : p.rail !== 'card' ? VD.APPS.find((a) => hasApp(a.id) && a.pkg) : null;
  const link = app && app.pkg ? `intent://#Intent;package=${app.pkg};end` : null;
  const nCards = S.cards.length, nApps = S.apps.length, nCoup = S.coupons.filter((c) => !c.used).length;
  let h = `<div class="reveal">
   <div class="scan" id="scan">Checked ${r.options.length} ways to pay · ${nCards} cards${nApps ? ' · ' + nApps + ' apps' : ''}${nCoup ? ' · ' + nCoup + ' coupons' : ''}</div>
   <div class="save"><span class="slot" id="slot" aria-label="${esc(hd.txt)}">${slotHTML(hd.txt)}</span><span class="lbl">${hd.lbl}</span></div>
   <div class="sm mut">${hd.sub}</div>
   <div class="xs" style="margin-top:6px;color:#cfd3e3">${rangeTxt(r)}</div>
   <div class="lens" role="tablist" aria-label="Optimise for">${[['money', '💰 Value'], ['cash', '💵 Cash'], ['time', '⏳ Time'], ['goal', '🎯 Goal']].map(([k, l]) => `<button role="tab" class="${lens === k ? 'on' : ''}" data-lens="${k}">${l}</button>`).join('')}</div>
   <div class="hero">${p.cardId ? cardArt(p.cardId, p.network) : `<div style="width:112px;display:grid;place-items:center">${app ? logo(app) : logo({ name: 'UPI', mono: 'UPI', bg: '#1d2030', ink: '#7cc8ff' })}</div>`}
     <div class="sp"><div class="xs mut">Use</div><div class="t">${esc(p.label)}</div><div class="how">${esc(howTo(p, r.txn))}</div></div></div>
   <div class="vals">${vals(p)}</div>
   ${otherLenses(r, lens, p)}
   <div class="row" style="margin-top:8px">${confDot(p.confidence)}<span class="sp"></span><button class="xs" style="color:var(--pay);font-weight:600" data-why="0">How we got this ›</button></div>
   ${tlHTML(p.tl)}
   ${p.warnings.map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}
   <div class="row" style="margin-top:12px"><button class="btn sp" id="paid">✓ I paid with this</button>${link ? `<a class="btn ghost" href="${link}" rel="noopener">Open ${esc(app.name)}</a>` : ''}</div>
  </div>`;
  h += nudgesFor(r, p);
  const groups = { best: ranked.slice(0, 6), card: ranked.filter((o) => o.rail === 'card'), upi: ranked.filter((o) => o.rail !== 'card') };
  h += `<div class="seg" role="tablist">${[['best', 'Best'], ['card', 'Direct card'], ['upi', 'UPI']].map(([k, l]) => `<button class="${A.seg === k ? 'on' : ''}" data-seg="${k}">${l} <span class="mut xs">${groups[k].length}</span></button>`).join('')}</div>`;
  h += `<div id="opts">${groups[A.seg].map((o, i) => optRow(o, ranked.indexOf(o), o === p)).join('') || `<div class="hint">${A.seg === 'upi' ? 'No UPI option here. Add a RuPay credit card or a UPI app in Wallet.' : 'None of your cards can pay here.'}</div>`}</div>`;
  h += `<div class="legend"><span class="cf high">Sure: bank's own terms</span><span class="cf medium">Likely: partly confirmed</span><span class="cf low">Check: secondary source</span></div>`;
  h += offersBox(r);
  if (r.txn.notes.length) h += `<div class="mut xs" style="margin-top:10px">${r.txn.notes.map(esc).join('<br>')}</div>`;
  $('#result').innerHTML = h;
  A._ranked = ranked;
  const slot = $('#slot');
  if (animate && !reduced) {
    const names = [...S.cards.map((c) => cardName(c.id)), ...S.apps.map((a) => appOf(a.id)?.name || a.id), 'coupons', 'caps', 'bill dates'];
    const scan = $('#scan'), fin = scan.textContent; let i = 0;
    const iv = setInterval(() => { scan.textContent = 'Checking ' + names[i++ % names.length] + '…'; }, 110);
    setTimeout(() => { clearInterval(iv); scan.textContent = fin; }, 1300);
  }
  spinSlot(slot, animate);
}
function rangeTxt(r) {
  const v = r.options.map((o) => o.netInr); const lo = Math.min(...v), hi = Math.max(...v);
  const top = rank(r.options, 'money')[0]; let pr = '';
  if (top.routes && top.routes.length) { const a = Math.min(...top.routes.map((x) => x.low ?? x.valueInr)), b = Math.max(...top.routes.map((x) => x.high ?? x.valueInr)); if (b > a) pr = ` · ${esc(top.label)} points worth ${inr(a, 0)}–${inr(b, 0)} depending on how you redeem`; }
  return `Your options here range from <b>${inr(lo, 0)}</b> to <b>${inr(hi, 0)}</b>${pr}`;
}
function otherLenses(r, lens, p) {
  const L = { money: '💰 Most value', cash: '💵 Most cash', time: '⏳ Most days', goal: '🎯 Goal' };
  const out = [];
  for (const k of ['money', 'cash', 'time', 'goal']) {
    if (k === lens || (k === 'goal' && !goalCard())) continue;
    const o = rank(r.options, k)[0]; if (!o || o === p || (o.cardId === p.cardId && o.rail === p.rail)) continue;
    const what = k === 'cash' ? `${inr(o.cashNetInr ?? o.cash, 0)} cash` : k === 'time' ? (o.tl.days != null ? `${o.tl.days} days to pay` : '') : k === 'goal' ? (o.pts ? `${num(o.pts.amount)} ${esc(o.pts.currency)}` : '') : `${inr(o.netInr, 0)} back`;
    out.push(`<button class="chip" data-lens="${k}" style="min-height:32px;font-size:12.5px">${L[k]}: ${esc(o.label)}${what ? ' · ' + what : ''}</button>`);
  }
  return out.length ? `<div class="chips" style="margin-top:10px">${out.join('')}</div>` : '';
}
function optRow(o, idx, top) {
  return `<button class="opt ${top ? 'top' : ''}" data-why="${idx}">${optThumb(o)}<div class="sp"><div class="nm">${top ? '★ ' : ''}${esc(o.label)}</div><div class="rs">${esc(o.reason)}</div><div class="vals" style="margin-top:6px">${vals(o, true)}</div><div style="margin-top:6px">${confDot(o.confidence)}</div></div><div class="v ${o.netInr < 0 ? 'neg' : o.netInr > 0 ? 'pos' : ''}">${o.netInr < 0 ? '−' + inr(-o.netInr, 0) : inr(o.netInr, 0)}</div></button>`;
}
$('#result').addEventListener('click', (e) => {
  const l = e.target.closest('[data-lens]'), s = e.target.closest('[data-seg]'), w = e.target.closest('[data-why]');
  if (l) { A.lens = l.dataset.lens; if (A.lens === 'goal' && !goalCard()) { openPrefs(); toast('Set a goal and the card it should build up'); } renderResult(true); return; }
  if (s) { A.seg = s.dataset.seg; renderResult(false); return; }
  if (w) { openWhy(A._ranked[+w.dataset.why]); return; }
  if (e.target.id === 'paid') { paid(A._ranked[0]); return; }
  const cp = e.target.closest('[data-copy]'); if (cp) { copy(cp.dataset.copy); return; }
  const gv = e.target.closest('[data-govault]'); if (gv) { go('vault'); return; }
  const os = e.target.closest('[data-offerdel]'); if (os) { A.offers.splice(+os.dataset.offerdel, 1); rerun(); return; }
  if (e.target.id === 'offadd') { const c = $('#offcard').value, a = +$('#offamt').value; if (!(a > 0)) { toast('Enter the discount the checkout shows'); return; } A.offers.push({ cardId: c, amount: a }); rerun(); return; }
  if (e.target.id === 'emigo') { renderEmi(); return; }
});
$('#result').addEventListener('change', (e) => { if (e.target.closest('#emibox')) renderEmi(); });
function rerun() { const keep = A.seg; const r = ask({ amountInr: +A.amt, date: A.date, ...whereInput() }); A.result = r; A.seg = keep; renderResult(false); const d = $('#offers'); if (d) d.open = true; }
function nudgesFor(r, p) {
  let h = '';
  const m = (r.txn.merchantName || '').toLowerCase();
  const codes = S.coupons.filter((c) => !c.used && c.kind !== 'scratch' && (!c.expires || c.expires >= today()) && c.merchant && m && (m.includes(c.merchant.toLowerCase()) || c.merchant.toLowerCase().includes(m)));
  for (const c of codes) {
    const ok = !c.minInr || +A.amt >= c.minInr;
    h += `<div class="nudge v"><span class="ic">🎟️</span><div class="sp"><b>${esc(c.title || 'Coupon')}</b>${c.app ? ` <span class="mut">via ${esc(appOf(c.app)?.name || c.app)}</span>` : ''}<div class="sm mut">${ok ? 'Use it here' : `Needs ₹${num(c.minInr)}+`}${c.expires ? ` · expires ${fmtD(c.expires)}` : ''}</div>${c.code ? `<button class="code mono" data-copy="${esc(c.code)}" style="margin-top:6px;border:1px dashed var(--vault);border-radius:10px;padding:4px 10px">${esc(c.code)} ⧉</button>` : ''}</div></div>`;
  }
  const scr = S.coupons.filter((c) => c.kind === 'scratch' && c.count > 0 && hasApp(c.app));
  if (scr.length && r.options.some((o) => o.rail !== 'card')) {
    const n = scr.reduce((s, c) => s + c.count, 0);
    h += `<button class="nudge v" data-govault><span class="ic">✨</span><div class="sp"><b>${n} unscratched card${n > 1 ? 's' : ''}</b> in ${scr.map((c) => esc(appOf(c.app)?.name || c.app)).join(', ')}<div class="sm mut">Scratch before you pay. Some carry codes for ${esc(r.txn.merchantName || 'shops like this')}.</div></div></button>`;
  }
  // milestone or perk this payment moves you towards
  if (p.cardId) {
    const ms = p.milestone ? [{ label: p.milestone.label, need: p.milestone.spendInr, have: p.milestone.progressInr, unlock: p.milestone.unlocksText }] : perksFor(p.cardId).map((x) => ({ label: x.label, need: x.need, have: x.have, unlock: x.unlock }));
    const near = ms.filter((x) => x.have < x.need && x.have + +A.amt >= x.need * 0.6).sort((a, b) => a.need - a.have - (b.need - b.have))[0];
    if (near) { const after = near.have + +A.amt; h += `<div class="nudge t"><span class="ic">🏁</span><div class="sp">${after >= near.need ? `<b>This payment unlocks ${esc(near.label)}</b>` : `<b>${inr(near.need - after, 0)} more</b> on ${esc(cardName(p.cardId))} unlocks ${esc(near.label)}`}<div class="sm mut">${esc(near.unlock || '')} Counts what you've logged in Valyou: ${inr(near.have, 0)} so far.</div></div></div>`; }
  }
  // paying a day after the bill date buys a month
  if (p.tl && p.tl.stmt && dayDiff(p.tl.pay, p.tl.stmt) <= 3) {
    const c = mine(p.cardId); const alt = addDays(p.tl.stmt, 1); const t2 = timeline({ ...p, freeDays: undefined }, alt);
    h += `<div class="nudge w"><span class="ic">⏳</span><div class="sp"><b>Can it wait until ${fmtD(alt)}?</b> ${esc(cardName(c.id))}'s bill closes ${fmtD(p.tl.stmt)}. Paying a day later moves it to the next bill: pay by ${fmtD(t2.due)} instead of ${fmtD(p.tl.due)}.</div></div>`;
  }
  return h;
}
function offersBox(r) {
  const amt = +A.amt; if (!(amt >= 3000) || r.txn.channel === 'p2p') return '';
  const best = rank(r.options, 'money')[0];
  return `<details class="panel" id="offers" style="margin-top:14px"><summary>🏷️ Checkout shows bank offers or EMI?</summary>
   <div class="sm mut">Shops list "Save ₹6,300 with Axis" or "No-cost EMI". Add what you see for cards you hold, and Valyou re-ranks with it.</div>
   ${A.offers.length ? `<div class="wrap" style="margin-top:10px">${A.offers.map((o, i) => `<span class="chip on">${esc(cardName(o.cardId))} −${inr(o.amount, 0)} <button data-offerdel="${i}" aria-label="Remove">✕</button></span>`).join('')}</div>` : ''}
   <label class="f">Full-payment discount</label>
   <div class="row"><select id="offcard" style="flex:1.4">${S.cards.map((c) => `<option value="${c.id}">${esc(cardName(c.id))}</option>`).join('')}</select><input id="offamt" type="number" inputmode="numeric" placeholder="₹ off" style="flex:1"><button class="btn sm" id="offadd">Add</button></div>
   <div class="xs mut" style="margin-top:6px">"SBI credit card" offers usually mean every SBI Card credit card, but some are for one card only. Check the offer's terms.</div>
   <div id="emibox"><label class="f">No-cost EMI on</label>
   <div class="grid2"><select id="emicard">${S.cards.filter((c) => card(c.id)?.card_type !== 'debit').map((c) => `<option value="${c.id}">${esc(cardName(c.id))}</option>`).join('')}</select>
    <select id="emin">${[3, 6, 9, 12].map((n) => `<option ${n === 6 ? 'selected' : ''} value="${n}">${n} months</option>`).join('')}</select></div>
   <div class="grid2"><div><label class="f">Bank interest % a year</label><input id="emir" type="number" inputmode="decimal" value="16"></div><div><label class="f">Processing fee ₹</label><input id="emif" type="number" inputmode="numeric" value="199"></div></div>
   <button class="btn ghost full" id="emigo" style="margin-top:10px">Compare EMI with paying in full</button><div id="emiout"></div></div>
   <div class="xs mut" style="margin-top:8px">Best full payment right now: ${esc(best.label)}, ${inr(best.netInr, 0)} back.</div></details>`;
}
function renderEmi() {
  const r = A.result, P = +A.amt, n = +$('#emin').value, rate = +$('#emir').value || 0, fee = +$('#emif').value || 0, cid = $('#emicard').value;
  const i = rate / 1200; const f = i > 0 ? (i * (1 + i) ** n) / ((1 + i) ** n - 1) : 1 / n;
  const L = P / (n * f); // no-cost: shop discounts the interest so your EMIs add up to the price
  const interest = P - L, gst = interest * 0.18, feeT = fee * 1.18, extra = gst + feeT;
  const full = rank(r.options, 'money')[0];
  const emiCardOpt = r.options.find((o) => o.cardId === cid && o.rail === 'card');
  const emiEarn = card(cid)?.exclusions?.some((x) => x.category === 'emi') ? 0 : emiCardOpt ? emiCardOpt.rewardInr : 0;
  const net = extra - emiEarn, diff = net + full.netInr;
  const t = emiCardOpt?.tl;
  $('#emiout').innerHTML = `<div class="panel" style="margin-top:10px;background:var(--bg3)">
   <div class="ln"><span>${n} EMIs of</span><span>${inr(P / n, 0)}</span></div>
   <div class="ln"><span>Interest the shop pays for you</span><span>${inr(interest, 0)}</span></div>
   <div class="ln"><span>GST 18% on that interest (you pay)</span><span>+${inr(gst, 0)}</span></div>
   <div class="ln"><span>Processing fee + GST</span><span>+${inr(feeT, 0)}</span></div>
   <div class="ln"><span>Rewards on the EMI swipe</span><span>${emiEarn ? '−' + inr(emiEarn, 0) : 'usually none'}</span></div>
   <div class="ln tot"><span>EMI costs you</span><span style="color:var(--bad)">${inr(net, 0)}</span></div></div>
   <div class="nudge ${diff > 0 ? 'w' : 't'}"><span class="ic">${diff > 0 ? '⚖️' : '✅'}</span><div><b>${diff > 0 ? `Paying in full is ${inr(diff, 0)} better` : 'EMI works out about the same'}</b><div class="sm mut">Full payment with ${esc(full.label)} gets ${inr(full.netInr, 0)} back. The EMI spreads ${inr(P, 0)} over ${n} months${t && t.due ? `, first EMI on the ${fmtD(t.due)} bill` : ''}. Take it only if keeping the cash matters more than ${inr(diff, 0)}. Don't close it early: banks cancel the discount.</div></div></div>`;
}
function paid(o) {
  S.usage = VE.recordPayment(S.usage, o);
  S.recent = [{ at: Date.now(), amt: A.result.txn.amountInr, where: A.result.txn.merchantName || A.where?.name || 'Payment', label: o.label, net: o.netInr, cardId: o.cardId }, ...(S.recent || [])].slice(0, 50);
  save();
  let msg = 'Logged on ' + o.label + '.';
  if (o.capLeft) msg += ` ${inr(o.capLeft.inr, 0)} of cap left.`;
  if (o.appId && S.apps.find((a) => a.id === o.appId)?.why?.includes('scratch')) msg += ' Got a scratch card? Add it in Vault.';
  A.amt = ''; A.where = null; A.result = null; A.offers = []; A.src = null; $('#result').innerHTML = ''; renderPay(); renderTabs(); toast(msg);
}
function openWhy(o) {
  const k = card(o.cardId), c = mine(o.cardId);
  const rules = k ? o.ruleIds.map((id) => k.rules.find((r) => r.rule_id === id)).filter(Boolean) : [];
  let h = `<div class="row">${optThumb(o)}<div class="sp"><h3>${esc(o.label)}</h3><div class="sm mut">${esc(o.reason)}</div></div></div><div class="vals">${vals(o)}</div>`;
  h += `<h2>The maths</h2><div class="panel">`;
  if (o.pts) h += `<div class="ln"><span>${esc(o.pts.currency)} earned</span><span>${num(o.pts.amount)}</span></div><div class="ln"><span>Value per point</span><span>${inr(o.pts.valueInr / Math.max(1, o.pts.amount), 2)}</span></div>`;
  if (o.cash > 0) h += `<div class="ln"><span>Cash back</span><span>${inr(o.cash)}</span></div>`;
  if (o.costInr > 0) h += `<div class="ln"><span>Fees (forex, DCC, surcharge)</span><span>−${inr(o.costInr)}</span></div>`;
  h += `<div class="ln tot"><span>Net value</span><span>${inr(o.netInr)}</span></div></div>`;
  if (o.pts) h += `<div class="xs mut" style="margin-top:6px">Points shown at their cash value. ${o.pts.cashValueInr == null ? 'These can\'t be taken as cash, so the ₹ value holds only if you use them where they\'re meant to go.' : 'Bank portals, vouchers or airline transfers can be worth more.'} ${esc(o.pts.note || '')}</div>`;
  h += `<h2>What Valyou assumed</h2><div class="xs mut" style="margin-bottom:6px">Wrong? Fix it here. It updates every pick.</div><div class="panel">`;
  for (const r of rules) {
    h += `<div class="ln"><span>${esc(r.label || r.rule_id)}</span><span>${r.rate.kind === 'points' ? `${r.rate.value} pts / ₹${r.rate.per_inr} (${r.rate.effective_pct}%)` : r.rate.effective_pct + '%'}</span></div>`;
    if (r.cap && typeof r.cap.amount === 'number') {
      const used = capUsed(r);
      h += `<div style="padding:8px 0;border-bottom:1px solid var(--ln)"><div class="sm">Cap: ${capTxt(r.cap)} ${r.cap.shared_with ? `<span class="mut">(${esc(r.cap.shared_with)})</span>` : ''}</div>
       <div class="grid2"><div><label class="f">Cap amount</label><input type="number" inputmode="numeric" data-capamt="${esc(r.rule_id)}" value="${r.cap.amount}"></div><div><label class="f">Used this ${periodWord(r.cap.period)}</label><input type="number" inputmode="numeric" data-capused="${esc(r.rule_id)}" value="${used ?? ''}" placeholder="0"></div></div></div>`;
    }
    if (r.flag) h += `<div class="xs mut" style="padding:4px 0">${esc(r.flag)}</div>`;
  }
  if (k && o.pts) h += `<label class="f">Value of one ${esc(o.pts.currency)} to you (₹)</label><input type="number" inputmode="decimal" step="0.01" data-ptval="${esc(k.id)}" value="${c?.pointValueInr || k.reward_currency.value_inr || ''}">`;
  if (c && c.id) h += `<div class="grid2"><div><label class="f">Bill (statement) date</label>${daySel('wsd', c.statementDay)}</div><div><label class="f">Payment due date</label>${daySel('wdd', c.dueDay)}</div></div>`;
  for (const a of o.assumptions || []) h += `<div class="ln"><span>${esc(a.label)}${a.source ? `<div class="xs mut">${esc(a.source)}</div>` : ''}</span><span>${esc(a.value)}${a.unit && !/₹/.test(String(a.value)) ? ' ' + esc(a.unit) : ''} ${a.confidence ? confDot(a.confidence) : ''}</span></div>`;
  if (o.routes && o.routes.length > 1) h += `<h2>Ways to use the points</h2><div class="panel">${o.routes.map((rt) => `<div class="ln"><span>${esc(rt.label)}${rt.used ? ' <span class="xs" style="color:var(--pay)">used here</span>' : ''}${rt.note ? `<div class="xs mut">${esc(rt.note)}</div>` : ''}</span><span>${inr(rt.valueInr.low, 0)}${rt.valueInr.high > rt.valueInr.low + 0.5 ? '–' + inr(rt.valueInr.high, 0) : ''}</span></div>`).join('')}</div>`;
  h += `</div>`;
  if (o.warnings.length) h += `<h2>Watch out</h2>${o.warnings.map((w) => `<div class="warn">⚠ ${esc(w)}</div>`).join('')}`;
  h += `<div class="row" style="margin-top:16px"><button class="btn ghost" data-close>Close</button><button class="btn sp" id="whysave">Save and re-check</button></div>`;
  openSheet(h);
  $('#whysave').onclick = () => {
    $$('[data-capamt]').forEach((i) => { const v = i.value === '' ? null : +i.value; const rid = i.dataset.capamt; const orig = CAT.cards.find((x) => x.id === rid.split('#')[0]).rules.find((x) => x.rule_id === rid).cap.amount; if (v == null || v === orig) delete S.over.caps[rid]; else S.over.caps[rid] = v; });
    rebuildCat();
    $$('[data-capused]').forEach((i) => { if (i.value !== '') try { S.usage = VE.setCapUsed(S.usage, CATX, wallet(), i.dataset.capused, +i.value); } catch (e) {} });
    const pv = $('[data-ptval]'); if (pv && c) c.pointValueInr = +pv.value || undefined;
    if (c) { c.statementDay = +$('#wsd').value || null; c.dueDay = +$('#wdd').value || null; }
    save(); closeSheet(); if (A.result) rerun(); toast('Saved. Picks now use your numbers.');
  };
}
const periodWord = (p) => ({ statement_cycle: 'bill cycle', calendar_month: 'month', statement_quarter: 'quarter', calendar_quarter: 'quarter', card_year: 'card year' }[p] || p);
const capTxt = (cap) => (cap.unit === 'inr' ? `${inr(cap.amount, 0)} cashback` : cap.unit === 'points' ? `${num(cap.amount)} points` : `${inr(cap.amount, 0)} of spend`) + ' per ' + periodWord(cap.period);
function capUsed(r) { try { const pr = VE.setCapUsed(VE.emptyUsage(), CATX, wallet(), r.rule_id, 0); const key = Object.keys(pr.caps)[0]; return S.usage.caps[key] || 0; } catch (e) { return null; } }
function spendIn(cardId, period) { try { const pr = VE.setSpend(VE.emptyUsage(), wallet(), cardId, period, 0); const key = Object.keys(pr.spend)[0]; return S.usage.spend[key] || 0; } catch (e) { return 0; } }
const daySel = (id, v) => `<select id="${id}"><option value="">Not set</option>${Array.from({ length: 31 }, (_, d) => `<option value="${d + 1}" ${v === d + 1 ? 'selected' : ''}>${ord(d + 1)}</option>`).join('')}</select>`;
async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Copied ' + t); } catch (e) { toast(t); } }

// merchants search
function openMerchants() {
  const list = [...VD.PLACES.map((p) => ({ ...p, t: 'place' })), ...VE.MERCHANTS.filter((m) => !VD.PLACES.some((p) => p.inp.merchant === m.name)).map((m) => ({ id: m.id, name: m.name, domain: m.domains[0], cats: m.categories, t: 'm' }))].sort((a, b) => a.name.localeCompare(b.name));
  openSheet(`<h2 style="margin-top:0">Where are you paying?</h2><input type="search" id="mq" placeholder="Search shops, apps, bills" aria-label="Search places"><div class="list" id="ml" style="margin-top:6px"></div>`);
  const draw = () => { const q = $('#mq').value.trim().toLowerCase(); $('#ml').innerHTML = list.filter((m) => !q || m.name.toLowerCase().includes(q)).map((m) => `<button class="it" data-m="${esc(m.id)}">${logo(m, 's')}<span class="sp">${esc(m.name)}</span><span class="xs mut">${esc((m.cats || []).slice(0, 2).join(', '))}</span></button>`).join('') + (q ? `<button class="it" data-custom>${logo({ name: q, mono: '+', bg: '#1d2030', ink: '#c8f560' }, 's')}<span class="sp">Use "${esc(q)}" as an online shop</span></button>` : ''); };
  draw(); $('#mq').oninput = draw;
  $('#ml').onclick = (e) => {
    const b = e.target.closest('[data-m]'); const cu = e.target.closest('[data-custom]');
    if (b) { const m = list.find((x) => x.id === b.dataset.m); A.where = m.t === 'place' ? { type: 'place', ...m } : { type: 'merchant', id: m.id, name: m.name, domain: m.domain, inp: { merchant: m.name } }; }
    else if (cu) { const q = $('#mq').value.trim(); A.where = { type: 'merchant', id: 'x', name: q, guess: true, inp: { merchant: q, channel: 'online' } }; }
    else return;
    closeSheet(); renderWhere(); markStale();
  };
}
// links
function shopFromLink(u) {
  let host = ''; try { host = new URL(u).hostname.replace(/^www\.|^m\./, ''); } catch (e) { return null; }
  const s = VD.SHORT[host]; if (s) { const m = VE.findMerchant(s); if (m) return { ...m, domain: m.domains[0] }; }
  const m = VE.merchantFromLink(u) || VE.MERCHANTS.find((x) => x.domains.some((d) => host === d || host.endsWith('.' + d)));
  if (m) return { ...m, domain: m.domains[0] || host };
  return { name: host.split('.').slice(-2, -1)[0]?.replace(/^./, (c) => c.toUpperCase()) || host, domain: host, guess: true };
}
function useLink(v) {
  if (!/^https?:/i.test(v)) v = 'https://' + v;
  const m = shopFromLink(v); if (!m) { toast("That doesn't look like a link"); return; }
  A.where = { type: 'link', id: m.id || 'link', name: m.name, domain: m.domain, link: m.guess ? undefined : v, guess: m.guess, inp: m.guess ? { channel: 'online', merchant: m.name } : {} };
  renderWhere(); markStale(); toast(m.guess ? `${m.name}: not in our list yet, so treated as an online shop` : `Shop: ${m.name}. Now type the price.`);
  if (!A.amt) setTimeout(() => amtEl.focus(), 50);
}
$('#b-link').onclick = () => {
  openSheet(`<h2 style="margin-top:0">Paste a product or checkout link</h2><div class="sm mut" style="margin-bottom:8px">From Amazon, Flipkart, Myntra and others. Short links like amzn.in work too.</div><input type="url" id="lk" placeholder="https://www.amazon.in/…" aria-label="Link"><button class="btn full" id="lkgo" style="margin-top:10px">Use this link</button>`);
  setTimeout(() => $('#lk').focus(), 50);
  $('#lkgo').onclick = () => { const v = $('#lk').value.trim(); if (!v) return; const u = (v.match(/https?:\/\/\S+/) || [v])[0]; closeSheet(); useLink(u); };
};
// screenshots: read on the phone with tesseract.js
$('#shot').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) readImage(f); });
let tessP = null;
function loadTess() { return tessP || (tessP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; s.onload = () => ok(window.Tesseract); s.onerror = no; document.head.appendChild(s); })); }
function parseCheckout(text) {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const amtRe = /(?:₹|rs\.?|inr|z|%)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
  let best = null, score = -1;
  lines.forEach((l, i) => { const low = l.toLowerCase(); let m; amtRe.lastIndex = 0;
    while ((m = amtRe.exec(l))) { const v = parseFloat(m[1].replace(/,/g, '')); if (!(v > 0) || v > 5e6) continue;
      let sc = 1; if (/order total|grand total|total amount|amount payable|to pay|you pay|pay now|net payable|payable|total/.test(low)) sc += 5;
      if (/save|saving|discount|off|mrp|cashback|delivery|fee|emi/.test(low)) sc -= 3;
      if (/total|payable|pay/.test((lines[i - 1] || '').toLowerCase())) sc += 3;
      if (sc > score || (sc === score && v > best)) { score = sc; best = v; } } });
  const low = text.toLowerCase();
  const m = VE.MERCHANTS.find((x) => x.aliases.some((a) => a.length > 3 && low.includes(a)) || x.domains.some((d) => low.includes(d)));
  return { amount: best, merchant: m || null, upi_only: /scan.*qr|upi id|@ok|@ybl|@paytm|@upi|bhim/.test(low) && !/card/.test(low), international: /\$\s?\d|usd|eur|€|£/.test(low) };
}
async function readImage(f) {
  if (cur !== 'pay') go('pay');
  $('#amtsrc').innerHTML = '<span class="spin"></span> Reading your screenshot on this phone…';
  let out;
  try { const T = await loadTess(); const r = await T.recognize(f, 'eng'); out = parseCheckout(r.data.text || ''); }
  catch (e) { $('#amtsrc').textContent = ''; toast("Couldn't read that screenshot. Type the amount."); return; }
  if (out.amount > 0) { A.amt = String(Math.round(out.amount)); amtEl.value = (+A.amt).toLocaleString('en-IN'); }
  if (out.merchant) A.where = { type: 'shot', id: out.merchant.id, name: out.merchant.name, domain: out.merchant.domains[0], inp: { merchant: out.merchant.name, ...(out.international ? { international: true } : {}) } };
  if (out.upi_only) A.qrOnly = true;
  $('#amtsrc').textContent = out.amount ? 'Read from your screenshot. Check it.' : "Couldn't find the amount. Type it.";
  renderWhere(); markStale();
}

// ================================================================ TREASURES
function perksFor(cardId) {
  const k = card(cardId); if (!k) return [];
  const out = [];
  for (const n of k.notes || []) {
    const m = n.match(/^(.*?)(?::|\s+needs?\b|\s+unlocked\b|\s+requires?\b|\s+per\b).*?₹([\d,]+)\s*(?:retail\s+)?spend in (?:a |the )?(previous |calendar )?(quarter|cycle|month|year)/i);
    if (!m) continue;
    const period = { quarter: 'calendar_quarter', cycle: 'statement_cycle', month: 'calendar_month', year: 'card_year' }[m[4].toLowerCase()];
    const label = m[1].replace(/\s*\d+ round$/, '').trim();
    out.push({ kind: 'perk', label, need: +m[2].replace(/,/g, ''), period, have: spendIn(cardId, period), unlock: /previous|next/i.test(n) ? `Spend in this ${periodWord(period)} unlocks it for the next one.` : '', src: n });
  }
  for (const ms of k.milestones || []) out.push({ kind: 'milestone', label: ms.benefit, need: ms.spend_inr, period: ms.period, have: spendIn(cardId, ms.period), unlock: `Milestone for each ${periodWord(ms.period)}.` });
  return out;
}
function cardTreasures(c) {
  const k = card(c.id); if (!k) return [];
  const items = [];
  // caps
  const seen = new Set();
  for (const r of k.rules) {
    if (!r.cap || typeof r.cap.amount !== 'number' || r.cap.unit === 'spend_inr' && r.rate.effective_pct === 0) continue;
    const g = r.cap.group || r.cap.shared_with || [r.cap.amount, r.cap.unit, r.cap.period].join('|'); if (seen.has(g)) continue; seen.add(g);
    const used = capUsed(r) || 0, pct = Math.min(100, (used / r.cap.amount) * 100);
    items.push({ pri: pct >= 80 ? 3 : 1, html: `<div class="tr"><div class="t"><span class="ic">🧢</span><span class="sp">${esc(r.label || 'Cap')}: ${pct >= 100 ? 'cap used up' : `${r.cap.unit === 'spend_inr' ? inr(r.cap.amount - used, 0) + ' of spend' : r.cap.unit === 'inr' ? inr(r.cap.amount - used, 0) : num(r.cap.amount - used) + ' pts'} left`}</span></div>
      <div class="prog cap"><i style="width:${pct}%"></i></div><div class="b">${capTxt(r.cap)}${r.cap.shared_with ? ` · ${esc(r.cap.shared_with)}` : ''}. ${pct >= 100 ? 'Valyou now picks your next best card here.' : ''} <button style="color:var(--tre)" data-fixcap="${esc(r.rule_id)}">Change</button></div></div>` });
  }
  // perks and milestones
  for (const p of perksFor(c.id)) {
    const pct = Math.min(100, (p.have / p.need) * 100);
    items.push({ pri: pct >= 50 ? 2 : 1, html: `<div class="tr"><div class="t"><span class="ic">${p.kind === 'perk' ? (/lounge/i.test(p.label) ? '🛋️' : /bookmyshow|movie/i.test(p.label) ? '🎬' : /golf/i.test(p.label) ? '⛳' : '🎁') : '🏁'}</span><span class="sp">${esc(p.label)}</span></div>
      <div class="prog"><i style="width:${pct}%"></i></div><div class="b">${pct >= 100 ? '<b>Unlocked</b>' : `<b>${inr(p.need - p.have, 0)} more</b> this ${periodWord(p.period)}`} · ${inr(p.have, 0)} of ${inr(p.need, 0)}. ${esc(p.unlock)} <button style="color:var(--tre)" data-setspend="${esc(c.id)}|${p.period}">Update spend</button></div></div>` });
  }
  // statement closing soon: the time trick
  if (c.statementDay) {
    const st = nextStatement(today(), c.statementDay), dl = dayDiff(today(), st);
    if (dl <= 4) { const due1 = dueAfter(st, c.dueDay || 18), due2 = dueAfter(nextStatement(addDays(st, 1), c.statementDay), c.dueDay || 18);
      items.push({ pri: 2, html: `<div class="tr"><div class="t"><span class="ic">⏳</span><span class="sp">Bill closes ${dl === 0 ? 'today' : `in ${dl} day${dl > 1 ? 's' : ''}`} (${fmtD(st)})</span></div><div class="b">Big purchase coming? After ${fmtD(st)} you pay by <b>${fmtD(due2)}</b> instead of ${fmtD(due1)}.</div></div>` }); }
  } else items.push({ pri: 0, html: `<div class="tr"><div class="t"><span class="ic">📅</span><span class="sp">Add the bill date and due date</span></div><div class="b">Then Valyou can tell you how many interest-free days each payment gets. <button style="color:var(--tre)" data-opencard="${esc(c.id)}">Add dates</button></div></div>` });
  // points balance
  const cur = k.reward_currency || {};
  if (k.card_type !== 'cashback' && k.card_type !== 'debit') {
    const g = S.prefs.goal && S.prefs.goal.cardId === c.id ? S.prefs.goal : null;
    if (c.points == null) items.push({ pri: 1, html: `<div class="tr"><div class="t"><span class="ic">🪙</span><span class="sp">How many ${esc(cur.name || 'points')} do you have?</span></div><div class="b">They're not on your statement. Add the balance from the app once and Valyou keeps count from your payments. <button style="color:var(--tre)" data-opencard="${esc(c.id)}">Add balance</button></div></div>` });
    else items.push({ pri: g ? 2 : 0, html: `<div class="tr"><div class="t"><span class="ic">🪙</span><span class="sp">${num(c.points)} ${esc(cur.name || 'points')} ≈ ${inr(c.points * (c.pointValueInr || cur.value_inr || 1), 0)}</span></div>${g && g.target ? `<div class="prog"><i style="width:${Math.min(100, (c.points / g.target) * 100)}%"></i></div><div class="b">Goal: ${esc(g.text)} · ${num(c.points)} of ${num(g.target)}</div>` : `<div class="b">${esc(cur.value_note || '')}</div>`}</div>` });
  }
  return items.sort((a, b) => b.pri - a.pri);
}
function treasureCount() {
  if (!CATX) return 0;
  let n = 0; for (const c of S.cards) n += cardTreasures(c).filter((x) => x.pri >= 2).length;
  n += S.coupons.filter((c) => c.kind === 'scratch' && c.count > 0).length;
  return n;
}
function renderTr() {
  const scr = S.coupons.filter((c) => c.kind === 'scratch' && c.count > 0);
  const soon = S.coupons.filter((c) => !c.used && c.kind !== 'scratch' && c.expires && dayDiff(today(), c.expires) <= 7 && dayDiff(today(), c.expires) >= 0);
  const per = S.cards.map((c) => ({ c, items: cardTreasures(c) }));
  const near = per.reduce((s, x) => s + x.items.filter((i) => i.pri >= 2).length, 0);
  let h = `<div class="summary"><div><b>${scr.reduce((s, c) => s + c.count, 0)}</b><span>unscratched cards</span></div><div><b>${near}</b><span>caps & perks to act on</span></div><div><b>${soon.length}</b><span>codes expiring this week</span></div></div>`;
  const g = S.prefs.goal;
  if (g && g.text) h += `<div class="nudge w"><span class="ic">🎯</span><div class="sp"><b>${esc(g.text)}</b>${g.cardId ? ` · building ${esc(cardName(g.cardId))}` : ''}<div class="sm mut">In 🎯 Goal mode, Valyou puts that card first whenever it earns, so small cashback doesn't scatter your points.</div></div></div>`;
  if (scr.length || soon.length) {
    h += `<h2>In your apps</h2><div class="tcard">`;
    for (const c of scr) { const a = appOf(c.app) || { name: c.app }; h += `<div class="tr"><div class="t">${logo(a, 'xs')}<span class="sp">${c.count} unscratched in ${esc(a.name)}</span></div><div class="b">${esc(c.note || 'Scratch them: some are cashback, some are codes that expire.')} <button style="color:var(--vault)" data-govault>Open Vault</button></div></div>`; }
    for (const c of soon) h += `<div class="tr"><div class="t"><span class="ic">🎟️</span><span class="sp">${esc(c.merchant || '')} ${esc(c.title || 'code')}</span></div><div class="b">Expires ${fmtD(c.expires)}${c.code ? ` · <span class="mono">${esc(c.code)}</span>` : ''}</div></div>`;
    h += `</div>`;
  }
  if (!S.cards.length) h += `<div class="hint">Add your cards in Wallet to see what each one is hiding.</div>`;
  for (const { c, items } of per) {
    if (!items.length) continue;
    h += `<div class="tcard"><div class="hd">${cardArt(c.id, null, 'mini')}<div class="sp"><h3>${esc(cardName(c.id))}</h3><div class="xs mut">${esc(card(c.id)?.bank || '')}</div></div></div>${items.map((i) => i.html).join('')}</div>`;
  }
  $('#tr').innerHTML = h;
}
$('#tr').addEventListener('click', (e) => {
  const fc = e.target.closest('[data-fixcap]'), ss = e.target.closest('[data-setspend]'), oc = e.target.closest('[data-opencard]');
  if (e.target.closest('[data-govault]')) go('vault');
  if (oc) openCard(oc.dataset.opencard);
  if (fc) { const rid = fc.dataset.fixcap; const k = card(rid.split('#')[0]); const r = k.rules.find((x) => x.rule_id === rid);
    openSheet(`<h2 style="margin-top:0">${esc(cardName(k.id))}: ${esc(r.label)}</h2><div class="sm mut">Banks change caps and tell you by email. Put the current numbers here.</div>
     <div class="grid2"><div><label class="f">Cap (${r.cap.unit === 'inr' ? '₹ cashback' : r.cap.unit === 'points' ? 'points' : '₹ spend'})</label><input id="fca" type="number" value="${r.cap.amount}"></div><div><label class="f">Used this ${periodWord(r.cap.period)}</label><input id="fcu" type="number" value="${capUsed(r) || ''}" placeholder="0"></div></div>
     <button class="btn full" id="fcs" style="margin-top:14px">Save</button>`);
    $('#fcs').onclick = () => { const a = +$('#fca').value; const orig = CAT.cards.find((x) => x.id === k.id).rules.find((x) => x.rule_id === rid).cap.amount; if (a && a !== orig) S.over.caps[rid] = a; else delete S.over.caps[rid]; rebuildCat(); if ($('#fcu').value !== '') try { S.usage = VE.setCapUsed(S.usage, CATX, wallet(), rid, +$('#fcu').value); } catch (err) {} save(); closeSheet(); renderTr(); toast('Updated'); }; }
  if (ss) { const [cid, period] = ss.dataset.setspend.split('|');
    openSheet(`<h2 style="margin-top:0">Spent on ${esc(cardName(cid))} this ${periodWord(period)}</h2><div class="sm mut">From your card app or statement. Valyou adds what you log after this.</div><label class="f">₹ spent so far</label><input id="sps" type="number" inputmode="numeric" value="${spendIn(cid, period) || ''}"><button class="btn full" id="spsv" style="margin-top:14px">Save</button>`);
    $('#spsv').onclick = () => { S.usage = VE.setSpend(S.usage, wallet(), cid, period, +$('#sps').value || 0); save(); closeSheet(); renderTr(); renderTabs(); }; }
});

// ================================================================ VAULT
function parseCoupon(text) {
  let eng = null; if (VE.parseSharedCoupon) try { eng = VE.parseSharedCoupon(text); } catch (e) {}
  const t = text.replace(/\s+/g, ' ');
  const code = (t.match(/(?:code|coupon|promo|voucher)\s*(?:code)?\s*[:\-–]?\s*([A-Z0-9][A-Z0-9\-]{3,24})/i) || t.match(/\b([A-Z]{2,}[0-9][A-Z0-9]{2,}|[A-Z0-9]{6,16})\b/) || [])[1];
  const val = (t.match(/(?:₹|rs\.?|inr)\s?([0-9,]+)\s*(?:off|cashback|discount)?/i) || [])[1];
  const pct = (t.match(/([0-9]{1,2})\s?%\s*(?:off|cashback)/i) || [])[1];
  const min = (t.match(/(?:min(?:imum)?(?: order| purchase| transaction)?(?: of| value)?|above|on orders? (?:of|above)|over)\s*(?:₹|rs\.?)\s?([0-9,]+)/i) || [])[1];
  let exp = null; const em = t.match(/(?:valid|expires?|expiry|till|until|use by|ends?)\s*(?:on|till|by|:)?\s*(\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9},?\s*\d{0,4}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|[A-Za-z]{3,9}\s+\d{1,2},?\s*\d{0,4})/i);
  if (em) { let s = em[1].replace(/(st|nd|rd|th)\b/, ''); if (/^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/.test(s)) { const [d, m, y] = s.split(/[\/\-.]/); s = `${y.length === 2 ? '20' + y : y}-${pad2(m)}-${pad2(d)}`; } else if (!/\d{4}/.test(s)) s += ' ' + new Date().getFullYear(); const d = new Date(s); if (!isNaN(d)) { exp = iso(d); if (exp < today()) { d.setFullYear(d.getFullYear() + 1); exp = iso(d); } } }
  const low = t.toLowerCase(); const m = VE.MERCHANTS.find((x) => x.aliases.some((a) => a.length > 3 && low.includes(a)));
  const app = /google pay|gpay/i.test(t) ? 'gpay' : /phonepe/i.test(t) ? 'phonepe' : /paytm/i.test(t) ? 'paytm' : /cred/i.test(t) ? 'cred' : /\bpop\b/i.test(t) ? 'pop' : '';
  const mine0 = { code: code || '', value: val ? +val.replace(/,/g, '') : null, title: val ? `₹${val} off` : pct ? `${pct}% off` : '', minInr: min ? +min.replace(/,/g, '') : null, expires: exp, merchant: m ? m.name : '', app, terms: t.length > 60 ? t.slice(0, 400) : '' };
  if (eng) { const e = eng; return { ...mine0, code: e.code || mine0.code, value: e.valueInr ?? e.value ?? mine0.value, minInr: e.minOrderInr ?? e.minInr ?? mine0.minInr, expires: e.expiresOn || e.expiry || e.expires || mine0.expires, merchant: e.merchant || mine0.merchant, terms: e.terms || mine0.terms }; }
  return mine0;
}
function renderVault() {
  const scr = S.coupons.filter((c) => c.kind === 'scratch');
  const codes = S.coupons.filter((c) => c.kind !== 'scratch').sort((a, b) => (a.used - b.used) || (a.expires || '9').localeCompare(b.expires || '9'));
  let h = `<div class="row" style="margin-top:14px"><button class="btn sp" id="addcode">+ Add a code or voucher</button><button class="btn ghost" id="pastecode" title="Paste the text an app shared">📋 Paste</button></div>`;
  const won = (S.wins || []).filter((w) => w.at >= today().slice(0, 8) + '01');
  if (won.length) h += `<div class="nudge v" style="margin-top:12px"><span class="ic">🏆</span><div><b>${inr(won.reduce((s, w) => s + (w.inr || 0), 0), 0)} won from ${won.length} scratch card${won.length > 1 ? 's' : ''} this month</b><div class="sm mut">${won.filter((w) => w.code).length} gave codes, ${won.filter((w) => !w.inr && !w.code).length} were "better luck next time".</div></div></div>`;
  h += `<h2>Scratch cards waiting <span class="n">${scr.reduce((s, c) => s + c.count, 0)}</span></h2>`;
  const apps = S.apps.length ? S.apps.map((a) => a.id) : ['gpay', 'phonepe', 'pop'];
  h += apps.map((id) => { const a = appOf(id); if (!a) return ''; const c = scr.find((x) => x.app === id) || { count: 0 };
    return `<div class="scratch">${logo(a)}<div class="sp"><b>${esc(a.name)}</b><div class="xs mut">${esc(c.note || 'Unscratched cards in the app')}</div></div><div class="stepper"><button data-sc="${id}|-1" aria-label="One less">−</button><span class="cnt">${c.count}</span><button data-sc="${id}|1" aria-label="One more">+</button></div></div>${c.count ? `<button class="btn sm full" data-scratch="${id}" style="margin:-4px 0 12px;background:linear-gradient(90deg,#d9d9de,#f6f6f8,#bfc0c6);color:#222">✨ Scratched one in ${esc(a.name)}? Log what you won</button>` : ''}`; }).join('');
  h += `<div class="xs mut">Valyou reminds you about these at the payment screen, when a UPI app is in the running.</div>`;
  h += `<h2>Codes & vouchers <span class="n">${codes.filter((c) => !c.used).length}</span></h2>`;
  h += codes.map((c) => { const dl = c.expires ? dayDiff(today(), c.expires) : null; const a = c.app ? appOf(c.app) : null;
    return `<div class="coupon ${c.used ? 'used' : ''}"><div class="l">${c.value ? '₹' + num(c.value) : c.title && /%/.test(c.title) ? esc(c.title.split(' ')[0]) : '🎟️'}<small>${esc(c.merchant || (a ? a.name : 'Any'))}</small></div><div class="r">
      <div class="row"><b class="sp">${esc(c.title || 'Coupon')}${c.merchant ? ' · ' + esc(c.merchant) : ''}</b>${a ? logo(a, 'xs') : ''}</div>
      <div class="xs mut">${c.minInr ? `On ₹${num(c.minInr)}+ · ` : ''}${dl == null ? 'No expiry noted' : dl < 0 ? '<span class="exp soon">Expired</span>' : `<span class="exp ${dl <= 3 ? 'soon' : 'ok'}">${dl === 0 ? 'Expires today' : `Expires ${fmtD(c.expires)} (${dl}d)`}</span>`}</div>
      ${c.code ? `<button class="code" data-copy="${esc(c.code)}">${esc(c.code)} <span>⧉</span></button>` : ''}
      ${c.terms ? `<details><summary class="xs mut" style="min-height:30px">Terms</summary><div class="xs mut">${esc(c.terms)}</div></details>` : ''}
      <div class="row" style="margin-top:6px;gap:14px"><button class="xs" style="color:var(--vault);font-weight:600" data-used="${c.id}">${c.used ? 'Mark unused' : 'Mark used'}</button><button class="xs mut" data-del="${c.id}">Delete</button></div></div></div>`; }).join('') || `<div class="hint">No codes yet. When an app shows a coupon, tap Share and pick Valyou, or paste its text here.</div>`;
  h += `<div class="panel sm" style="margin-top:14px"><b>Coming next:</b> <span class="mut">Valyou in your share sheet for every coupon (Android works now, iPhone needs the app-store version), and reading "cashback credited" notifications automatically.</span></div>`;
  $('#vault').innerHTML = h;
}
function openScratch(app) {
  const a = appOf(app) || { name: app };
  openSheet(`<h2 style="margin-top:0">${esc(a.name)} scratch card</h2><div class="sm mut">Scratch it in ${esc(a.name)} first, then scratch here and log it, so Valyou keeps the score and the code.</div>
   <div style="position:relative;margin:14px auto;max-width:300px;aspect-ratio:1;border-radius:24px;overflow:hidden;background:radial-gradient(circle at 30% 20%,#ffe3d1,#ff8a5c 60%,#c2410c);display:grid;place-items:center;text-align:center;color:#2b0d00">
    <div><div style="font:800 40px var(--disp)">🎁</div><div style="font:800 22px var(--disp)">What did you win?</div><div class="sm">Pick below</div></div>
    <canvas id="foil" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab"></canvas></div>
   <div id="won" style="opacity:.35;pointer-events:none;transition:opacity .4s">
    <div class="wrap"><button class="chip" data-w="cash">💸 Cashback</button><button class="chip" data-w="code">🎟️ A coupon code</button><button class="chip" data-w="none">🙃 Better luck next time</button></div>
    <div id="wcash" hidden><label class="f">Cashback won (₹)</label><div class="row"><input type="number" id="wamt" inputmode="numeric"><button class="btn" id="wsave">Save</button></div></div></div>`);
  const cv = $('#foil'), r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr;
  const x = cv.getContext('2d'); x.scale(dpr, dpr);
  const g = x.createLinearGradient(0, 0, r.width, r.height); g.addColorStop(0, '#bfc0c6'); g.addColorStop(.5, '#f4f4f6'); g.addColorStop(1, '#9fa1a8');
  x.fillStyle = g; x.fillRect(0, 0, r.width, r.height);
  x.fillStyle = 'rgba(0,0,0,.08)'; for (let i = 0; i < 260; i++) x.fillRect(Math.random() * r.width, Math.random() * r.height, 2, 2);
  x.fillStyle = '#55575e'; x.font = '700 18px Inter'; x.textAlign = 'center'; x.fillText('Scratch here ✨', r.width / 2, r.height / 2);
  x.globalCompositeOperation = 'destination-out'; x.lineCap = 'round'; x.lineWidth = 42;
  let down = false, last = null, n = 0, done = false;
  const reveal = () => { if (done) return; done = true; cv.style.transition = 'opacity .5s'; cv.style.opacity = '0'; const w = $('#won'); w.style.opacity = 1; w.style.pointerEvents = 'auto'; if (navigator.vibrate) navigator.vibrate(30); };
  const pt = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  cv.onpointerdown = (e) => { down = true; last = pt(e); cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => { if (!down) return; const p = pt(e); x.beginPath(); x.moveTo(...last); x.lineTo(...p); x.stroke(); last = p; if (++n > 40) reveal(); };
  cv.onpointerup = () => { down = false; };
  cv.onclick = () => { if (reduced) reveal(); };
  const done1 = (w) => { S.wins = [...(S.wins || []), { at: today(), app, ...w }]; const c = S.coupons.find((y) => y.kind === 'scratch' && y.app === app); if (c && c.count > 0) c.count--; save(); renderTabs(); };
  $('#won').onclick = (e) => {
    const b = e.target.closest('[data-w]');
    if (b && b.dataset.w === 'cash') { $('#wcash').hidden = false; $('#wamt').focus(); }
    if (b && b.dataset.w === 'none') { done1({ inr: 0 }); closeSheet(); renderVault(); toast('Logged. On to the next one.'); }
    if (b && b.dataset.w === 'code') { done1({ code: true }); closeSheet(); renderVault(); couponForm({ app }); }
    if (e.target.id === 'wsave') { const v = +$('#wamt').value || 0; done1({ inr: v }); closeSheet(); renderVault(); toast(v ? `🎉 ${inr(v, 0)} won. Logged.` : 'Logged'); }
  };
}
function couponForm(pre = {}) {
  openSheet(`<h2 style="margin-top:0">Add a code or voucher</h2>
   <label class="f">Paste what the app shows (optional)</label><textarea id="cpt" placeholder="Use code ZOMGPAY75 to get ₹75 off on orders above ₹299. Valid till 31 Dec.">${esc(pre.raw || '')}</textarea>
   <button class="btn ghost sm" id="cpparse" style="margin-top:6px">Fill from text</button>
   <div class="grid2"><div><label class="f">Where</label><input type="text" id="cpm" value="${esc(pre.merchant || '')}" placeholder="Zomato"></div><div><label class="f">App</label><select id="cpa"><option value="">Any</option>${VD.APPS.map((a) => `<option value="${a.id}" ${pre.app === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div>
   <div><label class="f">Code</label><input type="text" id="cpc" value="${esc(pre.code || '')}" style="text-transform:uppercase"></div><div><label class="f">Worth ₹</label><input type="number" id="cpv" value="${pre.value || ''}"></div>
   <div><label class="f">Min order ₹</label><input type="number" id="cpmin" value="${pre.minInr || ''}"></div><div><label class="f">Expires</label><input type="date" id="cpe" value="${pre.expires || ''}"></div></div>
   <label class="f">Title</label><input type="text" id="cpti" value="${esc(pre.title || '')}" placeholder="₹75 off on ₹299+">
   <label class="f">Terms</label><input type="text" id="cpte" value="${esc(pre.terms || '')}">
   <button class="btn full" id="cpsave" style="margin-top:14px">Save to Vault</button>`);
  $('#cpparse').onclick = () => { const p = parseCoupon($('#cpt').value); couponForm({ ...p, raw: $('#cpt').value }); };
  $('#cpsave').onclick = () => {
    const c = { id: uid(), kind: 'code', merchant: $('#cpm').value.trim(), app: $('#cpa').value, code: $('#cpc').value.trim().toUpperCase(), value: +$('#cpv').value || null, minInr: +$('#cpmin').value || null, expires: $('#cpe').value || null, title: $('#cpti').value.trim(), terms: $('#cpte').value.trim(), added: today(), used: false };
    if (!c.code && !c.title && !c.value) { toast('Add at least a code or what it gives'); return; }
    S.coupons.push(c); save(); closeSheet(); if (cur === 'vault') renderVault(); renderTabs(); toast('Saved. Valyou will bring it up at ' + (c.merchant || 'checkout') + '.');
  };
}
$('#vault').addEventListener('click', async (e) => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (t.id === 'addcode') couponForm();
  else if (t.id === 'pastecode') { let txt = ''; try { txt = await navigator.clipboard.readText(); } catch (err) {} couponForm(txt ? { ...parseCoupon(txt), raw: txt } : {}); }
  else if (d.sc) { const [app, dv] = d.sc.split('|'); let c = S.coupons.find((x) => x.kind === 'scratch' && x.app === app); if (!c) { c = { id: uid(), kind: 'scratch', app, count: 0 }; S.coupons.push(c); } c.count = Math.max(0, c.count + +dv); save(); renderVault(); renderTabs(); }
  else if (d.copy) copy(d.copy);
  else if (d.scratch) openScratch(d.scratch);
  else if (d.used) { const c = S.coupons.find((x) => x.id === d.used); c.used = !c.used; save(); renderVault(); renderTabs(); }
  else if (d.del) { S.coupons = S.coupons.filter((x) => x.id !== d.del); save(); renderVault(); renderTabs(); }
});

// ================================================================ WALLET
function renderWal(dealt) {
  const n = S.cards.length;
  let h = '';
  if (!n) h += `<div class="hint">No cards yet.<br><br><button class="btn" data-add>+ Add your first card</button></div>`;
  else {
    const step = 58, w = Math.min(448, innerWidth - 32), ch = w / 1.586;
    h += `<div class="stack ${dealt ? 'in' : ''}" style="height:${ch + step * (n - 1) + 8}px">${S.cards.map((c, i) => cardArt(c.id, null, '', `top:${i * step}px;animation-delay:${i * 70}ms`, `data-open="${esc(c.id)}" role="button" tabindex="0" aria-label="${esc(cardName(c.id))}"`)).join('')}</div>`;
    h += `<div class="xs mut" style="text-align:center;margin-top:4px">Tap a card for its rewards, caps, milestones and bill dates</div>`;
  }
  h += `<h2>Payment apps <span class="sp"></span><button class="btn sm ghost" data-apps>Edit</button></h2>`;
  h += S.apps.length ? `<div class="approw">${S.apps.map((x) => { const a = appOf(x.id); if (!a) return ''; return `<button class="apptile" data-app="${a.id}">${logo(a)}<span>${esc(a.name)}</span><span class="why">${(x.why || []).map((w) => VD.MOTIVES.find((m) => m.id === w)?.icon || '').join(' ')}</span></button>`; }).join('')}</div>` : `<button class="nudge w" data-apps><span class="ic">📱</span><div><b>Add the UPI apps you use</b><div class="sm mut">GPay, PhonePe, POP, Navi… and why you use each.</div></div></button>`;
  h += `<label class="row sm" style="margin-top:10px;min-height:40px"><input type="checkbox" id="bankupi" ${S.bankUpi !== false ? 'checked' : ''} style="width:20px;height:20px;accent-color:var(--wal)"> I can pay by UPI from a bank account</label>`;
  const p = S.prefs;
  h += `<h2>How Valyou decides</h2><button class="panel" data-prefs style="width:100%;text-align:left;display:block">
    <div class="ln"><span>What matters most</span><span>${{ money: '💰 Most value', cash: '💵 Cash only', time: '⏳ Time to pay', goal: '🎯 A goal' }[p.motive] || '💰 Most value'}</span></div>
    <div class="ln"><span>Salary day</span><span>${p.salaryDay ? ord(p.salaryDay) + ' of the month' : 'Not set'}</span></div>
    <div class="ln"><span>Goal</span><span>${p.goal && p.goal.text ? esc(p.goal.text) + (p.goal.cardId ? ' · ' + esc(cardName(p.goal.cardId)) : '') : 'None'}</span></div></button>`;
  if (S.recent && S.recent.length) h += `<details class="panel" style="margin-top:12px"><summary>Logged payments <span class="mut xs">${S.recent.length}</span></summary>${S.recent.slice(0, 20).map((r) => `<div class="ln"><span>${esc(r.where)}<div class="xs mut">${new Date(r.at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${esc(r.label)}</div></span><span>${inr(r.amt, 0)}<div class="xs" style="color:var(--cash)">${r.net > 0 ? '+' + inr(r.net, 0) : ''}</div></span></div>`).join('')}</details>`;
  h += `<h2>Your data</h2><div class="panel sm"><div class="mut">Everything stays on this phone, in this browser. Nothing is uploaded. ${S.demo ? '<b style="color:var(--wal)">You are using the demo wallet.</b>' : ''}</div>
    <div class="wrap" style="margin-top:10px"><button class="btn sm ghost" data-export>Export backup</button><label class="btn sm ghost" style="cursor:pointer">Import<input type="file" id="imp" accept="application/json" hidden></label><button class="btn sm ghost" data-demo>Load demo wallet</button><button class="btn sm line" data-reset style="color:var(--bad)">Erase all</button></div></div>`;
  $('#wal').innerHTML = h;
}
$('#addcard').onclick = () => openAddCard();
$('#wal').addEventListener('click', (e) => {
  const o = e.target.closest('[data-open]'), ap = e.target.closest('[data-app]');
  if (o) openCard(o.dataset.open);
  else if (e.target.closest('[data-add]')) openAddCard();
  else if (e.target.closest('[data-apps]')) openApps();
  else if (ap) openAppDetail(ap.dataset.app);
  else if (e.target.closest('[data-prefs]')) openPrefs();
  else if (e.target.closest('[data-export]')) { const b = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'valyou-backup-' + today() + '.json'; a.click(); }
  else if (e.target.closest('[data-demo]')) { loadDemo(); renderWal(true); toast('Demo wallet loaded'); }
  else if (e.target.closest('[data-reset]')) { openSheet(`<h2 style="margin-top:0">Erase everything?</h2><div class="sm mut">Cards, apps, coupons, settings and logged payments on this phone. Export a backup first if you want to keep them.</div><div class="row" style="margin-top:14px"><button class="btn ghost sp" data-close>Keep</button><button class="btn sp" id="doerase" style="background:var(--bad);color:#fff">Erase</button></div>`); $('#doerase').onclick = () => { S = blank(); save(); closeSheet(); go('setup'); }; }
});
$('#wal').addEventListener('change', (e) => {
  if (e.target.id === 'bankupi') { S.bankUpi = e.target.checked; save(); }
  if (e.target.id === 'imp' && e.target.files[0]) { e.target.files[0].text().then((t) => { try { const o = JSON.parse(t); if (!o || !Array.isArray(o.cards)) throw 0; S = { ...blank(), ...o }; rebuildCat(); save(); renderWal(true); toast('Backup restored'); } catch (err) { toast("That file isn't a Valyou backup"); } }); }
});
function loadDemo() {
  const d = VD.DEMO;
  S.cards = clone(d.cards); S.apps = clone(d.apps); S.prefs = { ...S.prefs, ...d.prefs };
  S.coupons = d.coupons.map((c) => ({ id: uid(), used: false, ...c, expires: c.expiresIn != null ? addDays(today(), c.expiresIn) : null }));
  S.appRules = [];
  S.demo = true; S.setupDone = true; save();
}
function openCard(id) {
  const k = card(id), c = mine(id); if (!k || !c) return;
  const cur = k.reward_currency || {};
  const rules = k.rules.filter((r) => r.rate && r.rate.effective_pct != null);
  const base = Math.max(0, ...rules.filter((r) => r.applies_to.type === 'all').map((r) => r.rate.effective_pct));
  const rate = (r) => (r.rate.kind === 'points' ? `${r.rate.value} ${esc(cur.name || 'pts')} per ₹${r.rate.per_inr}` : `${r.rate.value}% back`) + ` <span class="mut">(${r.rate.effective_pct}%)</span>`;
  const row = (r) => `<div class="ln"><span>${esc(r.label || r.rule_id)}${r.min_txn_inr ? `<div class="xs mut">Min ₹${num(r.min_txn_inr)} a payment</div>` : ''}${r.applies_to.networks ? `<div class="xs mut">${esc(r.applies_to.networks.join(', '))} only</div>` : ''}${r.cap && typeof r.cap.amount === 'number' ? `<div class="xs mut">Cap ${capTxt(S.over.caps[r.rule_id] != null ? { ...r.cap, amount: S.over.caps[r.rule_id] } : r.cap)}</div>` : ''}</span><span>${rate(r)} ${confDot(r.confidence)}</span></div>`;
  const acc = rules.filter((r) => r.rate.effective_pct > base), bas = rules.filter((r) => r.rate.effective_pct === base && base > 0), low = rules.filter((r) => r.rate.effective_pct < base && r.rate.effective_pct > 0), zero = rules.filter((r) => r.rate.effective_pct === 0);
  const f = k.fees || {};
  const perks = perksFor(id);
  let h = `<div style="padding:4px 6px 0">${cardArt(id)}</div>
   <div class="row" style="margin-top:14px"><div class="sp"><h3 style="font-size:20px">${esc(short(k))}</h3><div class="sm mut">${esc(k.bank)} · ${esc((c.networks || []).join(' + '))}</div></div>${confDot(k.verification_level === 'official' ? 'high' : k.verification_level === 'official_partial' ? 'medium' : 'low')}</div>
   <h2>Bill dates</h2><div class="grid2"><div><label class="f">Bill (statement) date</label>${daySel('csd', c.statementDay)}</div><div><label class="f">Pay by (due date)</label>${daySel('cdd', c.dueDay)}</div></div>
   <div class="xs mut" style="margin-top:4px">Both are on the first page of your statement. They decide how many interest-free days each payment gets.</div>
   ${k.networks.length > 1 ? `<label class="f">Networks you hold</label><div class="wrap">${k.networks.map((nn) => `<button class="chip ${c.networks.includes(nn) ? 'on' : ''}" data-net="${esc(nn)}">${esc(nn)}</button>`).join('')}</div>` : ''}
   ${k.card_type !== 'cashback' && k.card_type !== 'debit' ? `<h2>Points</h2><div class="grid2"><div><label class="f">${esc(cur.name || 'Points')} balance now</label><input type="number" id="cpts" inputmode="numeric" value="${c.points ?? ''}" placeholder="From the app"></div><div><label class="f">₹ per point to you</label><input type="number" id="cpv" step="0.01" inputmode="decimal" value="${c.pointValueInr || ''}" placeholder="${cur.value_inr || ''}"></div></div><div class="xs mut" style="margin-top:4px">${esc(cur.value_note || '')}</div>` : ''}
   <h2>Best ways to earn</h2><div class="panel">${acc.length ? `<div class="eyebrow" style="color:var(--good);margin:4px 0">Accelerated</div>${acc.map(row).join('')}` : ''}${bas.length ? `<div class="eyebrow" style="color:var(--days);margin:10px 0 4px">Base</div>${bas.map(row).join('')}` : ''}${low.length ? `<div class="eyebrow" style="color:var(--mid);margin:10px 0 4px">Low</div>${low.map(row).join('')}` : ''}
   ${zero.length || (k.exclusions || []).length ? `<div class="eyebrow" style="color:var(--bad);margin:10px 0 4px">Won't earn</div>${zero.map(row).join('')}<div class="sm mut" style="padding:6px 0">${(k.exclusions || []).map((x) => esc(x.category.replace(/_/g, ' '))).join(' · ')}</div>` : ''}</div>
   ${perks.length ? `<h2>Milestones & perks</h2><div class="panel">${perks.map((p) => `<div class="tr"><div class="t"><span class="ic">${p.kind === 'perk' ? '🎁' : '🏁'}</span><span class="sp">${esc(p.label)}</span></div><div class="prog"><i style="width:${Math.min(100, (p.have / p.need) * 100)}%"></i></div><div class="b">${inr(p.have, 0)} of ${inr(p.need, 0)} this ${periodWord(p.period)}. ${esc(p.unlock)}</div></div>`).join('')}</div>` : ''}
   <h2>Fees</h2><div class="panel">${f.annual_inr != null ? `<div class="ln"><span>Annual fee</span><span>${inr(f.annual_inr, 0)}${f.gst_extra ? ' + GST' : ''}</span></div>` : ''}${f.renewal_waiver_spend_inr ? `<div class="ln"><span>Fee waived if you spend</span><span>${inr(f.renewal_waiver_spend_inr, 0)} a year</span></div>` : ''}${f.forex_markup_pct != null ? `<div class="ln"><span>Foreign currency markup</span><span>${f.forex_markup_pct}% + GST</span></div>` : ''}${f.fuel_surcharge_waiver ? `<div class="ln"><span>Fuel surcharge waiver</span><span>${f.fuel_surcharge_waiver.min_txn_inr ? '₹' + num(f.fuel_surcharge_waiver.min_txn_inr) : ''}${f.fuel_surcharge_waiver.max_txn_inr ? '–₹' + num(f.fuel_surcharge_waiver.max_txn_inr) : ''}${f.fuel_surcharge_waiver.cap_inr ? `, max ₹${f.fuel_surcharge_waiver.cap_inr}` : ''}</span></div>` : ''}</div>
   ${(k.notes || []).length ? `<h2>Good to know</h2><div class="panel sm">${k.notes.map((nn) => `<div style="padding:5px 0">• ${esc(nn)}</div>`).join('')}</div>` : ''}
   <div class="xs mut" style="margin-top:10px">Rules last checked ${esc(k.last_verified || '')}.</div>
   <div class="row" style="margin-top:16px"><button class="btn line" id="crm" style="color:var(--bad)">Remove</button><button class="btn sp" id="csave">Save</button></div>`;
  openSheet(h);
  $('#sheetin').onclick = (e) => { const b = e.target.closest('[data-net]'); if (!b) return; const nn = b.dataset.net; c.networks = c.networks.includes(nn) ? c.networks.filter((x) => x !== nn) : [...c.networks, nn]; if (!c.networks.length) c.networks = [nn]; b.classList.toggle('on', c.networks.includes(nn)); };
  $('#csave').onclick = () => { c.statementDay = +$('#csd').value || null; c.dueDay = +$('#cdd').value || null; if ($('#cpts')) { c.points = $('#cpts').value === '' ? null : +$('#cpts').value; c.pointValueInr = +$('#cpv').value || undefined; } save(); $('#sheetin').onclick = null; closeSheet(); if (cur === 'wal') renderWal(); if (cur === 'tr') renderTr(); renderTabs(); toast('Saved'); };
  $('#crm').onclick = () => { S.cards = S.cards.filter((x) => x.id !== id); save(); $('#sheetin').onclick = null; closeSheet(); renderWal(); toast('Removed'); };
}
// add-card flow: bank → card → details
function openAddCard(onboard) {
  const banks = [...new Set(CAT.cards.map((c) => c.bank))];
  const step = (n) => `<div class="steps">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>`;
  const s1 = () => {
    openSheet(`${step(1)}<h2 style="margin-top:0">Which bank issued the card?</h2><input type="search" id="bq" placeholder="Search ${CAT.cards.length} cards by name"><div id="bres"></div>
     <div class="banks" id="bgrid" style="margin-top:12px">${banks.map((b) => `<button class="bank" data-bank="${esc(b)}">${bankLogo(b)}<span>${esc(b.replace(/ Bank$| Card$/, ''))}</span></button>`).join('')}</div>
     ${S.cards.length ? `<button class="btn ghost full" data-close style="margin-top:14px">Done</button>` : ''}`, true);
    $('#bq').oninput = () => { const q = $('#bq').value.trim().toLowerCase(); $('#bgrid').hidden = !!q; $('#bres').innerHTML = q ? `<div class="cardgrid" style="margin-top:12px">${CAT.cards.filter((c) => (c.bank + ' ' + c.card_name + ' ' + (c.aliases || []).join(' ')).toLowerCase().includes(q)).map(tile).join('') || '<div class="hint">Not in the list yet.</div>'}</div>` : ''; };
    $('#sheetin').onclick = (e) => { const b = e.target.closest('[data-bank]'); if (b) s2(b.dataset.bank); const c = e.target.closest('[data-pick]'); if (c) s3(c.dataset.pick); };
  };
  const tile = (c) => `<button data-pick="${esc(c.id)}" class="${mine(c.id) ? 'on' : ''}">${cardArt(c.id)}<span><b>${esc(short(c))}</b>${mine(c.id) ? ' <span style="color:var(--wal)">✓ in wallet</span>' : ''}<br><span class="mut">${c.card_type === 'debit' ? 'Debit · ' : ''}${esc(c.networks.join(', '))}</span></span></button>`;
  const s2 = (bank) => {
    openSheet(`${step(2)}<div class="row"><button class="ib" id="back">‹</button>${bankLogo(bank, 's')}<h2 style="margin:0">${esc(bank)}</h2></div><div class="cardgrid" style="margin-top:14px">${CAT.cards.filter((c) => c.bank === bank).map(tile).join('')}</div>`, true);
    $('#back').onclick = s1;
  };
  const s3 = (id) => {
    const k = card(id); const ex = mine(id); const d = ex ? { ...ex } : { id, networks: [k.networks[0]], statementDay: null, dueDay: null };
    openSheet(`${step(3)}<div class="row"><button class="ib" id="back">‹</button><h2 style="margin:0">${esc(short(k))}</h2></div><div style="padding:14px 10px 0">${cardArt(id)}</div>
     ${k.networks.length > 1 ? `<label class="f">Which network is on your card? Tap all you have</label><div class="wrap">${k.networks.map((n) => `<button class="chip ${d.networks.includes(n) ? 'on' : ''}" data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div><div class="xs mut" style="margin-top:4px">Only RuPay credit cards work on UPI.</div>` : ''}
     <div class="grid2"><div><label class="f">Bill (statement) date</label>${daySel('asd', d.statementDay)}</div><div><label class="f">Pay by (due date)</label>${daySel('add', d.dueDay)}</div></div>
     <div class="xs mut" style="margin-top:4px">Skip if unsure. You can add them later.</div>
     ${k.card_type !== 'cashback' && k.card_type !== 'debit' ? `<label class="f">${esc(k.reward_currency.name || 'Points')} balance (optional)</label><input type="number" id="apts" inputmode="numeric" value="${d.points ?? ''}">` : ''}
     <button class="btn full" id="aok" style="margin-top:16px">${ex ? 'Update card' : 'Add to wallet'}</button>`, true);
    $('#back').onclick = () => s2(k.bank);
    $('#sheetin').onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; const n = b.dataset.n; d.networks = d.networks.includes(n) ? d.networks.filter((x) => x !== n) : [...d.networks, n]; if (!d.networks.length) d.networks = [n]; b.classList.toggle('on', d.networks.includes(n)); };
    $('#aok').onclick = () => {
      d.statementDay = +$('#asd').value || null; d.dueDay = +$('#add').value || null; if ($('#apts')) d.points = $('#apts').value === '' ? null : +$('#apts').value;
      if (ex) Object.assign(ex, d); else S.cards.push(d);
      if (S.demo) { S.demo = false; }
      save(); $('#sheetin').onclick = null;
      openSheet(`<div style="text-align:center;padding:20px 10px"><div style="max-width:260px;margin:0 auto;animation:deal .6s cubic-bezier(.2,.9,.2,1)">${cardArt(id)}</div><h2 style="justify-content:center">${esc(short(k))} is in your wallet</h2><div class="sm mut">${S.cards.length} card${S.cards.length > 1 ? 's' : ''} so far</div>
        <div class="row" style="margin-top:18px"><button class="btn ghost sp" id="more">+ Another card</button><button class="btn sp" id="done">${onboard ? 'Next: UPI apps' : 'Done'}</button></div></div>`);
      $('#more').onclick = s1; $('#done').onclick = () => { closeSheet(); if (onboard) openApps(true); else { go('wal'); renderWal(true); } };
    };
  };
  s1();
}
function openApps(onboard) {
  const sel = new Map(S.apps.map((a) => [a.id, [...(a.why || [])]]));
  const draw = () => {
    openSheet(`${onboard ? '<div class="steps"><i class="on"></i><i class="on"></i><i></i></div>' : ''}<h2 style="margin-top:0">Which payment apps do you use?</h2><div class="sm mut">Tap each one, then say why you use it. Valyou ranks UPI options by what you care about.</div>
     <div class="banks" style="margin-top:12px">${VD.APPS.map((a) => `<button class="bank ${sel.has(a.id) ? 'on' : ''}" data-ap="${a.id}" style="${sel.has(a.id) ? 'border-color:var(--wal);background:color-mix(in srgb,var(--wal) 10%,var(--bg2))' : ''}">${logo(a)}<span>${esc(a.name)}</span></button>`).join('')}</div>
     ${[...sel.keys()].map((id) => { const a = appOf(id); return `<div class="panel" style="margin-top:10px"><div class="row">${logo(a, 's')}<b>Why ${esc(a.name)}?</b></div><div class="wrap" style="margin-top:8px">${VD.MOTIVES.map((m) => `<button class="chip ${sel.get(id).includes(m.id) ? 'on' : ''}" data-why="${id}|${m.id}">${m.icon} ${m.label}</button>`).join('')}</div></div>`; }).join('')}
     <div class="xs mut" style="margin-top:12px">Later, the Valyou phone app could spot your finance apps by itself. A web app can't see what's installed, so for now you pick.</div>
     <button class="btn full" id="apok" style="margin-top:14px">${onboard ? 'Next: you' : 'Save'}</button>`, true);
  };
  draw();
  $('#sheetin').onclick = (e) => {
    const a = e.target.closest('[data-ap]'), w = e.target.closest('[data-why]');
    if (a) { const id = a.dataset.ap; sel.has(id) ? sel.delete(id) : sel.set(id, []); const y = $('#sheetin').scrollTop; draw(); $('#sheetin').scrollTop = y; }
    if (w) { const [id, m] = w.dataset.why.split('|'); const l = sel.get(id); l.includes(m) ? l.splice(l.indexOf(m), 1) : l.push(m); w.classList.toggle('on'); }
    if (e.target.id === 'apok') {
      S.apps = [...sel].map(([id, why]) => ({ id, why }));
      save(); $('#sheetin').onclick = null; closeSheet(); if (onboard) openPrefs(true); else renderWal();
    }
  };
}
function openAppDetail(id) {
  const a = appOf(id); const rules = S.appRules.filter((r) => r.app === id);
  openSheet(`<div class="row">${logo(a)}<h2 style="margin:0">${esc(a.name)}</h2></div>
   <h2>Offers you've seen in ${esc(a.name)}</h2><div class="sm mut">Fixed offers (like "2% back up to ₹50 on bills") are the same for everyone and Valyou adds them to picks. Scratch-card rewards are random, so count those in Vault instead.</div>
   ${rules.map((r) => `<div class="ln"><span>${esc(r.label)}<div class="xs mut">${r.kind === 'pct' ? r.value + '%' : '₹' + r.value}${+r.max ? ' up to ₹' + r.max : ''}${+r.min ? ' · min ₹' + r.min : ''}${r.where ? ' · ' + esc(r.where) : ''}${r.until ? ' · till ' + fmtD(r.until) : ''}</div></span><button class="mut" data-rr="${r.id}">✕</button></div>`).join('') || '<div class="hint">None yet</div>'}
   <details class="panel" style="margin-top:10px"><summary>+ Add an offer</summary>
    <label class="f">Name</label><input type="text" id="o-l" placeholder="Cashback on bills">
    <div class="grid2"><div><label class="f">Type</label><select id="o-k"><option value="pct">% of amount</option><option value="flat">Flat ₹</option></select></div><div><label class="f">Value</label><input type="number" id="o-v" inputmode="decimal"></div>
    <div><label class="f">Max ₹</label><input type="number" id="o-max"></div><div><label class="f">Min payment ₹</label><input type="number" id="o-min"></div></div>
    <label class="f">Paid with</label><select id="o-r"><option value="any">Any UPI</option><option value="bank">Bank account UPI</option><option value="credit">RuPay credit card on UPI</option></select>
    <label class="f">Only at (optional, comma separated)</label><input type="text" id="o-w" placeholder="electricity, swiggy">
    <label class="f">Valid till</label><input type="date" id="o-u">
    <button class="btn full" id="o-add" style="margin-top:12px">Add offer</button></details>
   <button class="btn ghost full" data-close style="margin-top:14px">Close</button>`);
  $('#sheetin').onclick = (e) => {
    const rr = e.target.closest('[data-rr]'); if (rr) { S.appRules = S.appRules.filter((r) => r.id !== rr.dataset.rr); save(); $('#sheetin').onclick = null; openAppDetail(id); return; }
    if (e.target.id === 'o-add') { const r = { id: uid(), app: id, label: $('#o-l').value.trim() || 'Offer', kind: $('#o-k').value, value: +$('#o-v').value, max: +$('#o-max').value || 0, min: +$('#o-min').value || 0, rail: $('#o-r').value, where: $('#o-w').value.trim(), until: $('#o-u').value, later: 0, conf: 'medium' }; if (!(r.value > 0)) { toast('Add the offer value'); return; } S.appRules.push(r); save(); $('#sheetin').onclick = null; openAppDetail(id); toast('Offer added'); }
  };
}
const INTERESTS = [['cashback', '💸 Cashback'], ['points', '🪙 Points & coins'], ['travel', '✈️ Travel & lounges'], ['time', '⏳ More days to pay'], ['coupons', '🎟️ Coupons & scratch cards'], ['simple', '⚡ Keep it simple']];
function inferMotive(ints, hasGoal) { if (ints.includes('time') && !ints.includes('cashback')) return 'time'; if (ints.includes('cashback') && !ints.includes('points') && !ints.includes('travel')) return 'cash'; if ((ints.includes('travel') || ints.includes('points')) && hasGoal) return 'goal'; return 'money'; }
function openPrefs(onboard) {
  const p = S.prefs; const g = p.goal || {};
  openSheet(`${onboard ? '<div class="steps"><i class="on"></i><i class="on"></i><i class="on"></i></div>' : ''}<h2 style="margin-top:0">What do you love getting?</h2><div class="sm mut">Pick all that apply. Valyou sets your default from this and still shows the other options.</div>
   <div class="wrap" style="margin:10px 0 4px">${INTERESTS.map(([k, l]) => `<button class="chip ${(p.interests || []).includes(k) ? 'on' : ''}" data-int="${k}">${l}</button>`).join('')}</div>
   <h2>Default mode</h2>
   <div class="list">${[['money', '💰', 'Most value', 'Cashback plus points at their redemption value'], ['cash', '💵', 'Cash only', 'Only money that lands as cash counts'], ['time', '⏳', 'Time to pay', 'Most interest-free days, as long as it costs little'], ['goal', '🎯', 'A goal', 'Pile points into one card for something big, like a trip']].map(([k, i, t, s]) => `<button class="it ${p.motive === k ? 'on' : ''}" data-mot="${k}"><span class="tick ${p.motive === k ? 'on' : ''}">${p.motive === k ? '✓' : ''}</span><span class="sp"><b>${i} ${t}</b><div class="xs mut">${s}</div></span></button>`).join('')}</div>
   <div id="goalbox" ${p.motive === 'goal' || g.text ? '' : 'hidden'}><label class="f">Your goal</label><input type="text" id="gt" value="${esc(g.text || '')}" placeholder="Georgia trip in February">
    <div class="grid2"><div><label class="f">Card to build up</label><select id="gc"><option value="">Choose</option>${S.cards.filter((c) => card(c.id)?.card_type !== 'cashback' && card(c.id)?.card_type !== 'debit').map((c) => `<option value="${c.id}" ${g.cardId === c.id ? 'selected' : ''}>${esc(cardName(c.id))}</option>`).join('')}</select></div><div><label class="f">Points you need</label><input type="number" id="gn" value="${g.target || ''}" inputmode="numeric"></div></div></div>
   <label class="f">Salary day</label><select id="sal"><option value="">Skip</option>${Array.from({ length: 31 }, (_, d) => `<option value="${d + 1}" ${p.salaryDay === d + 1 ? 'selected' : ''}>${ord(d + 1)} of the month</option>`).join('')}</select>
   <div class="xs mut" style="margin-top:4px">Lets Valyou say which salary pays each bill, so a 13th or 29th due date means something.</div>
   <button class="btn full" id="pok" style="margin-top:16px">${onboard ? 'Start using Valyou' : 'Save'}</button>`, onboard);
  let mot = p.motive || 'money'; const ints = [...(p.interests || [])];
  const setMot = (m) => { mot = m; $$('[data-mot]').forEach((b) => { const on = b.dataset.mot === mot; b.classList.toggle('on', on); const t = $('.tick', b); t.classList.toggle('on', on); t.textContent = on ? '✓' : ''; }); $('#goalbox').hidden = mot !== 'goal' && !$('#gt').value; };
  $('#sheetin').onclick = (e) => {
    const it = e.target.closest('[data-int]'); if (it) { const k = it.dataset.int; ints.includes(k) ? ints.splice(ints.indexOf(k), 1) : ints.push(k); it.classList.toggle('on'); if (ints.includes('travel')) $('#goalbox').hidden = false; setMot(inferMotive(ints, !!$('#gt').value.trim())); return; }
    const m = e.target.closest('[data-mot]'); if (m) setMot(m.dataset.mot);
    if (e.target.id === 'pok') {
      S.prefs.motive = mot; S.prefs.interests = ints; S.prefs.salaryDay = +$('#sal').value || null;
      const gt = $('#gt').value.trim(); S.prefs.goal = gt ? { text: gt, cardId: $('#gc').value || null, target: +$('#gn').value || null } : null;
      if (onboard) S.setupDone = true;
      A.lens = mot; save(); $('#sheetin').onclick = null; closeSheet();
      if (onboard) { go('pay'); setTimeout(() => amtEl.focus(), 200); } else { if (cur === 'pay') { renderWhen(); if (A.result) renderResult(false); } if (cur === 'wal') renderWal(); }
    }
  };
}

// ================================================================ WELCOME
function renderWelcome() {
  const fan = ['federal-scapia', 'sbi-cashback', 'yes-pop-club'];
  $('#s-setup').innerHTML = `<div class="welcome"><div class="fan">${fan.map((id, i) => cardArt(id, null, '', `transform:rotate(${(i - 1) * 9}deg) translate(${(i - 1) * 28}px,${Math.abs(i - 1) * 12}px);animation-delay:${i * 120}ms;z-index:${i === 1 ? 2 : 1}`)).join('')}</div>
    <div class="eyebrow" style="color:var(--pay)">Valyou</div>
    <h1>The right card, app and coupon at <em>every checkout.</em></h1>
    <div class="mut" style="margin:6px 0 20px">Type the amount, pick the shop. Valyou says what you'll get back, how long you get to pay, and which coupons to use. Your cards stay on your phone.</div>
    <button class="btn full" id="wstart" style="background:var(--pay);color:#11140a">Add my cards</button>
    <button class="btn ghost full" id="wdemo" style="margin-top:10px">Try it with a demo wallet</button>
    <div class="xs mut" style="text-align:center;margin-top:12px">No sign-up. No card numbers. Nothing leaves this phone.</div></div>`;
  $('#wstart').onclick = () => openAddCard(true);
  $('#wdemo').onclick = () => { loadDemo(); go('pay'); A.amt = '2399'; A.where = { type: 'place', ...VD.PLACES[2] }; renderPay(); toast('Demo wallet loaded. Tap the green button.'); };
}

// ================================================================ share target, install, boot
async function takeShare() {
  const q = new URLSearchParams(location.search); if (!q.has('shared')) return;
  try { history.replaceState(null, '', location.pathname + '#pay'); } catch (e) {}
  try {
    const c = await caches.open('valyou-share'); const mr = await c.match('shared-meta'); if (!mr) return;
    const meta = await mr.json(); await c.delete('shared-meta');
    if (meta.image) { const ir = await c.match('shared-image'); await c.delete('shared-image'); if (ir) { readImage(await ir.blob()); return; } }
    const all = [meta.title, meta.text, meta.url].filter(Boolean).join(' ');
    if (/\b(code|coupon|voucher|promo|scratch|reward)\b/i.test(all)) { go('vault'); couponForm({ ...parseCoupon(all), raw: all }); return; }
    const u = (all.match(/https?:\/\/\S+/) || [])[0];
    const am = (all.match(/(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) || [])[1];
    go('pay');
    if (am) { A.amt = String(Math.round(parseFloat(am.replace(/,/g, '')))); amtEl.value = (+A.amt).toLocaleString('en-IN'); }
    if (u) useLink(u);
  } catch (e) { console.warn(e); }
}
let instEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instEvt = e; $('#b-inst').hidden = false; });
$('#b-inst').onclick = async () => { if (!instEvt) return; instEvt.prompt(); await instEvt.userChoice; instEvt = null; $('#b-inst').hidden = true; };
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !reloaded) { reloaded = true; location.reload(); } }); // a new version took over: show it now
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch((e) => console.warn(e));
}
const TABIDS = ['pay', 'tr', 'vault', 'wal'];
fetch('catalogue.json').then((r) => r.json()).then((c) => {
  CAT = c; rebuildCat();
  if (!S.setupDone) go('setup');
  else { const h = location.hash.slice(1); go(TABIDS.includes(h) ? h : 'pay'); takeShare(); }
}).catch(() => { $('#boot').textContent = "Couldn't load the card list. Check your connection and reload."; });
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (TABIDS.includes(h) && h !== cur && S.setupDone) go(h); });
window.__valyou = { get S() { return S; }, ask, A }; // for debugging in the console
})();
