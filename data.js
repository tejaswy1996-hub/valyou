// Valyou display data: card art, bank and app brands, merchant tiles, categories.
// Nothing here is user data. Logos load from Google's public favicon service; a coloured monogram shows if they fail.
window.VD = (() => {
  const fav = (d) => `https://www.google.com/s2/favicons?domain=${d}&sz=128`;

  const BANKS = {
    'HDFC Bank': { short: 'HDFC BANK', color: '#004c8f', domain: 'hdfcbank.com' },
    'SBI Card': { short: 'SBI card', color: '#1f6fd1', domain: 'sbicard.com' },
    'ICICI Bank': { short: 'ICICI Bank', color: '#ae282e', domain: 'icicibank.com' },
    'Axis Bank': { short: 'AXIS BANK', color: '#97144d', domain: 'axisbank.com' },
    'Federal Bank': { short: 'Federal Bank', color: '#1d3f8f', domain: 'federalbank.co.in' },
    'Kotak Mahindra Bank': { short: 'kotak', color: '#ed1c24', domain: 'kotak.com' },
    'IDFC FIRST Bank': { short: 'IDFC FIRST', color: '#9c1d26', domain: 'idfcfirstbank.com' },
    HSBC: { short: 'HSBC', color: '#db0011', domain: 'hsbc.co.in' },
    'American Express': { short: 'AMERICAN EXPRESS', color: '#2e77bc', domain: 'americanexpress.com' },
    'AU Small Finance Bank': { short: 'AU BANK', color: '#6d2077', domain: 'au.bank.in' },
    'YES Bank': { short: 'YES BANK', color: '#0b3a7e', domain: 'yesbank.in' },
    'South Indian Bank': { short: 'SIB', color: '#b5121b', domain: 'southindianbank.com' },
    'Union Bank of India': { short: 'Union Bank', color: '#e31e24', domain: 'unionbankofindia.co.in' },
  };

  // Stylised look-alikes: issuer colours, the card's name and its network. Not the bank's artwork.
  const ART = {
    'sbi-cashback': { bg: 'linear-gradient(135deg,#140f2e 0%,#2d1b5c 50%,#0f8f86 120%)', pat: 'arc', mark: 'CASHBACK' },
    'sbi-simplyclick': { bg: 'linear-gradient(135deg,#0a3d7a,#1a73c9 60%,#59b6ff)', pat: 'grid', mark: 'SimplyCLICK' },
    'sbi-simplysave': { bg: 'linear-gradient(135deg,#0d4f8b,#22a3c9)', pat: 'waves', mark: 'SimplySAVE' },
    'sbi-elite': { bg: 'linear-gradient(135deg,#1c1c1c,#4a3a26 60%,#b48a4a)', pat: 'lines', metal: 1, mark: 'ELITE' },
    'sbi-prime': { bg: 'linear-gradient(135deg,#2a2a2a,#5c5c5c)', pat: 'lines', metal: 1, mark: 'PRIME' },
    'sbi-bpcl': { bg: 'linear-gradient(135deg,#0b4ea2,#f7c600 140%)', pat: 'arc', mark: 'BPCL' },
    'sbi-bpcl-octane': { bg: 'linear-gradient(135deg,#071d3a,#0b4ea2 60%,#f7c600 150%)', pat: 'arc', mark: 'OCTANE' },
    'sbi-irctc-rupay': { bg: 'linear-gradient(135deg,#1b2f6e,#e3582d 130%)', pat: 'lines', mark: 'IRCTC' },
    'sbi-flipkart': { bg: 'linear-gradient(135deg,#2874f0,#0c3fa6 70%,#ffe11b 160%)', pat: 'orbs', mark: 'Flipkart' },
    'hdfc-millennia': { bg: 'linear-gradient(135deg,#0b1736,#173f97 60%,#3b7bff)', pat: 'arc', mark: 'MILLENNIA' },
    'hdfc-regalia-gold': { bg: 'linear-gradient(135deg,#2e2110,#a87a33 55%,#e9c87e)', pat: 'lines', metal: 1, mark: 'REGALIA GOLD' },
    'hdfc-diners-black-metal': { bg: 'linear-gradient(135deg,#050505,#1f1f1f 60%,#3a3a3a)', pat: 'lines', metal: 1, mark: 'DINERS BLACK' },
    'hdfc-infinia-metal': { bg: 'linear-gradient(135deg,#050505,#202024 55%,#45454d)', pat: 'grid', metal: 1, mark: 'INFINIA' },
    'hdfc-swiggy': { bg: 'linear-gradient(135deg,#ff5200,#fc8019 60%,#ffb36b)', pat: 'orbs', mark: 'Swiggy' },
    'hdfc-tata-neu-infinity': { bg: 'linear-gradient(135deg,#1a0b35,#4b2387 60%,#9a5cff)', pat: 'waves', mark: 'Tata Neu' },
    'hdfc-tata-neu-plus': { bg: 'linear-gradient(135deg,#2a1350,#6c3fc4)', pat: 'waves', mark: 'Tata Neu' },
    'hdfc-moneyback-plus': { bg: 'linear-gradient(135deg,#0a3a6b,#1f7ac0)', pat: 'grid', mark: 'MoneyBack+' },
    'hdfc-indianoil': { bg: 'linear-gradient(135deg,#f36c21,#0b2d6b 120%)', pat: 'arc', mark: 'IndianOil' },
    'hdfc-pixel-play': { bg: 'linear-gradient(135deg,#ff3d77,#7a3cff 60%,#00d1ff)', pat: 'orbs', mark: 'PIXEL' },
    'icici-amazon-pay': { bg: 'linear-gradient(135deg,#0f141b,#232f3e 55%,#3b4b60)', pat: 'arc', mark: 'amazon pay' },
    'icici-coral': { bg: 'linear-gradient(135deg,#c8434f,#ff7f6e 60%,#ffb09f)', pat: 'waves', mark: 'Coral' },
    'icici-rubyx': { bg: 'linear-gradient(135deg,#3e0712,#8f1a2f 60%,#c9374f)', pat: 'lines', mark: 'Rubyx' },
    'icici-sapphiro': { bg: 'linear-gradient(135deg,#eef1f5,#b3bcc8 45%,#6d7888)', ink: '#121a26', pat: 'lines', metal: 1, mark: 'Sapphiro' },
    'icici-emeralde-private-metal': { bg: 'linear-gradient(135deg,#04261d,#0c5440 60%,#2f8f6f)', pat: 'lines', metal: 1, mark: 'Emeralde' },
    'icici-platinum': { bg: 'linear-gradient(135deg,#7d8590,#c9ced6)', ink: '#121a26', pat: 'grid', mark: 'Platinum' },
    'icici-hpcl-super-saver': { bg: 'linear-gradient(135deg,#0d3c78,#e2231a 140%)', pat: 'arc', mark: 'HPCL' },
    'icici-makemytrip': { bg: 'linear-gradient(135deg,#0a2a5c,#e8333b 130%)', pat: 'waves', mark: 'makemytrip' },
    'icici-debit-card': { bg: 'linear-gradient(135deg,#7a1b20,#c4363d)', pat: 'grid', mark: 'Debit' },
    'axis-flipkart': { bg: 'linear-gradient(135deg,#0b3ea8,#2874f0 60%,#ffe11b 170%)', pat: 'orbs', mark: 'Flipkart' },
    'axis-ace': { bg: 'linear-gradient(135deg,#08261c,#145c43 55%,#2fa57a)', pat: 'grid', mark: 'ACE' },
    'axis-airtel': { bg: 'linear-gradient(135deg,#8c0a12,#e40000)', pat: 'arc', mark: 'airtel' },
    'axis-neo': { bg: 'linear-gradient(135deg,#1f0b2e,#97144d 70%,#ff4d8d)', pat: 'orbs', mark: 'NEO' },
    'axis-myzone': { bg: 'linear-gradient(135deg,#3b0a24,#97144d)', pat: 'waves', mark: 'MY ZONE' },
    'axis-select': { bg: 'linear-gradient(135deg,#1a1a1a,#5b2238 60%,#97144d)', pat: 'lines', mark: 'SELECT' },
    'axis-magnus': { bg: 'linear-gradient(135deg,#120a0e,#3d1426 60%,#7a2a4a)', pat: 'lines', metal: 1, mark: 'MAGNUS' },
    'axis-atlas': { bg: 'linear-gradient(135deg,#0b2340,#1f5f8b 60%,#6fb3d9)', pat: 'waves', mark: 'ATLAS' },
    'axis-indianoil': { bg: 'linear-gradient(135deg,#97144d,#f36c21 120%)', pat: 'arc', mark: 'IndianOil' },
    'axis-privilege': { bg: 'linear-gradient(135deg,#2a0a1a,#7a1440)', pat: 'lines', mark: 'PRIVILEGE' },
    'federal-scapia': { bg: 'linear-gradient(140deg,#24104a 0%,#6c2390 45%,#ff7a3d 105%)', pat: 'waves', mark: 'scapia' },
    'federal-celesta': { bg: 'linear-gradient(135deg,#0e1f45,#3a5aa8)', pat: 'lines', mark: 'Celesta' },
    'federal-imperio': { bg: 'linear-gradient(135deg,#1a1a1a,#3a3550)', pat: 'lines', mark: 'Imperio' },
    'federal-signet': { bg: 'linear-gradient(135deg,#102a5e,#2a63c9)', pat: 'grid', mark: 'Signet' },
    'federal-valuemax': { bg: 'linear-gradient(135deg,#102a5e,#f7a600 140%)', pat: 'arc', mark: 'ValueMax' },
    'federal-wave': { bg: 'linear-gradient(135deg,#0b3b6b,#19a3c9)', pat: 'waves', mark: 'wave' },
    'federal-onecard': { bg: 'linear-gradient(135deg,#0c0c0e,#2c2c31 60%,#4d4d55)', pat: 'grid', metal: 1, mark: 'one' },
    'federal-paisabazaar-paisaback': { bg: 'linear-gradient(135deg,#0d5bd7,#3ad29f 140%)', pat: 'orbs', mark: 'PaisaBack' },
    'sib-onecard': { bg: 'linear-gradient(135deg,#0c0c0e,#26262b 55%,#4b4b54)', pat: 'grid', metal: 1, mark: 'one' },
    'kotak-league-platinum': { bg: 'linear-gradient(135deg,#6f7780,#c5cbd3)', ink: '#151b24', pat: 'lines', mark: 'League' },
    'kotak-811': { bg: 'linear-gradient(135deg,#c4101c,#ff5a4f)', pat: 'orbs', mark: '811' },
    'kotak-indianoil': { bg: 'linear-gradient(135deg,#ed1c24,#f36c21)', pat: 'arc', mark: 'IndianOil' },
    'idfc-first-millennia': { bg: 'linear-gradient(135deg,#5c0f17,#9c1d26 60%,#e2504a)', pat: 'waves', mark: 'Millennia' },
    'idfc-first-select': { bg: 'linear-gradient(135deg,#2a0a0e,#7a1620)', pat: 'lines', mark: 'Select' },
    'idfc-first-power-plus': { bg: 'linear-gradient(135deg,#9c1d26,#0d3c78 140%)', pat: 'arc', mark: 'Power+' },
    'hsbc-live-plus': { bg: 'linear-gradient(135deg,#1a1a1a,#db0011 140%)', pat: 'grid', mark: 'Live+' },
    'amex-mrcc': { bg: 'linear-gradient(135deg,#a9b1bb,#e7eaee 60%,#c7cdd4)', ink: '#13233a', pat: 'lines', metal: 1, mark: 'MEMBERSHIP REWARDS' },
    'amex-smartearn': { bg: 'linear-gradient(135deg,#1a4f8b,#2e77bc 60%,#6db1ff)', pat: 'lines', mark: 'SmartEarn' },
    'au-lit': { bg: 'linear-gradient(135deg,#2b0d3b,#6d2077 60%,#f37021 140%)', pat: 'orbs', mark: 'LIT' },
    'au-ixigo': { bg: 'linear-gradient(135deg,#ff6a2b,#6d2077 140%)', pat: 'waves', mark: 'ixigo' },
    'yes-pop-club': { bg: 'linear-gradient(135deg,#ff4d1a 0%,#ff8a1a 55%,#ffc21a 110%)', ink: '#1a0b00', pat: 'orbs', mark: 'POP · CLUB' },
    'union-platinum-debit': { bg: 'linear-gradient(135deg,#7a0d12,#e31e24 60%,#2a4f9e 150%)', pat: 'grid', mark: 'Platinum Debit' },
  };

  // UPI and payment apps. bg/ink drive the monogram fallback.
  const APPS = [
    { id: 'gpay', name: 'Google Pay', domain: 'pay.google.com', bg: '#ffffff', ink: '#1a73e8', mono: 'G', pkg: 'com.google.android.apps.nbu.paisa.user' },
    { id: 'phonepe', name: 'PhonePe', domain: 'phonepe.com', bg: '#5f259f', ink: '#fff', mono: 'पे', pkg: 'com.phonepe.app' },
    { id: 'pop', name: 'POP', domain: 'popclub.co.in', bg: '#ff5a1f', ink: '#fff', mono: 'P' },
    { id: 'navi', name: 'Navi', domain: 'navi.com', bg: '#0e3a2f', ink: '#c8f560', mono: 'N', pkg: 'com.naviapp' },
    { id: 'paytm', name: 'Paytm', domain: 'paytm.com', bg: '#00baf2', ink: '#002e6e', mono: 'P', pkg: 'net.one97.paytm' },
    { id: 'cred', name: 'CRED', domain: 'cred.club', bg: '#0b0b0b', ink: '#fff', mono: 'C', pkg: 'com.dreamplug.androidapp' },
    { id: 'amazonpay', name: 'Amazon Pay', domain: 'amazon.in', bg: '#232f3e', ink: '#ff9900', mono: 'a' },
    { id: 'supermoney', name: 'super.money', domain: 'super.money', bg: '#ffe14d', ink: '#111', mono: 's' },
    { id: 'mobikwik', name: 'MobiKwik', domain: 'mobikwik.com', bg: '#1b3d8f', ink: '#fff', mono: 'M' },
    { id: 'bhim', name: 'BHIM', domain: 'bhimupi.org.in', bg: '#ffffff', ink: '#0b5c2b', mono: 'B', pkg: 'in.org.npci.upiapp' },
    { id: 'scapiaapp', name: 'Scapia app', domain: 'scapia.cards', bg: '#2b1055', ink: '#ff8a3d', mono: 'S' },
    { id: 'icicimobile', name: 'iMobile', domain: 'icicibank.com', bg: '#ae282e', ink: '#fff', mono: 'i' },
  ];

  // Why people use an app. Sets the motivation that ranks UPI options.
  const MOTIVES = [
    { id: 'coins', label: 'Coins & points', icon: '🪙' },
    { id: 'cashback', label: 'Cashback', icon: '💸' },
    { id: 'scratch', label: 'Scratch cards', icon: '🎟️' },
    { id: 'easy', label: 'Easy & fast', icon: '⚡' },
    { id: 'card', label: 'Card on UPI', icon: '💳' },
  ];

  // Popular places, picked by logo. `inp` goes to the engine as-is.
  const PLACES = [
    { id: 'amazon', name: 'Amazon', domain: 'amazon.in', bg: '#232f3e', ink: '#ff9900', inp: { merchant: 'Amazon' } },
    { id: 'flipkart', name: 'Flipkart', domain: 'flipkart.com', bg: '#2874f0', ink: '#ffe11b', inp: { merchant: 'Flipkart' } },
    { id: 'swiggy', name: 'Swiggy', domain: 'swiggy.com', bg: '#fc8019', ink: '#fff', inp: { merchant: 'Swiggy' } },
    { id: 'zomato', name: 'Zomato', domain: 'zomato.com', bg: '#e23744', ink: '#fff', inp: { merchant: 'Zomato' } },
    { id: 'myntra', name: 'Myntra', domain: 'myntra.com', bg: '#ff3f6c', ink: '#fff', inp: { merchant: 'Myntra' } },
    { id: 'blinkit', name: 'Blinkit', domain: 'blinkit.com', bg: '#f8cb46', ink: '#0c831f', inp: { merchant: 'Blinkit' } },
    { id: 'bookmyshow', name: 'BookMyShow', domain: 'in.bookmyshow.com', bg: '#f84464', ink: '#fff', inp: { merchant: 'BookMyShow' } },
    { id: 'uber', name: 'Uber', domain: 'uber.com', bg: '#000', ink: '#fff', inp: { merchant: 'Uber' } },
    { id: 'makemytrip', name: 'MakeMyTrip', domain: 'makemytrip.com', bg: '#0a2a5c', ink: '#e8333b', inp: { merchant: 'MakeMyTrip' } },
    { id: 'scapia', name: 'Scapia travel', domain: 'scapia.cards', bg: '#2b1055', ink: '#ff8a3d', inp: { merchant: 'Scapia app' } },
    { id: 'lic', name: 'LIC / insurance', domain: 'licindia.in', bg: '#0b4ea2', ink: '#ffd400', inp: { merchant: 'Insurance premium' } },
    { id: 'airtel', name: 'Airtel', domain: 'airtel.in', bg: '#e40000', ink: '#fff', inp: { merchant: 'Airtel Thanks app' } },
  ];

  // A small set of kinds of payment, for when the shop isn't listed.
  const KINDS = [
    { id: 'online', name: 'Online shop', icon: '🛍️', inp: { channel: 'online' } },
    { id: 'store', name: 'In a shop', icon: '🏪', inp: { channel: 'in_store' }, qrToggle: true },
    { id: 'food', name: 'Restaurant', icon: '🍽️', inp: { channel: 'in_store', categories: ['dining'] }, qrToggle: true },
    { id: 'grocery', name: 'Groceries', icon: '🥦', inp: { channel: 'in_store', categories: ['grocery'] }, qrToggle: true },
    { id: 'bills', name: 'Bills & recharge', icon: '💡', inp: { merchant: 'Electricity bill' } },
    { id: 'fuel', name: 'Fuel', icon: '⛽', inp: { merchant: 'Petrol pump' } },
    { id: 'travel', name: 'Flights & hotels', icon: '✈️', inp: { channel: 'online', categories: ['travel'] } },
    { id: 'abroad', name: 'Foreign / USD', icon: '🌍', inp: { channel: 'online', international: true } },
    { id: 'rent', name: 'Rent & fees', icon: '🏠', inp: { merchant: 'Rent' } },
    { id: 'p2p', name: 'Pay a person', icon: '🤝', inp: { channel: 'p2p' } },
  ];

  // Short links shared from shopping apps, mapped to the shop.
  const SHORT = { 'amzn.in': 'Amazon', 'amzn.to': 'Amazon', 'a.co': 'Amazon', 'amzn.eu': 'Amazon', 'fkrt.it': 'Flipkart', 'fkrt.cc': 'Flipkart', 'dl.flipkart.com': 'Flipkart', 'myntr.it': 'Myntra', 'swiggy.onelink.me': 'Swiggy', 'zoma.to': 'Zomato', 'bmsurl.co': 'BookMyShow', 'ajio.page.link': 'Ajio', 'nykaa.onelink.me': 'Nykaa' };

  // Demo wallet for people trying the app. A common mix, not anyone's real wallet.
  const DEMO = {
    cards: [
      { id: 'hdfc-millennia', networks: ['Visa'], statementDay: 5, dueDay: 25 },
      { id: 'sbi-cashback', networks: ['Visa'], statementDay: 12, dueDay: 2 },
      { id: 'federal-scapia', networks: ['Visa', 'RuPay'], statementDay: 25, dueDay: 13, points: 4200 },
      { id: 'icici-amazon-pay', networks: ['Visa'], statementDay: 18, dueDay: 5 },
      { id: 'yes-pop-club', networks: ['RuPay'], statementDay: 15, dueDay: 3, points: 205 },
    ],
    apps: [
      { id: 'gpay', why: ['scratch', 'easy'] },
      { id: 'phonepe', why: ['easy'] },
      { id: 'pop', why: ['coins', 'card'] },
      { id: 'cred', why: ['coins'] },
    ],
    coupons: [
      { kind: 'scratch', app: 'gpay', count: 6, title: 'Unscratched cards', note: 'Shown: ₹1–30 on merchant payments, ₹1–100 on Zomato' },
      { kind: 'code', merchant: 'Zomato', app: 'gpay', title: '₹75 off on ₹299+', code: 'ZOMGPAY75', value: 75, minInr: 299, expiresIn: 4, terms: 'Once per user. Pay with Google Pay UPI.' },
      { kind: 'code', merchant: 'Myntra', title: 'Flat ₹200 off on ₹1,499', code: 'MYNWELCOME200', value: 200, minInr: 1499, expiresIn: 12, terms: 'New styles only.' },
    ],
    prefs: { salaryDay: 1, motive: 'money' },
  };

  return { fav, BANKS, ART, APPS, MOTIVES, PLACES, KINDS, SHORT, DEMO };
})();
