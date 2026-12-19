// When a payment is billed and due: statement date, due date, interest-free days, and
// which salary the bill lands on. All dates are calendar days in India time.

import type { KnownBill, Profile, Timeline, WalletCard } from './types.js';

const IST_OFFSET_MS = 5.5 * 3600 * 1000;
const DAY = 86400000;

export interface Ymd {
  y: number;
  m: number; // 1-12
  d: number;
}

export function istYmd(date: Date): Ymd {
  const t = new Date(date.getTime() + IST_OFFSET_MS);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

const pad = (n: number) => String(n).padStart(2, '0');
export const iso = (a: Ymd) => `${a.y}-${pad(a.m)}-${pad(a.d)}`;
const serial = (a: Ymd) => Date.UTC(a.y, a.m - 1, a.d) / DAY;
export const daysBetween = (a: Ymd, b: Ymd) => serial(b) - serial(a);
export function parseIso(s: string): Ymd {
  // Plain dates are India dates; full timestamps are converted to India time.
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? { y: +m[1], m: +m[2], d: +m[3] } : istYmd(new Date(s));
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
/** Day `day` of month y/m, clamped to the month's length (31 → 30 Apr). */
function onDay(y: number, m: number, day: number): Ymd {
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return { y, m, d: Math.min(day, daysInMonth(y, m)) };
}
function addDays(a: Ymd, n: number): Ymd {
  const t = new Date(Date.UTC(a.y, a.m - 1, a.d) + n * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export const DEFAULT_GRACE_DAYS = 20;

/** Statement day used for a card: the user's, else the day before cycleStartDay, else month end. */
export function statementDayOf(wc: WalletCard): { day: number; known: boolean } {
  if (wc.statementDay) return { day: wc.statementDay, known: true };
  if (wc.cycleStartDay && wc.cycleStartDay > 1) return { day: wc.cycleStartDay - 1, known: true };
  return { day: 31, known: false };
}

/** Cycle start day implied by the statement day (for cap and milestone periods). */
export function cycleStartDayOf(wc: WalletCard | undefined): number {
  if (!wc) return 1;
  if (wc.cycleStartDay) return wc.cycleStartDay;
  if (wc.statementDay) return wc.statementDay >= 28 ? 1 : wc.statementDay + 1;
  return 1;
}

/** First statement on or after the pay date (a payment on the statement day goes on that statement). */
export function statementFor(pay: Ymd, statementDay: number): Ymd {
  const thisMonth = onDay(pay.y, pay.m, statementDay);
  return pay.d <= thisMonth.d ? thisMonth : onDay(pay.y, pay.m + 1, statementDay);
}

/** First due day strictly after the statement date. */
export function dueFor(statement: Ymd, wc: WalletCard): Ymd {
  if (wc.dueDay) {
    const same = onDay(statement.y, statement.m, wc.dueDay);
    return same.d > statement.d ? same : onDay(statement.y, statement.m + 1, wc.dueDay);
  }
  return addDays(statement, wc.graceDays ?? DEFAULT_GRACE_DAYS);
}

/** Salary dates after `from` (exclusive) and on or before `to` (inclusive). */
export function salariesBetween(from: Ymd, to: Ymd, salaryDay: number): Ymd[] {
  const out: Ymd[] = [];
  let y = from.y;
  let m = from.m;
  for (let i = 0; i < 24; i++) {
    const s = onDay(y, m, salaryDay);
    if (daysBetween(s, to) < 0) break;
    if (daysBetween(from, s) > 0) out.push(s);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/** Last salary on or before a date. */
export function salaryOnOrBefore(date: Ymd, salaryDay: number): Ymd {
  const s = onDay(date.y, date.m, salaryDay);
  return daysBetween(s, date) >= 0 ? s : date.m === 1 ? onDay(date.y - 1, 12, salaryDay) : onDay(date.y, date.m - 1, salaryDay);
}

function salaryLoad(salary: Ymd, salaryDay: number, bills: KnownBill[] | undefined): number {
  if (!bills?.length) return 0;
  return bills
    .filter((b) => {
      const s = salaryOnOrBefore(parseIso(b.dueDate), salaryDay);
      return iso(s) === iso(salary);
    })
    .reduce((t, b) => t + b.amountInr, 0);
}

export function timelineFor(payDate: Date, amountInr: number, wc: WalletCard | null, isCredit: boolean, profile?: Profile): Timeline {
  const pay = istYmd(payDate);
  let statement = pay;
  let due = pay;
  let known = true;
  if (wc && isCredit) {
    const sd = statementDayOf(wc);
    statement = statementFor(pay, sd.day);
    due = dueFor(statement, wc);
    known = sd.known && (wc.dueDay != null || wc.graceDays != null);
  }
  const freeDays = daysBetween(pay, due);
  const t: Timeline = { payDate: iso(pay), statementDate: iso(statement), dueDate: iso(due), freeDays, known };
  if (profile?.salaryDay) {
    const salary = salaryOnOrBefore(due, profile.salaryDay);
    t.salaryDate = iso(salary);
    t.salariesBeforeDue = salariesBetween(pay, due, profile.salaryDay).length;
    if (profile.knownBills?.length) t.salaryLoadInr = salaryLoad(salary, profile.salaryDay, profile.knownBills);
  }
  if (profile?.floatRatePct) t.floatValueInr = Math.round(((amountInr * profile.floatRatePct) / 100) * (freeDays / 365) * 100) / 100;
  return t;
}

/** "Bill on 25 Dec, due 13 Jan (25 days). Paid from your 28 Dec salary." */
export function timelineText(t: Timeline): string {
  const f = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return `${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`;
  };
  if (t.freeDays === 0) return 'Leaves your bank account today';
  let s = `Bill on ${f(t.statementDate)}, due ${f(t.dueDate)} (${t.freeDays} days interest-free)`;
  if (t.salaryDate) s += `. Paid from your ${f(t.salaryDate)} salary`;
  if (t.salaryLoadInr) s += `, which already has ₹${Math.round(t.salaryLoadInr).toLocaleString('en-IN')} of bills due`;
  return s;
}
