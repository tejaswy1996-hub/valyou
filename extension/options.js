const $ = (s) => document.querySelector(s);
const CAT = VALYOU_CATALOGUE;
const byId = new Map(CAT.cards.map((c) => [c.id, c]));
const { onlineCap, usedNow, walletOf, todayIst, settingsFrom, canLink, UPI_APPS } = ValyouPlan;
const EMPTY = { cards: [], bankAccounts: [], upiApps: [], salaryDay: null, used: {} };
let W = { ...EMPTY };

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.filter((k) => k != null)); return e; };
const say = (t, bad) => { $('#msg').textContent = t; $('#msg').className = bad ? 'bad' : ''; };
const save = async (t = 'Saved.') => { await chrome.storage.local.set({ wallet: W }); say(t); };
const day = (v) => { const n = Math.round(+v); return n >= 1 && n <= 31 ? n : null; };
const fromFile = (j) => settingsFrom(j, CAT);

function draw() {
  $('#pick').replaceChildren(el('option', { value: '' }, 'Choose a card'), ...CAT.cards.filter((k) => !W.cards.some((c) => c.id === k.id)).map((k) => [k.bank, k]).sort((a, b) => a[0].localeCompare(b[0])).map(([b, k]) => el('option', { value: k.id }, `${b}: ${k.card_name}`)));
  $('#salary').value = W.salaryDay || '';
  const debitOf = (c) => byId.get(c.id).card_type === 'debit';
  const group = (title, cs) => (cs.length ? [el('h2', {}, `${title} (${cs.length})`), ...cs.map(cardBox)] : []);
  $('#cards').replaceChildren(...group('Credit cards', W.cards.filter((c) => !debitOf(c))), ...group('Debit cards', W.cards.filter(debitOf)));
  $('#accounts').replaceChildren(...W.bankAccounts.map((b) => el('span', { className: 'chip' }, b.name, el('label', { style: 'display:flex;align-items:center;gap:5px;margin-left:10px' }, el('input', { type: 'checkbox', checked: b.netbanking !== false, style: 'width:auto', onchange: (e) => { b.netbanking = e.target.checked; save(); } }), 'Netbanking'), el('button', { className: 'rm', onclick: () => { W.bankAccounts = W.bankAccounts.filter((x) => x !== b); unlink(b.id); save('Account removed.'); draw(); } }, 'Remove'))));
  const links = [...W.bankAccounts, ...W.cards.filter((c) => canLink(c, CAT)).map((c) => ({ id: c.id, name: `${byId.get(c.id).card_name} (RuPay)` }))];
  const tick = (text, checked, on) => el('label', {}, el('input', { type: 'checkbox', checked, onchange: (e) => on(e.target.checked) }), text);
  $('#upi').replaceChildren(el('h2', {}, 'UPI apps'),
    el('div', { className: 'nets' }, ...UPI_APPS.map((u) => tick(u.name, W.upiApps.some((a) => a.id === u.id), (on) => { W.upiApps = on ? [...W.upiApps, { id: u.id, linked: [] }] : W.upiApps.filter((a) => a.id !== u.id); save(); draw(); }))),
    ...W.upiApps.map((a) => el('article', { className: 'card' }, el('b', {}, `Added in ${UPI_APPS.find((u) => u.id === a.id).name}`),
      links.length ? el('div', { className: 'nets' }, ...links.map((l) => tick(l.name, a.linked.includes(l.id), (on) => { a.linked = on ? [...a.linked, l.id] : a.linked.filter((x) => x !== l.id); save(); }))) : el('small', {}, 'Add a bank account or a RuPay credit card first.'))));
}

const unlink = (id) => { for (const a of W.upiApps) a.linked = a.linked.filter((x) => x !== id); };

function cardBox(c) {
    const k = byId.get(c.id), cap = onlineCap(k), debit = k.card_type === 'debit';
    const num = (label, value, on, max = 31, min = 1) => el('label', {}, label, el('input', { type: 'number', min, max, value: value ?? '', onchange: (e) => on(e.target.value) }));
    return el('article', { className: 'card' },
      el('header', {}, el('div', {}, el('b', {}, k.card_name), el('small', {}, k.bank)), el('button', { className: 'rm', onclick: () => { W.cards = W.cards.filter((x) => x !== c); unlink(c.id); save('Card removed.'); draw(); } }, 'Remove')),
      debit && !c.networks.length ? el('small', {}, 'Tick the network printed on the card, if you know it') : null,
      k.networks.length > 1 ? el('div', { className: 'nets' }, ...k.networks.map((n) => el('label', {}, el('input', { type: 'checkbox', checked: c.networks.includes(n), onchange: (e) => { const next = k.networks.filter((x) => (x === n ? e.target.checked : c.networks.includes(x))); if (!next.length && !debit) { e.target.checked = true; return say('Keep at least one network ticked.', true); } c.networks = next; if (!canLink(c, CAT)) unlink(c.id); save(); draw(); } }), n))) : null,
      debit ? null : el('div', { className: 'f' },
        num('Bill date (day)', c.statementDay, (v) => { c.statementDay = day(v); save(); draw(); }),
        num('Due date (day)', c.dueDay, (v) => { c.dueDay = day(v); save(); }),
        cap ? num(`Earned online this cycle, out of ${cap.unit === 'inr' ? '₹' : ''}${cap.amount.toLocaleString('en-IN')}${cap.unit === 'inr' ? '' : ' points'}`, usedNow(W, walletOf(W), CAT, cap.ruleId, todayIst()), (v) => { if (v === '') delete W.used[cap.ruleId]; else W.used[cap.ruleId] = { amount: Math.max(0, Math.min(cap.amount, +v || 0)), on: todayIst() }; save(); }, cap.amount, 0) : null));
}

$('#add').onclick = () => { const k = byId.get($('#pick').value); if (!k) return say('Choose a card first.', true); W.cards.push({ id: k.id, networks: k.card_type === 'debit' ? [] : [k.networks[0]], statementDay: null, dueDay: null }); save(k.card_type === 'debit' ? 'Debit card added.' : 'Card added. Add its bill and due dates so Valyou can compare time to pay.'); draw(); };
$('#addacc').onclick = () => { const name = $('#accname').value.trim(); if (!name) return say('Type the account name first.', true); W.bankAccounts.push({ id: 'acc-' + Date.now().toString(36), name, netbanking: true }); $('#accname').value = ''; save('Account added. If it is on UPI, tick it under that app too.'); draw(); };
$('#salary').onchange = (e) => { W.salaryDay = day(e.target.value); save(); };
$('#file').onchange = async (e) => {
  try { const n = fromFile(JSON.parse(await e.target.files[0].text())); if (!n.cards.length) throw 0; W = n; await save(`Loaded ${n.cards.length} cards and ${n.upiApps.length} UPI apps.`); draw(); } catch (err) { say('That file has no cards Valyou knows.', true); }
  e.target.value = '';
};
chrome.storage.local.get(['wallet', 'fromApp']).then((s) => {
  if (s.fromApp) { const b = $('#fromapp'); b.hidden = false; b.textContent = `Use the ${s.fromApp.cards.length} cards from the Valyou app`; b.onclick = async () => { W = fromFile(s.fromApp); await save('Copied from the Valyou app.'); draw(); }; }
  if (s.wallet) W = { ...EMPTY, ...s.wallet }; else if (s.fromApp) W = fromFile(s.fromApp);
  draw();
});
