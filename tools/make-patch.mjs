// node tools/make-patch.mjs <translation's code.bin> <code.bin with the mod>   writes patch/code.ips
import fs from 'node:fs';

export function makeIps(a, b) {
  if (a.length !== b.length) throw new Error('the two files have different sizes');
  if (a.length > 1 << 24) throw new Error('too big for an .ips file');
  const out = [Buffer.from('PATCH')];
  for (let i = 0; i < a.length; ) {
    if (a[i] === b[i]) {
      i++;
      continue;
    }
    let start = i, last = i;
    for (; i < a.length && i - last <= 8 && i - start < 0xff00; i++) if (a[i] !== b[i]) last = i;
    if (start === 0x454f46) start--; // these three bytes would read as the end of the file
    const head = Buffer.alloc(5);
    head.writeUIntBE(start, 0, 3);
    head.writeUInt16BE(last + 1 - start, 3);
    out.push(head, b.subarray(start, last + 1));
    i = last + 1;
  }
  return Buffer.concat([...out, Buffer.from('EOF')]);
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/make-patch.mjs')) {
  const [a, b] = process.argv.slice(2);
  if (!b) {
    console.error("usage: node tools/make-patch.mjs <translation's code.bin> <code.bin with the mod>");
    process.exit(2);
  }
  const ips = makeIps(fs.readFileSync(a), fs.readFileSync(b));
  fs.writeFileSync(new URL('../patch/code.ips', import.meta.url), ips);
  console.log(`patch/code.ips: ${ips.length} bytes`);
}
