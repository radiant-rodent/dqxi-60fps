// node tools/check.mjs <translation .zip>   does the mod fit this package?
import fs from 'node:fs';
import { fitPackage } from './fit.mjs';

const here = (p) => new URL(`../${p}`, import.meta.url);
if (!process.argv[2]) {
  console.error('usage: node tools/check.mjs <World Tree Translation .zip>');
  process.exit(2);
}
const r = fitPackage(fs.readFileSync(here('patch/code.ips')), fs.readFileSync(process.argv[2]), JSON.parse(fs.readFileSync(here('patch/needs.json'))));
console.log({ fits: 'It fits.', look: 'Somebody has to look at it:', clash: 'It does not fit:' }[r.state]);
for (const w of r.why) console.log(`- ${w}`);
for (const a of r.accept) console.log(`  If that is harmless, add "${a.code}" to the "ok" list of ${a.at} in patch/needs.json.`);
process.exit(r.state === 'fits' ? 0 : 1);
