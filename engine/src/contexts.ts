// A short list of "where are you paying" choices for the UI, separate from "how"
// (the engine picks card vs UPI itself). Tap and swipe are the same to banks (POS),
// so they are one choice.

import type { TxnInput } from './types.js';

export interface QuickContext {
  id: string;
  label: string;
  /** Icon key for the UI. */
  icon: string;
  input: Partial<TxnInput>;
}

export const QUICK_CONTEXTS: QuickContext[] = [
  { id: 'online', label: 'Online shopping', icon: 'cart', input: { channel: 'online' } },
  { id: 'shop_qr', label: 'Shop QR (UPI)', icon: 'qr', input: { channel: 'in_store', accepts: { card: false, upi: true } } },
  { id: 'shop_card', label: 'Card at a shop (tap or swipe)', icon: 'card', input: { channel: 'in_store', accepts: { card: true, upi: false } } },
  { id: 'bills', label: 'Electricity / mobile bill', icon: 'bolt', input: { merchant: 'electricity' } },
  { id: 'insurance', label: 'Insurance premium', icon: 'shield', input: { merchant: 'insurance' } },
  { id: 'fuel', label: 'Fuel', icon: 'fuel', input: { merchant: 'petrol pump' } },
  { id: 'travel', label: 'Flights / hotels', icon: 'plane', input: { channel: 'online', categories: ['travel'] } },
  { id: 'rent', label: 'Rent / school fees', icon: 'home', input: { merchant: 'rent' } },
  { id: 'foreign', label: 'Foreign website or subscription', icon: 'globe', input: { channel: 'online', international: true } },
  { id: 'person', label: 'Pay a person', icon: 'person', input: { channel: 'p2p' } },
];
