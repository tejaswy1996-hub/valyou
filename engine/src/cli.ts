// Quick manual check: node dist/src/cli.js <amount> <merchant|link> [in_store|online|p2p] [upi-only]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pickCard, walletFromJson, type Catalogue, type TxnInput } from './index.js';

const catalogue = JSON.parse(readFileSync(process.env.VALYOU_CATALOGUE ?? join(process.cwd(), '..', 'catalogue.json'), 'utf8')) as Catalogue;
const wallet = walletFromJson(JSON.parse(readFileSync(process.env.VALYOU_WALLET ?? join(process.cwd(), 'test', 'fixtures', 'wallet.json'), 'utf8')));
const [amount, target, channel, mode] = process.argv.slice(2);
const input: TxnInput = { amountInr: Number(amount) };
if (target && /[./]/.test(target) && !/\s/.test(target) && target.includes('.')) input.link = target;
else if (target) input.merchant = target;
if (channel) input.channel = channel as TxnInput['channel'];
if (mode === 'upi-only') input.accepts = { card: false, upi: true };
const r = pickCard(input, wallet, catalogue);
console.log(r.summary);
for (const o of r.options) console.log(`  ${o.netInr.toFixed(2).padStart(9)}  ${o.confidence.padEnd(6)} ${o.reason}`);
for (const n of r.txn.notes) console.log(`  note: ${n}`);
