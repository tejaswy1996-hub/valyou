import type { Wallet, WalletCard } from './types.js';

type WalletJsonCard = { card_id: string; variant?: string } & Partial<Omit<WalletCard, 'card_id' | 'variant'>>;

/** Build a Wallet from a wallet file. Extra card fields (statementDay, dueDay, capOverrides ...) pass through. */
export function walletFromJson(json: { cards: WalletJsonCard[]; upiApps?: string[]; bankUpi?: boolean }): Wallet {
  const keep: (keyof WalletCard)[] = [
    'networks', 'cycleStartDay', 'cardYearStartMonth', 'choices', 'top2Categories', 'pointValueInr', 'nickname',
    'statementDay', 'dueDay', 'graceDays', 'capOverrides', 'redeemVia', 'pointsBalance', 'cashbackBalanceInr', 'holder',
  ];
  return {
    cards: json.cards.map((c) => {
      const wc: WalletCard = { card_id: c.card_id, variant: c.variant };
      for (const k of keep) if (c[k as keyof WalletJsonCard] !== undefined) (wc as unknown as Record<string, unknown>)[k] = c[k as keyof WalletJsonCard];
      return wc;
    }),
    ...(json.upiApps ? { upiApps: json.upiApps } : {}),
    ...(json.bankUpi != null ? { bankUpi: json.bankUpi } : {}),
  };
}
