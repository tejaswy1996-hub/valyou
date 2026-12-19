// Seed the usage ledger from parsed statement rows, so caps used this cycle and spend
// towards milestones come from what actually happened rather than assumptions.

import type { Catalogue, Rail, TxnInput, Usage, Wallet } from './types.js';
import { emptyUsage, pickCard, recordPayment } from './engine.js';

export interface StatementRow {
  /** Card id ('card' is accepted too, the parsed-statement format). */
  cardId?: string;
  card?: string;
  /** ISO date. */
  date: string;
  amountInr?: number;
  amount?: number;
  kind: 'purchase' | 'refund' | 'fee' | 'reversed' | string;
  rail?: Rail;
  /** UPI app the payment went through, e.g. 'POP app'. */
  upiApp?: string;
  /** What the merchant was (merchant, channel, categories ...). */
  input?: Partial<TxnInput>;
  inp?: Partial<TxnInput>;
  payer?: string;
}

export interface StatementIngest {
  usage: Usage;
  used: number;
  skipped: { row: StatementRow; why: string }[];
}

/** Replays statement purchases through the engine on the card and rail actually used. */
export function usageFromStatements(
  rows: StatementRow[],
  wallet: Wallet,
  catalogue: Catalogue,
  opts: { usage?: Usage; payer?: string } = {},
): StatementIngest {
  let usage = opts.usage ?? emptyUsage();
  const skipped: StatementIngest['skipped'] = [];
  let used = 0;
  for (const row of rows) {
    const cardId = row.cardId ?? row.card;
    const amount = row.amountInr ?? row.amount ?? 0;
    if (row.kind !== 'purchase') continue;
    if (opts.payer && row.payer && row.payer !== opts.payer) {
      skipped.push({ row, why: `spent by ${row.payer}` });
      continue;
    }
    const wc = wallet.cards.find((c) => c.card_id === cardId);
    if (!wc || !(amount > 0)) {
      skipped.push({ row, why: wc ? 'no amount' : 'card not in wallet' });
      continue;
    }
    const inp = { ...(row.inp ?? {}), ...(row.input ?? {}) };
    const rail = row.rail ?? 'card';
    try {
      const r = pickCard(
        {
          ...inp,
          amountInr: amount,
          date: row.date,
          accepts: rail === 'card' ? { card: true, upi: false } : { card: false, upi: true },
        },
        { cards: [wc], bankUpi: false },
        catalogue,
        usage,
      );
      const opt = r.options.find((o) => o.rail === rail && (o.upiApp ?? undefined) === (row.upiApp ?? undefined)) ?? r.options.find((o) => o.rail === rail);
      if (!opt) {
        skipped.push({ row, why: `no ${rail} option for this card` });
        continue;
      }
      usage = recordPayment(usage, opt, 'statement');
      used += 1;
    } catch (e) {
      skipped.push({ row, why: (e as Error).message });
    }
  }
  return { usage, used, skipped };
}
