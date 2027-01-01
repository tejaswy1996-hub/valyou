// A made-up page laid out like an Amazon.in product page. Figures follow a real AC listing from December 2026.
// It is not Amazon's HTML, so passing here does not prove the reader works on the live site.
const SAVES_FULL = [['HDFC Credit Card', 50], ['ICICI Bank Credit Card', 5], ['Amazon Pay ICICI Bank Credit Card', 'AP'], ['SBI Debit Card', 50], ['Indian Bank Credit Card', 3500, 'Save ₹1,000 extra on orders above ₹39,990'], ['Amazon Pay UPI', 'CB5'], ['RBL Bank Credit and Debit Cards', 400], ['BOBCARD', 'UPTO']];
const SAVES_EMI = [['HDFC Credit Card', 750, 299], ['ICICI Bank Credit Card', 5, 299], ['SBI Credit Card', 1125, 289], ['One Card', 0, 199], ['Amazon Pay Later', 0, null], ['Federal Scapia Credit Card - EMI', 1500, null, 'noplan']];
const f = (n, d = 0) => n.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: 2 });

export function offersPanel(price, tab, all = true) {
  const rows = tab === 'full'
    ? SAVES_FULL.slice(0, all ? 99 : 3).map(([n, s, x]) => `<div><div><span class="g">${s === 'UPTO' ? 'Save up to ₹1,000' : 'Save ₹'}${s === 'AP' ? f(price * 0.05, 2) + ' as cashback' : s === 'CB5' ? '5 as cashback' : s === 'UPTO' ? '' : f(s)}</span></div><div>${n}</div><a>Details</a>${x ? `<div>${x}</div><div>4 offers</div>` : ''}</div>`)
    : SAVES_EMI.map(([n, s, fee, np]) => `<div>${s ? `<div><span class="g">Save ₹${f(s)}</span></div>` : ''}<div>${n}</div>${np ? '' : `<div class="btn">₹${f(Math.round((price - s) / 6))} x 6m | No Cost EMI</div><div>Total: ₹${f(price - s)}${fee ? ` | ₹${fee} processing fee by bank` : ''} <a>Details</a></div>`}</div>`);
  return `<button id="x" aria-label="Close">x</button><h4>PAYMENT OFFERS</h4><div class="tabs"><div id="t-full">Full payment<br>Save ₹3,500</div><div id="t-emi">EMI plans<br>Save ₹1,500</div></div><div>Select card at checkout for exact savings</div>${rows.join('')}${tab === 'emi' ? '<div>See all EMI plans</div>' : `<div id="more">See ${all ? 'less' : 'more'}</div>`}`;
}

export function productPage({ price = 31990, coupon = 2000, expires = null, emiFirst = true, panelPrice = price } = {}) {
  const mini = (k, name, off) => `<div class="mini">${k === 'emi' ? `<div>No Cost EMI <span>₹${f(Math.round((price - coupon - off) / 6))} x 6m</span></div>` : `<div>Buy for <span>₹${f(price - coupon - off)}</span></div>`}${coupon ? `<div style="display:flex"><span>Coupon</span><span>-₹${f(coupon)}</span></div>` : ''}<div style="display:flex"><span>${name}</span><span>-₹${f(off)}</span></div></div>`;
  return `<!doctype html><meta charset="utf-8"><title>AC</title><style>body{font:14px Arial;margin:0;padding:20px}#ppd{display:grid;grid-template-columns:1fr 250px;gap:30px;width:1000px}.mini{display:inline-block;border:1px solid #ccc;padding:8px;margin:4px;width:170px}.a-offscreen{position:absolute;left:-9999px}#sheet{position:fixed;right:0;top:0;width:420px;height:100vh;overflow:auto;background:#fff;border:1px solid #999;padding:12px}</style>
<div>Hello, Asha. Account &amp; Lists</div>
<div id="ppd"><div id="centerCol"><h1 id="productTitle">Sample 1.5 Ton 3 Star Split AC</h1>
<div id="corePriceDisplay_desktop_feature_div">${emiFirst ? `<div><span class="a-price priceToPay"><span class="a-offscreen">₹${f(Math.round(price / 6))}</span><span>₹</span><span>${f(Math.round(price / 6))}</span></span> <span>/month (6 months)</span></div><div>with No Cost EMI on your SBI Credit Card <a>All EMI Plans</a></div>` : ''}
<div>-29% <span class="a-price"><span>₹</span><span>${f(price)}</span></span></div><div>M.R.P.: <s>₹45,300</s></div></div>
<h3>Offers</h3>${coupon ? `<div id="cp"><b>Coupon Discount</b> Save ₹${f(coupon)} now. <a>Details</a> <button id="apply">Apply Coupon</button></div>` : ''}
${expires ? `<div>Coupon Expiry Date ${expires}</div>` : ''}
<div><input type="checkbox"> Schedule Split AC Installation (additional accessories chargeable)<br><a>Details</a><br>Price: ₹1,750.00 (5169)</div>
${mini('emi', 'SBI Credit Card', 750)}${mini('emi', 'HDFC Credit Card', 500)}${mini('full', 'HDFC Credit Card', 50)}
<p><a id="all" href="#">See all offers &amp; discounts</a></p>
<ul id="variation_size_name"><li>1.5 Ton 3 Star<br>₹31,990.00</li><li>1.5 Ton 5 Star<br>₹36,990.00</li></ul></div>
<div id="rightCol"><div>With Exchange<br>Up to ₹ 7,000.00 off</div><div>Without Exchange<br>₹ ${f(price, 2)} <s>₹ 45,300.00</s></div><div>Deliver to Asha - Hyderabad 500001</div><select id="quantity"><option>1<option>2</select><div>2 Years Protection for ₹1,999.00</div></div></div>
<h2>Products related to this item</h2><div>Other AC ₹28,490 Save 5% with coupon</div>
<script>
const P=${JSON.stringify({ part: offersPanel(panelPrice, 'full', false), full: offersPanel(panelPrice, 'full'), emi: offersPanel(panelPrice, 'emi') })};
const show=(t)=>{let s=document.querySelector('#sheet')||document.body.appendChild(Object.assign(document.createElement('div'),{id:'sheet'}));s.innerHTML=P[t];s.querySelector('#x').onclick=()=>s.remove();const bk=s.querySelector('.btn');if(bk)bk.onclick=()=>{s.innerHTML='<div>Yes Bank Credit Card</div><div>₹10,301 x 3m | No Cost EMI</div><div>Total: ₹30,903</div>'};const mo=s.querySelector('#more');if(mo)mo.onclick=()=>show('full');s.querySelector('#t-full').onclick=()=>show('full');s.querySelector('#t-emi').onclick=()=>show('emi')};
document.querySelector('#all').onclick=(e)=>{e.preventDefault();show('part')};
const a=document.querySelector('#apply');if(a)a.onclick=()=>{document.querySelector('#cp').textContent='Coupon Discount ₹${f(coupon)} coupon applied'};
</script>`;
}

export const checkoutPage = (total) => `<!doctype html><meta charset="utf-8"><div>Payment method</div><div>Card ending in 1234</div><div>Items: ₹31,990.00</div><div>Coupon savings: -₹2,000.00</div><div>Order Total: ₹${f(total, 2)}</div>`;

export const SAMPLE = {
  cards: [
    { id: 'sbi-cashback', networks: ['Visa'], statementDay: 3, dueDay: 23 },
    { id: 'icici-sapphiro', networks: ['Mastercard'], statementDay: 11, dueDay: 29 },
    { id: 'federal-scapia', networks: ['Visa', 'RuPay'], statementDay: 24, dueDay: 13 },
    { id: 'sib-onecard', networks: ['Visa'], statementDay: null, dueDay: null },
    { id: 'yes-pop-club', networks: ['RuPay'], statementDay: 14, dueDay: 3 },
  ], salaryDay: 28, used: {},
};

export const FILE = {
  creditCards: [...SAMPLE.cards, { id: 'icici-debit-card', statementDay: 5 }], debitCards: [{ id: 'union-platinum-debit' }],
  bankAccounts: [{ id: 'sav', name: 'My savings' }, { id: 'ic', name: 'ICICI Bank savings' }],
  upiApps: [{ id: 'gpay', linked: ['sav', 'yes-pop-club'] }, { id: 'pop', linked: ['sav', 'yes-pop-club', 'sbi-cashback'] }],
};
