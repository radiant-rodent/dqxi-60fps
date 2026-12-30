// Does the mod fit a version of the translation? Reads only two patch files, the mod's and the translation's:
// no game code is needed.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});

export function crc32(data) {
  let c = 0xffffffff;
  for (const b of data) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

/** One file out of a .zip, or null. Only what the check needs: no writing to the disk, and a limit on the size. */
export function fromZip(zip, name, limit = 32 << 20) {
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a .zip file');
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('the .zip file is damaged');
    const [method, packed, size] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24)];
    const [n, extra, comment, head] = [zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    if (zip.toString('utf8', at + 46, at + 46 + n) === name) {
      if (size > limit) throw new Error(`${name} is too big`);
      const from = head + 30 + zip.readUInt16LE(head + 26) + zip.readUInt16LE(head + 28);
      const raw = zip.subarray(from, from + packed);
      if (method === 0) return Buffer.from(raw);
      if (method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: limit });
      throw new Error(`${name} is packed in an unknown way`);
    }
    at += 46 + n + extra + comment;
  }
  return null;
}

/** The places a .ips patch writes to, as [start, end). */
export function ipsPlaces(ips) {
  if (ips.toString('latin1', 0, 5) !== 'PATCH' || ips.toString('latin1', ips.length - 3) !== 'EOF') throw new Error('not an .ips file');
  const out = [];
  for (let at = 5; at < ips.length - 3; ) {
    const start = ips.readUIntBE(at, 3), n = ips.readUInt16BE(at + 3);
    if (n === 0) throw new Error('this kind of .ips record is not supported');
    out.push([start, start + n]);
    at += 5 + n;
  }
  return out;
}

/**
 * Follows a .bps patch without the file it is for. For every byte of the result: the place in the original it is
 * copied from (>= 0), or a new byte b as -(b + 1). A byte the patch leaves alone is copied from its own place.
 */
export function followBps(bps) {
  if (bps.toString('latin1', 0, 4) !== 'BPS1') throw new Error('not a .bps file');
  if (crc32(bps.subarray(0, -4)) !== bps.readUInt32LE(bps.length - 4)) throw new Error('the .bps file is damaged');
  let at = 4;
  const stop = bps.length - 12;
  const num = () => {
    for (let v = 0, s = 1; ; ) {
      if (at >= stop) throw new Error('the .bps file ends too early');
      const x = bps[at++];
      v += (x & 0x7f) * s;
      if (x & 0x80) return v;
      s *= 128;
      v += s;
    }
  };
  const from = num(), to = num(), meta = num();
  if (from > 1 << 26 || to > 1 << 26) throw new Error('the .bps file is for something else');
  at += meta;
  const result = new Int32Array(to);
  let out = 0, src = 0, tgt = 0;
  while (at < stop) {
    const v = num(), kind = v % 4, n = Math.floor(v / 4) + 1;
    if (out + n > to) throw new Error('the .bps file writes too much');
    if (kind === 0) for (let i = 0; i < n; i++, out++) result[out] = out;
    else if (kind === 1) for (let i = 0; i < n; i++) result[out++] = -bps[at++] - 1;
    else {
      const o = num(), by = (o & 1 ? -1 : 1) * Math.floor(o / 2);
      if (kind === 2) {
        src += by;
        if (src < 0 || src + n > from) throw new Error('the .bps file reads outside of the original');
        for (let i = 0; i < n; i++) result[out++] = src++;
      } else {
        tgt += by;
        if (tgt < 0 || tgt >= out) throw new Error('the .bps file reads outside of the result');
        for (let i = 0; i < n; i++) result[out++] = result[tgt++];
      }
    }
  }
  if (out !== to) throw new Error('the .bps file ends too early');
  return { from, to, crc: hex(bps.readUInt32LE(bps.length - 12), 8), result };
}

const hex = (v, n) => v.toString(16).toUpperCase().padStart(n, '0');

/** What was changed in [start, end), as one short code; null when nothing was. */
function changes(result, start, end) {
  const h = crypto.createHash('sha256');
  let any = false;
  for (let i = start; i < end; i++)
    if (result[i] !== i) {
      any = true;
      h.update(`${i}:${result[i]};`);
    }
  return any ? h.digest('hex').slice(0, 16) : null;
}

/**
 * `state`: "fits", "look" (somebody has to look at it) or "clash". `why`: one line per reason. `accept`: the codes to
 * put into needs.json when the changes turn out to be harmless.
 */
export function fit(ips, bps, needs) {
  const base = Number(needs.base), at = (i) => `0x${hex(i + base, 6)}`;
  const t = followBps(bps), why = [], accept = [];
  if (t.from !== needs.game.code_size || t.crc !== needs.game.code_crc32)
    return { state: 'clash', why: ['The translation was made for another version of the game than this mod.'], accept };
  if (t.to < t.from) return { state: 'clash', why: ['The translation makes the game code shorter.'], accept };
  for (const [start, end] of ipsPlaces(ips)) {
    let n = 0, first = -1;
    for (let i = start; i < end; i++) if (t.result[i] !== i && (n++, first < 0)) first = i;
    if (n) why.push(`Both change the same place: ${at(start)} to ${at(end - 1)} (${n} of ${end - start} bytes, first at ${at(first)}).`);
  }
  if (why.length) return { state: 'clash', why, accept };
  for (const w of needs.watch) {
    const start = Number(w.at) - base, code = changes(t.result, start, start + w.size);
    if (!code || w.ok.includes(code)) continue;
    why.push(`The translation changed a function the mod relies on: ${w.name} at ${w.at}.`);
    accept.push({ at: w.at, name: w.name, code });
  }
  return { state: why.length ? 'look' : 'fits', why, accept };
}

/** The same for the translation's .zip package. */
export function fitPackage(ips, zip, needs) {
  const info = fromZip(zip, 'patch.json');
  const doc = info ? JSON.parse(info.toString('utf8')) : null;
  if (doc?.title_id && doc.title_id !== needs.game.title_id) return { state: 'look', why: ['The package is for another game.'], accept: [] };
  if (doc?.update_version && doc.update_version !== 'none') return { state: 'look', why: ['The translation now needs an update of the game.'], accept: [] };
  const bps = fromZip(zip, 'code.bps');
  if (!bps) return { state: 'look', why: ['The package has no code.bps, so it cannot be checked.'], accept: [] };
  return fit(ips, bps, needs);
}
