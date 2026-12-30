// Runs in GitHub Actions every day: checks new releases of the translation, writes the list of versions into the text
// of this repository's latest release, and opens an issue when somebody has to look at one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fitPackage, fromZip } from './fit.mjs';

const START = '<!-- versions -->', END = '<!-- /versions -->', NOTE = /<!-- checked (.*?) -->/s;
const LIMIT = 200 << 20;

const plain = (s) => String(s).replace(/[^\w.+ -]/g, '').slice(0, 60) || 'unnamed';

/** What the last run found out, from the release text. */
export function readNote(body) {
  try {
    return JSON.parse(NOTE.exec(body)?.[1] ?? '{}');
  } catch {
    return {};
  }
}

export function writeList(body, rows, note, tooOld = []) {
  const said = (r) =>
    r.state === 'fits' ? (r.tested ? 'Works' : 'Should work (checked automatically)') : `**Does not work yet**${r.issue ? ` (#${r.issue})` : ''}`;
  const json = JSON.stringify(note).replace(/[<>]/g, (c) => (c === '<' ? '\\u003c' : '\\u003e'));
  const block = [START, '| World Tree Translation | 60 FPS |', '|---|---|', ...rows.map((r) => `| ${plain(r.tag)} | ${said(r)} |`), ...tooOld.map((v) => `| ${plain(v)} | **Causes issues**, please update the translation |`), `<!-- checked ${json} -->`, END].join('\n');
  const [a, b] = [body.indexOf(START), body.indexOf(END)];
  return a >= 0 && b > a ? body.slice(0, a) + block + body.slice(b + END.length) : `${body.trimEnd()}\n\n${block}\n`;
}

const title = (tag) => `World Tree Translation ${plain(tag)} is not supported yet`;

function issueText(tag, r) {
  const out = [`The automatic check of World Tree Translation ${plain(tag)} says:`, '', ...r.why.map((w) => `- ${w}`), ''];
  if (r.state === 'clash') out.push('The mod has to be adapted to this version. Until then the release lists it as not supported.');
  else out.push('The mod may still work. Play it with this version first: 3D and 2D mode, a battle, the menu.');
  if (r.accept.length) {
    out.push('', 'If everything is fine, add these codes to the `ok` lists in `patch/needs.json`:', '');
    for (const a of r.accept) out.push(`- \`${a.at}\` (${a.name}): \`${a.code}\``);
    out.push('', 'Then run the action "Check translation versions" once.');
  }
  return out.join('\n');
}

export async function run({ api, repo, token, ips, needs, log = console.log }) {
  const call = async (path, { method = 'GET', body, missing } = {}) => {
    const headers = { accept: 'application/vnd.github+json', 'user-agent': 'release-check' };
    if (token) headers.authorization = `Bearer ${token}`;
    const r = await fetch(`${api}/${path}`, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
    if (r.status === 404 && missing) return null;
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status}`);
    return r.json();
  };
  const own = await call(`repos/${repo}/releases/latest`, { missing: true });
  if (!own) return log('This repository has no release yet.');
  const all = await call(`repos/${needs.translation.repo}/releases?per_page=100`);
  const theirs = all.filter((r) => !r.draft && r.published_at >= needs.translation.since).sort((a, b) => (a.published_at < b.published_at ? 1 : -1));
  if (!theirs.length) throw new Error('no release of the translation was found');

  const mod = crypto.createHash('sha256').update(ips).update(JSON.stringify(needs)).digest('hex').slice(0, 12);
  const before = readNote(own.body ?? ''), note = {}, rows = [];
  let issues;
  for (const rel of theirs) {
    const zips = rel.assets.filter((a) => a.name.toLowerCase().endsWith('.zip'));
    const key = [mod, ...zips.map((a) => a.digest ?? `${a.id} ${a.updated_at}`)].join(' ');
    let r = before[rel.tag_name];
    if (r?.key !== key) {
      const got = await check(zips, ips, needs);
      r = { key, state: got.state };
      log(`${plain(rel.tag_name)}: ${got.state}${got.why.map((w) => `\n  ${w}`).join('')}`);
      issues ??= (await call(`repos/${repo}/issues?state=all&per_page=100`)).filter((i) => !i.pull_request);
      const old = issues.find((i) => i.title === title(rel.tag_name));
      if (got.state !== 'fits') {
        const text = issueText(rel.tag_name, got);
        if (!old) r.issue = (await call(`repos/${repo}/issues`, { method: 'POST', body: { title: title(rel.tag_name), body: text } })).number;
        else {
          r.issue = old.number;
          if (old.body !== text || old.state !== 'open') await call(`repos/${repo}/issues/${old.number}`, { method: 'PATCH', body: { body: text, state: 'open' } });
        }
      } else if (old?.state === 'open') await call(`repos/${repo}/issues/${old.number}`, { method: 'PATCH', body: { state: 'closed' } });
    }
    note[rel.tag_name] = r;
    rows.push({ tag: rel.tag_name, state: r.state, issue: r.issue, tested: needs.tested.includes(rel.tag_name) });
  }
  const body = writeList(own.body ?? '', rows, note, needs.translation.too_old);
  if (body === own.body) return log('Nothing new.');
  await call(`repos/${repo}/releases/${own.id}`, { method: 'PATCH', body: { body } });
  log('The list in the release text is up to date.');
}

async function check(zips, ips, needs) {
  const results = [];
  for (const a of zips) {
    if (a.size > LIMIT) return { state: 'look', why: ['The package is unusually big and was not checked.'], accept: [] };
    const r = await fetch(a.browser_download_url, { signal: AbortSignal.timeout(300_000) });
    if (!r.ok) throw new Error(`download: ${r.status}`);
    const zip = Buffer.from(await r.arrayBuffer());
    try {
      if (fromZip(zip, 'patch.json') || fromZip(zip, 'code.bps')) results.push(fitPackage(ips, zip, needs));
    } catch (e) {
      results.push({ state: 'look', why: [`The package could not be read: ${e.message}.`], accept: [] });
    }
  }
  const worst = ['clash', 'look', 'fits'].map((s) => results.find((r) => r.state === s)).find(Boolean);
  return worst ?? { state: 'look', why: ['The release has no package that can be checked (a .zip with patch.json and code.bps).'], accept: [] };
}

if (process.argv[1]?.replaceAll('\\', '/').endsWith('tools/watch.mjs')) {
  const file = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url));
  await run({
    api: process.env.GITHUB_API_URL ?? 'https://api.github.com',
    repo: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
    ips: file('patch/code.ips'),
    needs: JSON.parse(file('patch/needs.json')),
  });
}
