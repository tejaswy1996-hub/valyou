// ---------- Catalogue (shape of valyou-card-catalogue.json, read-only) ----------

export type Confidence = 'high' | 'medium' | 'low';
export type CapUnit = 'inr' | 'points' | 'spend_inr';
export type Period =
  | 'statement_cycle'
  | 'calendar_month'
  | 'statement_quarter'
  | 'calendar_quarter'
  | 'card_year';

export interface CatalogueRule {
  rule_id: string;
  label?: string;
  applies_to: { type: string; values?: string[]; networks?: string[] };
  stacks?: boolean;
  rate: { kind: 'percent' | 'points'; value: number | null; per_inr?: number; effective_pct: number | null };
  cap?: { amount: number | string; unit: CapUnit | string; period: Period; shared_with?: string; group?: string };
  min_txn_inr?: number;
  conditions?: string;
  confidence: Confidence;
  flag?: string;
}

export interface CatalogueCard {
  id: string;
  bank: string;
  card_name: string;
  aliases?: string[];
  networks: string[];
  card_type?: 'cashback' | 'points' | 'cobrand_points' | 'debit';
  status: string;
  fees: Record<string, unknown>;
  reward_currency: { name?: string; value_inr?: number; value_note?: string };
  rules: CatalogueRule[];
  exclusions?: { category: string; mcc?: string[] }[];
  milestones?: { spend_inr: number; period: Period; benefit: string }[];
  notes?: string[];
  flags?: string[];
  verification_level: 'official' | 'official_partial' | 'secondary';
  last_verified: string;
}

export interface Catalogue {
  catalogue_version: string;
  generated?: string;
  cards: CatalogueCard[];
  payment_rails?: { rail: string; routing: string }[];
}

// ---------- Wallet ----------

export interface WalletCard {
  card_id: string;
  /** Free text from the wallet file, e.g. "Visa + RuPay". Used when `networks` is not given. */
  variant?: string;
  /** Networks the user actually holds for this card. */
  networks?: string[];
  /** Day of month (1-28) a new statement cycle starts. Default 1. */
  cycleStartDay?: number;
  /** Month (1-12) the card year starts, for annual milestones. Default 1. */
  cardYearStartMonth?: number;
  /** Selections for user_choice rules, e.g. ["Amazon"] or ["BookMyShow+Zomato"]. */
  choices?: string[];
  /** For dynamic_top2 cards: categories the user expects to be the month's top 2. */
  top2Categories?: string[];
  /** Override ₹ value of one reward unit (e.g. Scapia coins are worth less if you don't travel). */
  pointValueInr?: number;
  nickname?: string;
  /** Day of month (1-31) the statement is generated. Sets the cycle (cycle starts the day after). */
  statementDay?: number;
  /** Day of month the bill is due (the first such day after the statement date). */
  dueDay?: number;
  /** Days from statement to due date, used when dueDay is not known. Default 20. */
  graceDays?: number;
  /**
   * User corrections to caps, in the cap's own unit, per period.
   * Keys: a rule id ('sbi-cashback#1'), 'overall' (card-wide cap) or 'group:<name>'.
   */
  capOverrides?: Record<string, number>;
  /** Redemption route id the user actually uses (see REDEMPTION_ROUTES), e.g. 'statement', 'popshop'. */
  redeemVia?: string;
  /** Points/coins balance today, as seen in the bank or partner app. */
  pointsBalance?: number;
  /** Cash-like balance waiting in a partner app, e.g. POP cashback ₹442.03. */
  cashbackBalanceInr?: number;
  /** Who holds the card, free text. */
  holder?: string;
}

export interface Wallet {
  cards: WalletCard[];
  /** Whether the user can pay by UPI from a bank account. Default true. */
  bankUpi?: boolean;
  /** UPI / payment apps the user has, e.g. ['gpay', 'pop', 'phonepe', 'cred']. */
  upiApps?: string[];
}

// ---------- Profile (optional, per user) ----------

export interface Goal {
  kind: 'travel' | 'save_cash';
  label: string;
  /** ISO date the goal happens, e.g. the trip start. */
  date?: string;
  international?: boolean;
  /** Card to accumulate on. Default: any card with a travel redemption route. */
  cardId?: string;
  /**
   * Extra weight (%) on points that go to the goal, for people who would rather pile them on one card
   * than collect small cashbacks. Default 0: goal points count at their travel value, nothing more.
   */
  boostPct?: number;
  /** What the goal costs, to show how much of it the points cover. */
  budgetInr?: number;
}

export interface KnownBill {
  label: string;
  cardId?: string;
  amountInr: number;
  /** ISO date. */
  dueDate: string;
}

export interface Profile {
  /** What the user cares about most (a setting). Picks the default lens when PickOptions.strategy is not given. */
  preference?: Strategy;
  /** Day of month salary is credited (1-31). */
  salaryDay?: number;
  goal?: Goal;
  /** Annual % the money earns while it sits with you (savings/FD). If set, interest-free days get a ₹ value. */
  floatRatePct?: number;
  /** Bills already owed, so the engine can say which salary they and this payment land on. */
  knownBills?: KnownBill[];
}

// ---------- Usage ledger (persist this in the app) ----------

export interface Usage {
  /** key `cap|<capId>|<periodKey>` → amount used, in the cap's unit */
  caps: Record<string, number>;
  /** key `spend|<cardId>|<period>|<periodKey>` → ₹ spent on the card */
  spend: Record<string, number>;
  /** Where a key's value came from: 'statement', 'user' or 'app' (recorded by recordPayment). */
  sources?: Record<string, 'statement' | 'user' | 'app'>;
}

// ---------- Transaction input ----------

export type Channel = 'online' | 'in_store' | 'p2p';
export type Rail = 'card' | 'rupay_upi' | 'bank_upi';

export interface TxnInput {
  amountInr: number;
  /** Merchant name or id, e.g. "Amazon", "swiggy". */
  merchant?: string;
  /** Checkout URL. Sets merchant/categories/channel when known. */
  link?: string;
  channel?: Channel;
  /** What the checkout or shop accepts. Defaults: online and in_store take card and UPI; p2p takes UPI only. */
  accepts?: { card?: boolean; upi?: boolean };
  /** Canonical categories, e.g. ["utilities"], ["fuel"], ["travel"]. Added to the merchant's own. */
  categories?: string[];
  mcc?: string;
  /** Charged in a foreign currency. */
  international?: boolean;
  /** Booking platform or app the payment is made inside, e.g. "Scapia app", "HDFC SmartBuy". */
  via?: string;
  /** ISO date of payment (today / tomorrow / a picked date). Default: now. */
  date?: string;
  /** Free text the user shared or pasted (share-sheet text, notification, "26754 LIC"). Fills amount-less fields it can. */
  text?: string;
}

export interface ResolvedTxn {
  amountInr: number;
  merchantId?: string;
  merchantName?: string;
  channel: Channel;
  accepts: { card: boolean; upi: boolean };
  categories: string[];
  mcc?: string;
  international: boolean;
  via?: string;
  date: Date;
  /** If set, only these cards can pay here (e.g. the Scapia app only takes the Scapia card). */
  onlyCards?: string[];
  /** Foreign merchant that bills in rupees: cards add a DCC / cross-border fee. */
  dcc: boolean;
  notes: string[];
}

// ---------- Output ----------

export interface LedgerCharge {
  key: string;
  amount: number;
}

export interface Option {
  cardId: string | null;
  cardName: string;
  network?: string;
  rail: Rail;
  upiApp?: string;
  /** Short display name, e.g. "Scapia RuPay on UPI (POP app)". */
  label: string;
  rewardInr: number;
  costInr: number;
  netInr: number;
  /** netInr as a % of the amount. */
  netPct: number;
  ruleIds: string[];
  confidence: Confidence;
  /** One-line reason in rupees. */
  reason: string;
  warnings: string[];
  /** Cap left after this payment, if a cap applies. */
  capLeft?: { amount: number; unit: CapUnit; period: Period; inr: number };
  /** Apply with recordPayment() once the user pays with this option. */
  ledger: LedgerCharge[];
  isCredit: boolean;

  // ----- Added in engine 0.2 (see README "Output shape") -----
  /** Pure cash part of the reward (statement cashback), ₹. */
  cashInr: number;
  /** Points part; null for cashback cards. valueInr uses the route in `valueBasis`; cashValueInr is null when the points can't become cash. */
  points: { amount: number; currency: string; valueInr: number; cashValueInr: number | null } | null;
  /** Cash + cash-like value only (what ranks bestBy.cash). */
  cashNetInr: number;
  /** How rewardInr was valued, e.g. "as statement credit", "as Scapia travel". */
  valueBasis: string;
  /** Every redemption route for this reward, with a ₹ range. */
  routes: RouteValue[];
  /** Lowest and highest ₹ value across redemption routes, minus fees (show this range, not one number). */
  valueRangeInr: { low: number; high: number };
  /** Interest-free days for this pay date (0 for debit / UPI from bank). */
  freeDays: number;
  /** ISO dates. Same as the pay date for debit / bank UPI. */
  statementDate: string;
  dueDate: string;
  timeline: Timeline;
  forexFeeInr: number;
  dccFeeInr: number;
  /** Milestones this payment crosses or brings close, nearest first. */
  milestones: MilestoneHit[];
  /** Nearest milestone in the UI's short shape. */
  milestone: { label: string; spendInr: number; progressInr: number; unlocksText: string } | null;
  /** Merchant perks that apply (e.g. BookMyShow buy-one-get-one) or that this card could unlock. */
  perks: string[];
  /** Assumptions behind this option's numbers, each editable. */
  assumptions: Assumption[];
  /** Value for the goal lens (only differs from netInr when a goal is set). */
  goalValueInr: number;
  /** Coupons in the user's coupon wallet that work with this way of paying. */
  couponIds: string[];
}

export interface RouteValue {
  id: string;
  label: string;
  inrPerUnit: { low: number; high: number };
  valueInr: { low: number; high: number };
  /** True when the money can leave the card's ecosystem (cash, statement credit, bill payment). */
  cashLike: boolean;
  confidence: Confidence;
  note?: string;
  /** The route rewardInr was valued at. */
  used: boolean;
}

export interface Timeline {
  payDate: string;
  statementDate: string;
  dueDate: string;
  freeDays: number;
  /** False when statement/due days are engine defaults, not the user's. */
  known: boolean;
  /** Salary credit the bill will most likely be paid from (the last salary on or before the due date). */
  salaryDate?: string;
  /** Salaries credited after paying and on or before the due date. */
  salariesBeforeDue?: number;
  /** Known bills already landing on that same salary, ₹. */
  salaryLoadInr?: number;
  /** ₹ the money earns while you keep it (only with profile.floatRatePct). */
  floatValueInr?: number;
}

export interface MilestoneHit {
  id: string;
  cardId: string;
  label: string;
  kind: 'points' | 'lounge' | 'offer' | 'fee_waiver' | 'golf' | 'other';
  thresholdInr: number;
  period: Period;
  spentBeforeInr: number;
  spentAfterInr: number;
  remainingAfterInr: number;
  crossesNow: boolean;
  /** When the benefit becomes usable: 'now' or 'next_period'. */
  unlocks: 'now' | 'next_period';
  unlocksText: string;
  benefitValueInr?: number;
  confidence: Confidence;
}

export interface Assumption {
  id: string;
  cardId?: string;
  kind: 'cap' | 'cap_used' | 'statement_day' | 'due_day' | 'redemption' | 'dcc' | 'forex' | 'variant' | 'milestone_spend' | 'rate' | 'other';
  label: string;
  value: number | string | null;
  unit?: string;
  /** catalogue (card terms), statement (your statements), user (you set it), engine (a default). */
  source: 'catalogue' | 'statement' | 'user' | 'engine' | 'app';
  confidence: Confidence;
  editable: boolean;
  /** How to correct it: which wallet/usage field to set. */
  fix?: string;
}

export interface PickResult {
  txn: ResolvedTxn;
  pick: Option;
  runnerUp?: Option & { gapInr: number; close: boolean };
  /** All options, best first. */
  options: Option[];
  /** One line for the UI: pick reason, plus runner-up when it is close. */
  summary: string;
  /** Best option under each lens. value = rewards at your redemption route (same as pick unless strategy changes). */
  bestBy: { value: Option; cash: Option; time: Option; goal?: Option };
  /** Best overall, best by card (swipe/online), best by UPI. */
  groups: { best: Option; card?: Option; upi?: Option };
  /** Every assumption across the wallet that this pick depends on. */
  assumptions: Assumption[];
  /** Coupons that apply here, and unscratched reminders. */
  coupons: import('./coupons.js').CouponMatch[];
  /** Which lens chose `pick`. */
  strategy: Strategy;
}

export type Strategy = 'value' | 'cash' | 'time' | 'goal';
