import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { walletFromJson, type Catalogue, type Wallet } from '../src/index.js';

// dist/test/helpers.js → engine/ → repo root (catalogue.json), engine/test/fixtures (wallet)
const engineRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const catalogueFile = process.env.VALYOU_CATALOGUE ?? join(engineRoot, '..', 'catalogue.json');
const walletFile = process.env.VALYOU_WALLET ?? join(engineRoot, 'test', 'fixtures', 'wallet.json');

export const catalogue = JSON.parse(readFileSync(catalogueFile, 'utf8')) as Catalogue;
export const walletJson = JSON.parse(readFileSync(walletFile, 'utf8'));
export const wallet: Wallet = walletFromJson(walletJson);
export const DATE = '2026-12-13T10:00:00+05:30';

/** The same wallet with the billing days from the owner's worked example (Dec 2026). */
export const DATES: Record<string, { statementDay: number; dueDay: number }> = {
  'federal-scapia': { statementDay: 25, dueDay: 13 },
  'icici-sapphiro': { statementDay: 11, dueDay: 29 },
  'yes-pop-club': { statementDay: 15, dueDay: 3 },
  'sbi-cashback': { statementDay: 3, dueDay: 21 },
};
export const datedWallet: Wallet = { ...wallet, cards: wallet.cards.map((c) => ({ ...c, ...(DATES[c.card_id] ?? {}) })) };
