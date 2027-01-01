const $ = (s) => document.querySelector(s);
const CAT = VALYOU_CATALOGUE;
const byId = new Map(CAT.cards.map((c) => [c.id, c]));
const { onlineCap, usedNow, walletOf, todayIst } = ValyouPlan;
let W = { cards: [], salaryDay: null, used: {} };

const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...kids.filter((k) => k != null)); return e; };
const say = (t, bad) => { $('#msg').textContent = t; $('#msg').className = bad ? 'bad' : ''; };
const save = async (t = 'Saved.') => { await chrome.storage.local.set({ wallet: W }); say(t); };
const day = (v) => { const n = Math.round(+v); return n >= 1 && n <= 31 ? n : null; };
const netsOf = (c, k) => (c.networks || k.networks.filter((n) => new RegExp(n, 'i').test(c.variant || ''))).filter((n) => k.networks.includes(n));

/** Accepts a Valyou wallet file, or a backup exported from the Valyou app. Only known fields are kept. */
function fromFile(j) {
  const cards = (Array.isArray(j.cards) ? j.cards : []).map((c) => {
    const id = c.id || c.card_id, k = byId.get(id);
    if (!k) return null;
    const nets = netsOf(c, k);
    return { id, networks: nets.length ? nets : [k.networks[0]], statementDay: day(c.statementDay), dueDay: day(c.dueDay) };
  }).filter(Boolean);
  return { cards, salaryDay: day(j.salaryDay ?? j.prefs?.salaryDay), used: {} };
}

function draw() {
  $('#pick').replaceChildren(el('option', { value: '' }, 'Choose a card'), ...CAT.cards.filter((k) => !W.cards.some((c) => c.id === k.id)).map((k) => [k.bank, k]).sort((a, b) => a[0].localeCompare(b[0])).map(([b, k]) => el('option', { value: k.id }, `${b}: ${k.card_name}`)));
  $('#salary').value = W.salaryDay || '';
  $('#cards').replaceChildren(...(W.cards.length ? [el('h2', {}, `Your ${W.cards.length} card${W.cards.length > 1 ? 's' : ''}`)] : []), ...W.cards.map((c) => {
    const k = byId.get(c.id), cap = onlineCap(k), debit = k.card_type === 'debit';
    const num = (label, value, on, max = 31, min = 1) => el('label', {}, label, el('input', { type: 'number', min, max, value: value ?? '', onchange: (e) => on(e.target.value) }));
    return el('article', { className: 'card' },
      el('header', {}, el('div', {}, el('b', {}, k.card_name), el('small', {}, k.bank)), el('button', { className: 'rm', onclick: () => { W.cards = W.cards.filter((x) => x !== c); save('Card removed.'); draw(); } }, 'Remove')),
      k.networks.length > 1 ? el('div', { className: 'nets' }, ...k.networks.map((n) => el('label', {}, el('input', { type: 'checkbox', checked: c.networks.includes(n), onchange: (e) => { const next = k.networks.filter((x) => (x === n ? e.target.checked : c.networks.includes(x))); if (!next.length) { e.target.checked = true; return say('Keep at least one network ticked.', true); } c.networks = next; save(); } }), n))) : null,
      debit ? null : el('div', { className: 'f' },
        num('Bill date (day)', c.statementDay, (v) => { c.statementDay = day(v); save(); draw(); }),
        num('Due date (day)', c.dueDay, (v) => { c.dueDay = day(v); save(); }),
        cap ? num(`Earned online this cycle, out of ${cap.unit === 'inr' ? '₹' : ''}${cap.amount.toLocaleString('en-IN')}${cap.unit === 'inr' ? '' : ' points'}`, usedNow(W, walletOf(W), CAT, cap.ruleId, todayIst()), (v) => { if (v === '') delete W.used[cap.ruleId]; else W.used[cap.ruleId] = { amount: Math.max(0, Math.min(cap.amount, +v || 0)), on: todayIst() }; save(); }, cap.amount, 0) : null));
  }));
}

$('#add').onclick = () => { const k = byId.get($('#pick').value); if (!k) return say('Choose a card first.', true); W.cards.push({ id: k.id, networks: [k.networks[0]], statementDay: null, dueDay: null }); save('Card added. Add its bill and due dates so Valyou can compare time to pay.'); draw(); };
$('#salary').onchange = (e) => { W.salaryDay = day(e.target.value); save(); };
$('#file').onchange = async (e) => {
  try { const n = fromFile(JSON.parse(await e.target.files[0].text())); if (!n.cards.length) throw 0; W = n; await save(`Loaded ${n.cards.length} cards.`); draw(); } catch (err) { say('That file has no cards Valyou knows.', true); }
  e.target.value = '';
};
chrome.storage.local.get(['wallet', 'fromApp']).then((s) => {
  if (s.fromApp) { const b = $('#fromapp'); b.hidden = false; b.textContent = `Use the ${s.fromApp.cards.length} cards from the Valyou app`; b.onclick = async () => { W = fromFile(s.fromApp); await save('Copied from the Valyou app.'); draw(); }; }
  if (s.wallet) W = { used: {}, ...s.wallet }; else if (s.fromApp) W = fromFile(s.fromApp);
  draw();
});
