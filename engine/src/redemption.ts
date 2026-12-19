// How reward units turn into rupees. Points are never silently converted: every option
// carries the units earned and a ₹ range per redemption route, and says which route
// its headline value uses. Engine data, not card data; the catalogue's single
// `reward_currency.value_inr` is only the fallback.

import type { CatalogueCard, Confidence, RouteValue, WalletCard } from './types.js';

export interface RouteDef {
  id: string;
  label: string;
  inrPerUnit: [number, number];
  /** Money can leave the card's ecosystem (cash, statement credit, bill payment). */
  cashLike: boolean;
  /** Usable for travel (counts at full value for a travel goal). */
  travel?: boolean;
  confidence: Confidence;
  note?: string;
  /** Short phrase for "≈ ₹X <basis>", e.g. "as statement credit". */
  basis?: string;
}

/** How banks round units per payment (from statements): ICICI drops fractions, Scapia rounds. */
export const UNIT_ROUNDING: Record<string, 'floor' | 'round'> = {
  'icici-sapphiro': 'floor',
  'icici-debit-card': 'floor',
  'federal-scapia': 'round',
};

export const REDEMPTION_ROUTES: Record<string, RouteDef[]> = {
  'sbi-cashback': [
    { id: 'statement',
      basis: 'as statement credit', label: 'Cashback credited to the statement', inrPerUnit: [1, 1], cashLike: true, confidence: 'high' },
  ],
  'icici-sapphiro': [
    {
      id: 'statement',
      basis: 'as statement credit',
      label: 'Statement credit / cash (1 point = ₹0.25)',
      inrPerUnit: [0.25, 0.25],
      cashLike: true,
      confidence: 'high',
    },
    {
      id: 'vouchers',
      basis: 'as vouchers',
      label: 'Vouchers and rewards catalogue',
      inrPerUnit: [0.15, 0.25],
      cashLike: false,
      confidence: 'medium',
      note: 'Catalogue orders carry a ₹99 fee; BookMyShow vouchers ≈ ₹0.20 a point',
    },
    {
      id: 'intermiles',
      basis: 'as InterMiles',
      label: 'InterMiles transfer (1:1)',
      inrPerUnit: [0.25, 0.3],
      cashLike: false,
      travel: true,
      confidence: 'low',
      note: 'Only worth it if you fly on InterMiles partner airlines',
    },
  ],
  'federal-scapia': [
    {
      id: 'scapia_travel',
      basis: 'as Scapia travel',
      label: 'Scapia app travel bookings (5 coins = ₹1)',
      inrPerUnit: [0.2, 0.2],
      cashLike: false,
      travel: true,
      confidence: 'high',
      note: "Can't be taken as cash; only used on flights, hotels, trains, buses and visas booked in the Scapia app",
    },
  ],
  'yes-pop-club': [
    {
      id: 'pop_cashback',
      basis: 'as POP cashback',
      label: 'UPI cashback in the POP app (10 coins = ₹1)',
      inrPerUnit: [0.1, 0.1],
      cashLike: true,
      confidence: 'high',
      note: 'What you use today: coins burn as cashback on POP UPI payments and the cashback can be withdrawn',
    },
    {
      id: 'pop_bills',
      basis: 'as POP bill payments',
      label: 'Bill payments in POP (10 coins = ₹1, up to ₹100 off a bill)',
      inrPerUnit: [0.1, 0.1],
      cashLike: true,
      confidence: 'high',
    },
    { id: 'pop_vouchers',
      basis: 'as POP vouchers', label: 'Brand vouchers in POP (10 coins = ₹1)', inrPerUnit: [0.1, 0.1], cashLike: false, confidence: 'medium' },
    {
      id: 'popshop',
      basis: 'at POPshop value',
      label: 'POPshop products (1 coin = ₹1 off)',
      inrPerUnit: [0.1, 1],
      cashLike: false,
      confidence: 'low',
      note: 'Coins are ₹1 only against POPshop prices, which can be higher than elsewhere. Not cash',
    },
  ],
  'sib-onecard': [
    { id: 'pay_off',
      basis: 'as purchase pay-off', label: 'Pay off a purchase under 2 months old', inrPerUnit: [0.1, 0.1], cashLike: true, confidence: 'medium' },
  ],
  'federal-onecard': [
    { id: 'pay_off',
      basis: 'as purchase pay-off', label: 'Pay off a purchase under 2 months old', inrPerUnit: [0.1, 0.1], cashLike: true, confidence: 'medium' },
  ],
};

// Other cards whose currency works the same way.
for (const id of ['icici-coral', 'icici-rubyx', 'icici-platinum', 'icici-hpcl-super-saver']) REDEMPTION_ROUTES[id] = REDEMPTION_ROUTES['icici-sapphiro'];
REDEMPTION_ROUTES['hdfc-millennia'] = [
  { id: 'statement', basis: 'as statement credit', label: 'Statement credit (1 CashPoint = ₹1, min 500)', inrPerUnit: [1, 1], cashLike: true, confidence: 'high' },
  { id: 'smartbuy', basis: 'on SmartBuy', label: 'SmartBuy travel / airmiles', inrPerUnit: [0.3, 0.3], cashLike: false, travel: true, confidence: 'medium' },
];
REDEMPTION_ROUTES['icici-amazon-pay'] = [
  {
    id: 'amazon_pay_balance',
    basis: 'as Amazon Pay balance',
    label: 'Amazon Pay balance (₹1 each)',
    inrPerUnit: [1, 1],
    cashLike: true,
    confidence: 'high',
    note: 'Spendable on Amazon and Amazon Pay merchants; not withdrawable to a bank',
  },
];
REDEMPTION_ROUTES['hdfc-pixel-play'] = [
  { id: 'payzapp', basis: 'as PayZapp balance', label: 'PayZapp balance (₹1 each)', inrPerUnit: [1, 1], cashLike: true, confidence: 'medium' },
];

/** POP app coins (also earned on bank-account UPI through POP) use POP's routes. */
export const POP_ROUTES_ID = 'yes-pop-club';

export function routesFor(card: Pick<CatalogueCard, 'id' | 'reward_currency' | 'card_type'> | null, wc?: WalletCard): RouteDef[] {
  const known = card ? REDEMPTION_ROUTES[card.id] : REDEMPTION_ROUTES[POP_ROUTES_ID];
  let routes: RouteDef[];
  if (known) routes = known;
  else {
    const rc = card!.reward_currency;
    const v = rc.value_inr ?? 1;
    const isCash = (rc.name ?? '').toLowerCase() === 'cashback';
    routes = [
      {
        id: isCash ? 'statement' : 'catalogue',
        label: isCash ? 'Cashback' : `${rc.name ?? 'Points'} at ₹${v} each${rc.value_note ? ` (${rc.value_note})` : ''}`,
        inrPerUnit: [v, v],
        cashLike: isCash,
        confidence: isCash ? 'high' : 'low',
        note: isCash ? undefined : 'Single value from the card catalogue; redemption options not mapped yet',
      },
    ];
  }
  if (wc?.pointValueInr != null) {
    routes = [
      ...routes,
      { id: 'user', label: `Your own value (₹${wc.pointValueInr} each)`, inrPerUnit: [wc.pointValueInr, wc.pointValueInr], cashLike: false, confidence: 'medium' },
    ];
  }
  return routes;
}

/** Route that values the headline reward: the user's choice, else the user's own value, else the first cash-like route, else the first. */
export function defaultRoute(routes: RouteDef[], wc?: WalletCard): RouteDef {
  return (
    (wc?.redeemVia && routes.find((r) => r.id === wc.redeemVia)) ||
    routes.find((r) => r.id === 'user') ||
    routes.find((r) => r.cashLike) ||
    routes[0]
  );
}

export function routeValues(routes: RouteDef[], units: number, used: RouteDef): RouteValue[] {
  return routes.map((r) => ({
    id: r.id,
    label: r.label,
    inrPerUnit: { low: r.inrPerUnit[0], high: r.inrPerUnit[1] },
    valueInr: { low: round2(units * r.inrPerUnit[0]), high: round2(units * r.inrPerUnit[1]) },
    cashLike: r.cashLike,
    confidence: r.confidence,
    note: r.note,
    used: r.id === used.id,
  }));
}

export function basisText(route: RouteDef): string {
  if (route.basis) return route.basis;
  if (route.id === 'user') return 'at your own value';
  if (route.id === 'catalogue') return `at ₹${route.inrPerUnit[0]} each`;
  return `as ${route.label.split(' (')[0]}`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
