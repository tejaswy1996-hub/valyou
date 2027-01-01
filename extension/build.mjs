// Puts the extension together in dist/valyou-extension: its own files plus the engine and catalogue from the repo root.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const out = join(here, 'dist', 'valyou-extension');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['manifest.json', 'background.js', 'reader.js', 'plan.js', 'panel.js', 'bridge.js', 'options.html', 'options.js']) cpSync(join(here, f), join(out, f));
for (const f of ['ve.js', 'icon-192.png', 'icon-512.png']) cpSync(join(root, f), join(out, f));
writeFileSync(join(out, 'catalogue.js'), `globalThis.VALYOU_CATALOGUE=${JSON.stringify(JSON.parse(readFileSync(join(root, 'catalogue.json'), 'utf8')))};\n`);
console.log(out);
