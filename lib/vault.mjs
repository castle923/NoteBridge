import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

const MAX_BYTES = 2 * 1024 * 1024;
const CACHE_BYTES = 48 * 1024 * 1024;
const OUT = 'NoteBridge';
const WIN = process.platform === 'win32';
const DEVICE = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$) *(?:\.|$)/i;
const INVALID = /[<>:"/\\|?*\u0000-\u001f]/;

export class VaultError extends Error {
  name = 'VaultError';
}

function component(s) {
  return s && !s.startsWith('.') && !INVALID.test(s) && !DEVICE.test(s)
    && !/[. ]$/.test(s) && s.toLowerCase() !== 'node_modules';
}

function notePath(root, rel) {
  if (typeof rel !== 'string' || !/\.md$/i.test(rel) || !rel.split('/').every(component)) {
    throw new VaultError('보관함 안의 마크다운 노트만 열 수 있습니다.');
  }
  return path.join(root, rel);
}

const same = (a, b) => path.relative(a, b) === '';
const isNote = s => s.isFile() && s.nlink === 1;
const stamp = s => [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join('/');

// Check canonical paths as well as the final entry, including Windows junctions.
async function directory(dir) {
  const info = await lstat(dir);
  const canonical = info.isDirectory() && await realpath(dir);
  if (!canonical || !same(canonical, dir)) {
    throw new VaultError('바로 가기나 연결된 폴더 대신 실제 폴더를 선택하세요.');
  }
  return canonical;
}

async function localRoot(input) {
  if (typeof input !== 'string' || !path.isAbsolute(input) || input.includes('\0')
      || (WIN && (!/^[a-z]:[\\/]/i.test(input) || input.slice(2).includes(':')))) {
    throw new VaultError('이 PC에 있는 보관함 폴더의 전체 경로를 입력하세요.');
  }
  const dir = path.resolve(input);
  if (path.parse(dir).root === dir) throw new VaultError('드라이브 전체 대신 보관함 폴더를 선택하세요.');
  try {
    return await directory(dir);
  } catch (e) {
    if (e instanceof VaultError) throw e;
    throw new VaultError('보관함 폴더를 찾거나 열 수 없습니다. 경로와 접근 권한을 확인하세요.');
  }
}

export async function discoverVaults() {
  const base = WIN ? process.env.APPDATA || path.join(homedir(), 'AppData', 'Roaming')
    : process.platform === 'darwin' ? path.join(homedir(), 'Library', 'Application Support')
    : process.env.XDG_CONFIG_HOME || path.join(homedir(), '.config');
  try {
    const json = await readFile(path.join(base, 'obsidian', 'obsidian.json'), 'utf8');
    const entries = Object.values(JSON.parse(json.replace(/^\uFEFF/, '')).vaults || {})
      .filter(item => item?.path)
      .sort((a, b) => Number(!!b.open) - Number(!!a.open) || b.ts - a.ts);
    const found = await Promise.all(entries.map(v => localRoot(v.path).catch(() => null)));
    return [...new Set(found.filter(Boolean))];
  } catch {
    return [];
  }
}

export function wikiLinks(text) {
  const links = new Set();
  const prose = String(text).replace(/`{3}[^]*?`{3}|`[^`\n]*`/g, '');
  for (const match of prose.matchAll(/\[\[([^\[\]\r\n]+)\]\]/g)) {
    const name = match[1].split(/\\?\||#/, 1)[0].trim().replace(/\.md$/i, '');
    if (name.split('/').every(component)
        && !/\.(pdf|canvas|base|png|jpe?g|webp|svg|gif|bmp|avif|mp[34]|m4a|ogg|wav|webm|mov)$/i.test(name)) {
      links.add(name);
    }
  }
  return [...links];
}

async function eachLimit(items, fn) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, 12) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

async function scan(root) {
  const dirs = [''], files = [];
  while (dirs.length) {
    const rel = dirs.pop();
    const dir = path.join(root, rel);
    let entries;
    try {
      await directory(dir);
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      if (rel) continue;
      throw new VaultError('보관함을 읽을 수 없습니다. 폴더 연결을 확인하세요.');
    }
    await eachLimit(entries, async entry => {
      if (!component(entry.name) || entry.isSymbolicLink()) return;
      const file = rel ? rel + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        dirs.push(file);
        return;
      }
      if (!entry.isFile() || !/\.md$/i.test(entry.name)) return;
      try {
        const s = await lstat(path.join(dir, entry.name));
        if (isNote(s)) files.push({
          meta: { path: file, title: entry.name.slice(0, -3), mtime: s.mtimeMs, size: s.size },
          stamp: stamp(s)
        });
      } catch { /* A moved or unreadable note should not hide the other notes. */ }
    });
  }
  return files.sort((a, b) => b.meta.mtime - a.meta.mtime || a.meta.path.localeCompare(b.meta.path, 'ko'));
}

async function readNote(file) {
  let handle;
  try {
    const before = await lstat(file);
    if (!isNote(before) || !same(await realpath(file), file)) {
      throw new VaultError('연결된 파일은 열 수 없습니다.');
    }
    handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const info = await handle.stat();
    if (!isNote(info) || stamp(before) !== stamp(info)) throw new VaultError('노트가 변경되었습니다. 다시 열어 주세요.');
    if (info.size > MAX_BYTES) throw new VaultError('2 MiB 이하의 노트만 읽을 수 있습니다.');
    const data = Buffer.alloc(info.size);
    for (let pos = 0; pos < data.length;) {
      const { bytesRead } = await handle.read(data, pos, data.length - pos, pos);
      if (!bytesRead) throw new VaultError('노트가 변경되었습니다. 다시 열어 주세요.');
      pos += bytesRead;
    }
    if (stamp(info) !== stamp(await handle.stat())) throw new VaultError('노트가 변경되었습니다. 다시 열어 주세요.');
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch (e) {
    if (e instanceof VaultError) throw e;
    throw new VaultError('노트를 열 수 없습니다. 파일 위치와 UTF-8 인코딩을 확인하세요.');
  } finally {
    await handle?.close().catch(() => {});
  }
}

function safeTitle(title) {
  const clean = String(title ?? '').replace(/\.md$/i, '')
    .replace(/[<>:"/\\|?*#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ');
  const base = [...clean].slice(0, 56).join('').replace(/^[. ]+|[. ]+$/g, '');
  return component(base) ? base : '새 노트';
}

async function saveNote(root, title, content) {
  if (typeof content !== 'string' || Buffer.byteLength(content) > MAX_BYTES) {
    throw new VaultError('2 MiB 이하의 텍스트만 저장할 수 있습니다.');
  }
  const dir = path.join(root, OUT);
  const stem = safeTitle(title);
  try {
    await directory(root);
    try { await mkdir(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    for (let i = 1; i <= 1000; i++) {
      const rel = OUT + '/' + stem + (i > 1 ? ' (' + i + ')' : '') + '.md';
      const file = notePath(root, rel);
      await directory(dir);
      let handle;
      try {
        handle = await open(file, 'wx', 0o600);
      } catch (e) {
        if (e.code === 'EEXIST') continue;
        throw e;
      }
      try {
        if (!same(await realpath(file), file) || !isNote(await handle.stat())) throw new VaultError('안전하지 않은 저장 위치입니다.');
        await handle.writeFile(content, 'utf8');
        return rel;
      } finally {
        await handle.close();
      }
    }
    throw new VaultError('같은 제목의 노트가 많습니다. 다른 제목을 입력하세요.');
  } catch (e) {
    if (e instanceof VaultError) throw e;
    throw new VaultError('보관함의 NoteBridge 폴더에 저장할 수 없습니다. 쓰기 권한과 여유 공간을 확인하세요.');
  }
}

const fold = s => s.normalize('NFC').toLowerCase();

export async function openVault(absoluteDir) {
  const root = await localRoot(absoluteDir);
  const cache = new Map();
  let bytes = 0, scanning;
  const files = () => scanning ??= scan(root).finally(() => { scanning = null; });

  async function searchable(item) {
    const key = item.meta.path;
    const hit = cache.get(key);
    if (hit?.stamp === item.stamp) return hit;
    const text = (await readNote(notePath(root, key))).normalize('NFC').replace(/\s+/g, ' ');
    const entry = { stamp: item.stamp, text, lower: fold(text), bytes: text.length * 4 + 256 };
    bytes += entry.bytes - (cache.get(key)?.bytes || 0);
    cache.set(key, entry);
    while (bytes > CACHE_BYTES) {
      const oldest = cache.keys().next().value;
      bytes -= cache.get(oldest).bytes;
      cache.delete(oldest);
    }
    return entry;
  }

  async function search(query, limit = 40) {
    const count = Math.max(0, Math.min(200, Math.floor(Number(limit)) || 0));
    if (!count) return [];
    const q = fold(String(query ?? '').trim());
    if (q.length > 500) throw new VaultError('검색어를 500자 이내로 입력하세요.');
    const terms = [...new Set(q.split(/\s+/).filter(Boolean))];
    const all = await files();
    const matches = [];
    await eachLimit(terms.length ? all : all.slice(0, count), async item => {
      const { meta } = item;
      const title = fold(meta.title);
      const location = fold(meta.path.slice(0, -3));
      let entry;
      if (meta.size <= MAX_BYTES) entry = await searchable(item).catch(() => null);
      let score = q && title === q ? 1000 : 0;
      let first = Infinity;
      for (const term of terms) {
        const pos = entry?.lower.indexOf(term) ?? -1;
        if (pos < 0 && !location.includes(term)) return;
        if (pos >= 0) first = Math.min(first, pos);
        score += title.includes(term) ? 10 : location.includes(term) ? 4 : 1;
      }
      const text = entry?.text || '';
      const start = Number.isFinite(first) ? Math.max(0, first - 40) : 0;
      const snippet = (start ? '…' : '') + text.slice(start, start + 160) + (text.length > start + 160 ? '…' : '');
      // Copy the small slice so a snippet cannot hold the entire source in memory.
      matches.push({ ...meta, score, snippet: Buffer.from(snippet).toString() });
    });
    return matches.sort((a, b) => b.score - a.score || b.mtime - a.mtime || a.path.localeCompare(b.path, 'ko'))
      .slice(0, count).map(({ score, ...note }) => note);
  }

  return {
    root,
    name: path.basename(root),
    list: async () => (await files()).map(item => ({ ...item.meta })),
    search,
    read: async rel => readNote(notePath(root, rel)),
    save: (title, content) => saveNote(root, title, content),
    uri: rel => 'obsidian://open?path=' + encodeURIComponent(notePath(root, rel))
  };
}
