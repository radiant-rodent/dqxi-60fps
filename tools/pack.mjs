// node tools/pack.mjs   writes the two downloads into out/: one for the emulator, one to add in DQXI Studio
import fs from 'node:fs';
import { crc32, ipsPlaces } from './fit.mjs';

/** A plain .zip; the same files always give the same bytes. */
export function makeZip(files) {
  const heads = [], body = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x21, 12); // 1980-01-01
    h.writeUInt32LE(crc32(data), 14);
    h.writeUInt32LE(data.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    h.copy(c, 6, 4, 28);
    c.writeUInt32LE(at, 42);
    heads.push(c, n);
    body.push(h, n, data);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(heads), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...body, dir, end]);
}

const here = (p) => new URL(`../${p}`, import.meta.url);
export const playerZip = () =>
  makeZip([['exefs/code.ips', fs.readFileSync(here('patch/code.ips'))], ['README.txt', Buffer.from(fs.readFileSync(here('patch/README.txt'), 'utf8').replace(/\r?\n/g, '\r\n'))]]);

/** The same patch as a mod for DQXI Studio. It leaves out what was there before: that would be the game's code. */
export function studioZip() {
  const ips = fs.readFileSync(here('patch/code.ips')), needs = JSON.parse(fs.readFileSync(here('patch/needs.json')));
  let at = 5;
  const edits = ipsPlaces(ips).map(([start, end]) => {
    const now = ips.toString('hex', at + 5, at + 5 + end - start);
    at += 5 + end - start;
    const inside = needs.watch.find((w) => start >= w.at - needs.base && start < w.at - needs.base + w.size);
    return { at: `0x${start.toString(16).toUpperCase()}`, what: `function ${inside.name.split(' (')[0]}`, now };
  });
  const info = { author: 'radiant-rodent', description: 'Shows 60 instead of 30 pictures per second. The game itself runs at its normal speed. For World Tree Translation.', made_for: 'wtt', name: '60 FPS', version: needs.version };
  const json = (v) => Buffer.from(`${JSON.stringify(v, null, 2)}\n`);
  return makeZip([['mod.json', json(info)], ['edits/code.bin.json', json({ file: 'code.bin', edits })]]);
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/pack.mjs')) {
  const { version } = JSON.parse(fs.readFileSync(here('patch/needs.json')));
  fs.mkdirSync(here('out'), { recursive: true });
  for (const [name, zip] of [['', playerZip()], ['-DQXI-Studio', studioZip()]]) {
    fs.writeFileSync(here(`out/60-FPS-${version}${name}.zip`), zip);
    console.log(`out/60-FPS-${version}${name}.zip`);
  }
}
