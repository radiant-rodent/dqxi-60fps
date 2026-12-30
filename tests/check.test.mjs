import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import { crc32, fit, fitPackage, followBps, fromZip, ipsPlaces } from '../tools/fit.mjs';
import { makeIps } from '../tools/make-patch.mjs';
import { makeZip, playerZip, studioZip } from '../tools/pack.mjs';
import { readNote, run } from '../tools/watch.mjs';

const ips = fs.readFileSync(new URL('../patch/code.ips', import.meta.url));
const needs = JSON.parse(fs.readFileSync(new URL('../patch/needs.json', import.meta.url)));
const SIZE = needs.game.code_size;
const num = (v) => {
  const out = [];
  for (;;) {
    const x = v % 128;
    v = Math.floor(v / 128);
    if (!v) return Buffer.from([...out, x | 128]);
    out.push(x);
    v--;
  }
};
/** A .bps that leaves the game alone except for new bytes at these addresses. */
function bps(changes, { crc = needs.game.code_crc32, size = SIZE } = {}) {
  const parts = [Buffer.from('BPS1'), num(size), num(size), num(0)];
  let at = 0;
  for (const [address, n] of [...changes].sort((a, b) => a[0] - b[0])) {
    const start = address - 0x100000;
    if (start > at) parts.push(num((start - at - 1) * 4));
    parts.push(num((n - 1) * 4 + 1), Buffer.alloc(n, 7));
    at = start + n;
  }
  parts.push(num((size - at - 1) * 4));
  const end = Buffer.alloc(8);
  end.writeUInt32LE(parseInt(crc, 16), 0);
  const all = Buffer.concat([...parts, end]), sum = Buffer.alloc(4);
  sum.writeUInt32LE(crc32(all));
  return Buffer.concat([all, sum]);
}
const pkg = (changes, info = {}, o) =>
  makeZip([['patch.json', Buffer.from(JSON.stringify({ title_id: needs.game.title_id, update_version: 'none', ...info }))], ['code.bps', bps(changes, o)]]);

test('a translation that stays away from the mod fits', () => {
  assert.equal(fit(ips, bps([[0x200000, 40]]), needs).state, 'fits');
  assert.equal(fitPackage(ips, pkg([[0x101b73, 1], [0x101b74 + 3192, 4]]), needs).state, 'fits', 'right before and after a watched function');
});

test('one changed byte in any place of the mod is a clash', () => {
  for (const [start, end] of ipsPlaces(ips))
    for (const at of [start, end - 1]) assert.equal(fit(ips, bps([[at + 0x100000, 1]]), needs).state, 'clash');
});

test('one changed byte in a watched function has to be looked at, until its code is accepted', () => {
  const places = ipsPlaces(ips), mine = (i) => places.some(([a, b]) => i >= a && i < b);
  for (const w of needs.watch) {
    let at = Number(w.at) + w.size - 1;
    while (at >= Number(w.at) && mine(at - 0x100000)) at--;
    const r = fit(ips, bps([[at, 1]]), needs);
    assert.equal(r.state, 'look', w.name);
    const ok = structuredClone(needs);
    ok.watch.find((x) => x.at === r.accept[0].at).ok.push(r.accept[0].code);
    assert.equal(fit(ips, bps([[at, 1]]), ok).state, 'fits');
    assert.equal(fit(ips, bps([[at, 1], [at - 4, 1]]), ok).state === 'fits', false, 'another change needs another look');
  }
});

test('another game, version, update or a package without code', () => {
  assert.equal(fit(ips, bps([], { crc: '00000001' }), needs).state, 'clash');
  assert.equal(fit(ips, bps([], { size: SIZE + 4096 }), needs).state, 'clash');
  assert.equal(fitPackage(ips, pkg([], { title_id: '0004000000074600' }), needs).state, 'look');
  assert.equal(fitPackage(ips, pkg([], { update_version: '1.1' }), needs).state, 'look');
  assert.equal(fitPackage(ips, makeZip([['patch.json', Buffer.from('{}')]]), needs).state, 'look');
});

test('damaged files are refused', () => {
  const b = bps([[0x200000, 40]]);
  b[20] ^= 1;
  assert.throws(() => followBps(b), /damaged/);
  assert.throws(() => followBps(Buffer.from('PATCHEOF')), /not a \.bps/);
  assert.throws(() => fromZip(Buffer.from('<html>'), 'code.bps'), /not a \.zip/);
});

test('copies inside a .bps are followed', () => {
  // two new bytes, the same two again (TargetCopy), then four from the original at 0 (SourceCopy)
  const body = Buffer.concat([Buffer.from('BPS1'), num(8), num(8), num(0), num(5), Buffer.from([9, 8]), num(7), num(0), num(14), num(0), Buffer.alloc(8)]);
  const sum = Buffer.alloc(4);
  sum.writeUInt32LE(crc32(body));
  assert.deepEqual([...followBps(Buffer.concat([body, sum])).result], [-10, -9, -10, -9, 0, 1, 2, 3]);
});

test('make-patch writes what check reads', () => {
  const a = Buffer.alloc(0x460000), b = Buffer.from(a);
  b[5] = 1;
  b[0x454f46] = 2; // "EOF" as an address
  b[a.length - 1] = 3;
  const t = Buffer.from(a), p = makeIps(a, b);
  let at = 5;
  for (const [s, e] of ipsPlaces(p)) {
    p.copy(t, s, at + 5, at + 5 + e - s);
    at += 5 + e - s;
  }
  assert.ok(t.equals(b));
});

test('the download holds the patch and the instructions, and nothing else', () => {
  const z = playerZip();
  assert.ok(fromZip(z, 'exefs/code.ips').equals(ips));
  assert.match(fromZip(z, 'README.txt').toString(), /Open Mods Location/);
  assert.equal(z.readUInt16LE(z.length - 12), 2);
});

test('the .zip for DQXI Studio makes the same changes and has no code of the game', () => {
  const { edits, file } = JSON.parse(fromZip(studioZip(), 'edits/code.bin.json'));
  assert.equal(file, 'code.bin');
  const a = Buffer.alloc(SIZE, 0xaa), b = Buffer.from(a);
  let at = 5;
  for (const [s, e] of ipsPlaces(ips)) {
    ips.copy(a, s, at + 5, at + 5 + e - s);
    at += 5 + e - s;
  }
  for (const e of edits) {
    assert.deepEqual(Object.keys(e), ['at', 'what', 'now']);
    Buffer.from(e.now, 'hex').copy(b, Number(e.at));
  }
  assert.ok(a.equals(b));
});

test('the texts name the files of this version', () => {
  for (const f of ['README.md', 'RELEASE.md']) assert.ok(fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes(`60-FPS-${needs.version}.zip`), f);
});

test('the daily run', async (t) => {
  const gh = { body: 'Text.\r\n', theirs: [], issues: [], calls: [], files: {}, broken: false };
  const server = http.createServer(async (q, s) => {
    let raw = '';
    for await (const c of q) raw += c;
    const send = (v, code = 200) => s.writeHead(code).end(Buffer.isBuffer(v) ? v : JSON.stringify(v));
    const u = q.url.split('?')[0], body = raw && JSON.parse(raw);
    if (q.method !== 'GET') gh.calls.push(`${q.method} ${u}`);
    if (u.startsWith('/file/')) return gh.broken ? send({}, 500) : send(gh.files[u.slice(6)]);
    if (u === '/repos/me/mod/releases/latest') return gh.body === null ? send({}, 404) : send({ id: 1, body: gh.body });
    if (u === '/repos/me/mod/releases/1') return (gh.body = body.body), send({});
    if (u === `/repos/${needs.translation.repo}/releases`) return send(gh.theirs);
    if (u === '/repos/me/mod/issues' && q.method === 'POST') return gh.issues.push({ number: gh.issues.length + 1, state: 'open', ...body }), send(gh.issues.at(-1));
    if (u === '/repos/me/mod/issues') return send(gh.issues);
    const i = /issues\/(\d+)$/.exec(u);
    if (i) return Object.assign(gh.issues[i[1] - 1], body), send({});
    send({}, 404);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const api = `http://127.0.0.1:${server.address().port}`;
  const add = (tag, date, zip, name = 'dqxi.zip') => {
    gh.files[tag] = zip;
    gh.theirs.unshift({ tag_name: tag, published_at: date, draft: false, assets: [{ id: tag, updated_at: date, name, size: zip.length, browser_download_url: `${api}/file/${tag}` }] });
  };
  const go = async (n = needs) => ((gh.calls = []), await run({ api, repo: 'me/mod', ips, needs: n, log: () => {} }), gh.calls);

  add('v1', '2026-12-15T00:00:00Z', pkg([]));
  add('v1.1', '2026-12-24T23:00:00Z', pkg([[0x200000, 4]]));
  await go();
  assert.match(gh.body, /^Text\./);
  assert.match(gh.body, /\| v1\.1 \| Works \|/);
  assert.doesNotMatch(gh.body, /\| v1 \|/, 'older than the first supported one');
  assert.match(gh.body, /\| v1\.0 \| \*\*Causes issues/);
  assert.deepEqual(await go(), [], 'nothing new, nothing written');

  add('v1.2', '2027-01-10T00:00:00Z', pkg([[0x210000, 4]]));
  await go();
  assert.match(gh.body, /\| v1\.2 \| Should work .*\n\| v1\.1 \|/);
  assert.equal(gh.issues.length, 0);

  add('v1.3', '2027-02-10T00:00:00Z', pkg([[0x1024d4, 4]]));
  await go();
  assert.match(gh.body, /\| v1\.3 \| \*\*Does not work yet\*\* \(#1\) \|/);
  assert.match(gh.issues[0].body, /0x1024D4/);
  assert.deepEqual(await go(), [], 'the issue is opened once');

  add('v1.4', '2027-03-10T00:00:00Z', pkg([[0x104dc0, 1]]));
  await go();
  const code = /`([0-9a-f]{16})`/.exec(gh.issues[1].body)[1], ok = structuredClone(needs);
  ok.watch.find((w) => w.at === '0x104DC0').ok.push(code);
  await go(ok);
  assert.match(gh.body, /\| v1\.4 \| Should work/);
  assert.equal(gh.issues[1].state, 'closed');
  assert.equal(gh.issues[0].state, 'open');
  assert.equal(gh.issues.length, 2);

  gh.files['v1.2'] = pkg([[0x1024d4, 4]]);
  gh.theirs.find((r) => r.tag_name === 'v1.2').assets[0].updated_at = 'later';
  await go(ok);
  assert.match(gh.body, /\| v1\.2 \| \*\*Does not work yet/, 'a file that was replaced is checked again');

  const kept = gh.body;
  add('v1.5', '2027-04-10T00:00:00Z', pkg([]));
  gh.broken = true;
  await assert.rejects(go(ok), /download/);
  assert.equal(gh.body, kept, 'no network, no change');
  gh.broken = false;
  await go(ok);
  assert.match(gh.body, /\| v1\.5 \| Should work/);

  add('v2 --> | <b>@all</b>', '2027-05-10T00:00:00Z', Buffer.from('<html>'));
  await go(ok);
  assert.match(gh.body, /\| v2 --  ballb \| \*\*Does not work yet/, 'a strange name cannot break the text');
  assert.equal(Object.keys(readNote(gh.body)).length, 6);
  assert.deepEqual(await go(ok), []);

  gh.body = null;
  assert.deepEqual(await go(ok), [], 'no release of our own yet');
});
