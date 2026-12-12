import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { buildServer } from '../server.mjs';

const fakeKey = 'notebridge-integration-dummy-key';

async function fixture(t) {
  const temp = await realpath(await mkdtemp(path.join(tmpdir(), 'notebridge-server-test-')));
  const dir = path.join(temp, 'appdata');
  // Keep discovery and key fallback independent of the developer's real profile.
  const original = process.env;
  process.env = {
    APPDATA: temp, HOME: temp, XDG_CONFIG_HOME: temp, LOCALAPPDATA: temp,
    OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', GEMINI_API_KEY: ''
  };
  let server, port, csrf;
  const calls = [], lookups = [];
  async function stop() {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
  }
  t.after(async () => {
    process.env = original;
    await stop();
    await rm(temp, { recursive: true, force: true });
  });

  function http(method, url, headers = {}, body = '') {
    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1', port, path: url, method, headers, agent: false, timeout: 5000
      }, res => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', chunk => { text += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.on('timeout', () => req.destroy(new Error('로컬 테스트 서버 응답 시간 초과')));
      req.on('error', reject);
      req.end(body);
    });
  }

  async function api(route, payload = {}, status = 200, overrides = {}) {
    const headers = {
      origin: 'http://127.0.0.1:' + port,
      'x-notebridge': csrf,
      'content-type': 'application/json; charset=UTF-8',
      ...overrides
    };
    const result = await http('POST', '/api/' + route, headers,
      typeof payload === 'string' ? payload : JSON.stringify(payload));
    assert.equal(result.text.includes(fakeKey), false, '응답 본문에 테스트 키를 노출하지 않아야 합니다.');
    assert.equal(result.status, status, route);
    assert.match(result.headers['content-type'], /^application\/json/);
    const value = JSON.parse(result.text);
    if (status >= 400) assert.ok(value.error);
    return value;
  }

  async function start() {
    await stop();
    server = await buildServer({
      dir,
      async ask({ key, provider, prompt, model, signal, system }) {
        calls.push({ provider, model, prompt, hasExpectedKey: key === fakeKey, noKey: !key, signal, system });
        return '테스트 응답 [1]';
      },
      async models(provider) {
        lookups.push(provider);
        return ['test-model'];
      }
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    port = server.address().port;
    const page = await http('GET', '/');
    assert.equal(page.status, 200);
    assert.equal(page.headers['cache-control'], 'no-store');
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.equal(page.text.includes('__CSRF__'), false);
    const token = page.text.match(/<meta\s+name="csrf"\s+content="([^"]+)"/i)?.[1];
    assert.ok(token && token.length >= 32, '처음 연 페이지에 세션 토큰이 필요합니다.');
    assert.notEqual(token, csrf);
    csrf = token;
  }
  await start();
  return { temp, dir, api, http, calls, lookups, restart: start };
}

test('첫 실행의 예시 노트와 그래프, 링크 중복 제거 및 재실행 시 수정본 보존', async t => {
  const { api, restart } = await fixture(t);
  const { data } = await api('state');
  assert.equal(data.sample, true);
  assert.ok(data.list.some(n => n.path === data.focus));
  const focus = { id: data.id, path: data.focus };
  assert.match((await api('read', focus)).content, /\[\[AI 자동화\]\]/);
  const g = await api('graph', focus);
  assert.equal(g.active, data.focus);
  assert.equal(g.indexed, data.list.length);
  assert.equal(g.skipped, 0);
  assert.ok(g.near.includes('프로젝트/AI 자동화.md'));
  assert.ok(g.edges.some(edge => edge.includes(g.active) && edge.includes('리서치/로컬 LLM.md')));
  assert.equal(new Set(g.edges.map(edge => [...edge].sort().join('\0'))).size, g.edges.length);
  await writeFile(path.join(data.root, data.focus), '사용자가 바꾼 예시', 'utf8');
  await restart();
  const state = await api('state');
  assert.equal((await api('read', { ...focus, id: state.data.id })).content, '사용자가 바꾼 예시');
  await api('read', focus, 400);
});

test('빈 폴더 연결부터 검색, 양방향 링크, 로컬 질문, 새 노트 저장과 재연결까지', async t => {
  const { api, temp, restart, calls, lookups } = await fixture(t);
  const root = path.join(temp, '내 노트');
  await mkdir(root);
  const config = path.join(temp, process.platform === 'darwin' ? 'Library/Application Support' : '', 'obsidian');
  await mkdir(config, { recursive: true });
  await writeFile(path.join(config, 'obsidian.json'), JSON.stringify({ vaults: { a: { path: root } } }));
  assert.deepEqual((await api('locations')).folders, [root]);
  const { id, list } = await api('connect', { root });
  assert.equal((await api('locations')).last, root);
  assert.deepEqual(list, []);
  assert.deepEqual((await api('graph', { id })).edges, []);
  const original = '# 주제\n\n[[예산#목표|세부]] [[예산]] [[없는 노트]] [[주제]]';
  await writeFile(path.join(root, '주제.md'), original);
  await writeFile(path.join(root, '예산.md'), '비용은 20만 원으로 정했다.');
  await writeFile(path.join(root, '회고.md'), '[[주제]]를 확인한다.');
  assert.equal((await api('list', { id })).list.length, 3);
  const graph = await api('graph', { id, path: '주제.md' });
  assert.deepEqual(graph.near.sort(), ['예산.md', '회고.md']);
  assert.equal(graph.edges.length, 2);
  const result = await api('search', { id, query: '비용' });
  assert.deepEqual(result.list.map(n => n.path), ['예산.md']);
  const note = await api('read', { id, path: result.list[0].path });
  assert.equal(new URL(note.uri).searchParams.get('path'), path.join(root, '예산.md'));
  assert.deepEqual((await api('models', { provider: 'ollama' })).models, ['test-model']);
  await api('models', { provider: 'openai' }, 400);
  assert.deepEqual(lookups, ['ollama']);
  const prompt = '[1] 예산\n' + note.content + '\n\n예산은 얼마인가요?';
  const answer = await api('ask', { provider: 'ollama', model: 'test-model', prompt });
  assert.equal(answer.answer, '테스트 응답 [1]');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].noKey, true);
  assert.equal(calls[0].prompt, prompt);
  assert.ok(calls[0].signal instanceof AbortSignal);
  assert.ok(calls[0].system.includes('[1]'));
  const saved = await api('save', { id, title: '주제', content: answer.answer });
  assert.match(saved.path, /^NoteBridge\/.+\.md$/);
  assert.equal(new URL(saved.uri).searchParams.get('path'), path.join(root, saved.path));
  assert.equal(await readFile(path.join(root, '주제.md'), 'utf8'), original);
  await restart();
  const { data } = await api('state');
  assert.equal(data.sample, false);
  assert.equal(data.root, root);
  assert.ok(data.list.some(n => n.path === saved.path));
  assert.equal((await api('read', { id: data.id, path: saved.path })).content, answer.answer);
  await rename(root, root + ' 이동');
  const fallback = await api('state');
  assert.equal(fallback.data.sample, true);
  assert.ok(fallback.warning);
});

test('세션용 키 비노출과 재실행 시 삭제, 외부 전송 승인 확인', async t => {
  const { api, calls, dir, restart } = await fixture(t);
  const ask = { model: 'test-model', prompt: '외부 전송 확인용 합성 자료' };
  for (const provider of ['openai', 'anthropic', 'gemini']) {
    const auth = result => result.providers.find(item => item.id === provider).auth;
    const approved = { provider, ...ask, approved: true };
    await api('ask', approved, 400);
    await api('key', { provider, key: 'invalid key' }, 400);
    assert.equal(auth(await api('key', { provider, key: fakeKey, remember: false })), 'session');
    assert.equal(auth(await api('state')), 'session');
    const before = calls.length;
    for (const approved of [undefined, false, 'true']) await api('ask', { provider, ...ask, approved }, 400);
    assert.equal(calls.length, before);
    await api('ask', approved);
    assert.equal(calls.length, before + 1);
    assert.equal(calls.at(-1).hasExpectedKey, true);
    assert.equal(calls.at(-1).provider, provider);
    await api('ask', { provider, ...ask }, 400);
  }
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    assert.equal(entry.name.endsWith('.dpapi'), false);
    const data = await readFile(path.join(entry.parentPath, entry.name));
    assert.equal(data.includes(fakeKey), false, '세션용 키를 디스크에 남기지 않아야 합니다.');
  }
  assert.equal((await api('key', { provider: 'gemini', key: '' })).providers.find(p => p.id === 'gemini').auth, '');
  await restart();
  assert.ok((await api('state')).providers.every(p => !p.auth));
  await api('ask', { provider: 'openai', ...ask, approved: true }, 400);
  assert.equal(calls.length, 3);
});

test('잘못된 Host, Origin, CSRF, 본문 형식과 비공개 경로를 거절한다', async t => {
  const { api, http, calls } = await fixture(t);
  const health = await http('GET', '/health');
  assert.equal(JSON.parse(health.text).app, 'NoteBridge');
  assert.equal((await http('GET', '/', { host: 'invalid.example' })).status, 403);
  for (const headers of [
    { host: 'invalid.example' }, { origin: 'https://invalid.example' }, { origin: '' },
    { 'x-notebridge': '' }, { 'x-notebridge': 'not-a-token' }, { 'content-type': 'text/plain' }
  ]) {
    await api('ask', { provider: 'ollama', model: 'test-model', prompt: '차단' }, 403, headers);
  }
  assert.equal(calls.length, 0);
  await api('state', '{', 400);
  for (const url of ['/api/state', '/../server.mjs', '/%2e%2e%2findex.html', '/lib/windows.mjs', '/last.json']) {
    assert.equal((await http('GET', url)).status, 404);
  }
});

test('만료된 연결, 보관함 밖 경로, 빈 저장, 잘못된 모델 요청을 거절한다', async t => {
  const { api, temp, calls } = await fixture(t);
  const { data } = await api('state');
  const id = data.id;
  await api('connect', { root: '../상대경로' }, 400);
  await api('connect', { root: path.parse(temp).root }, 400);
  await api('list', { id: 'unknown' }, 400);
  await writeFile(path.join(temp, '밖.md'), '비공개 합성 노트');
  for (const note of ['../../밖.md', path.join(temp, '밖.md'), '.obsidian/설정.md', 'app.json', 'a.md:stream.md']) {
    const error = await api('read', { id, path: note }, 400);
    assert.equal(error.error.includes(temp), false);
  }
  await api('save', { id, title: '빈 노트', content: ' ' }, 400);
  await api('ask', { provider: 'unknown', model: 'test-model', prompt: '질문' }, 400);
  await api('ask', { provider: 'ollama', model: 'test-model', prompt: ' ' }, 400);
  await api('ask', { provider: 'ollama', model: 'test-model', prompt: 'a'.repeat(60001) }, 400);
  assert.equal(calls.length, 0);
  assert.equal((await api('list', { id })).list.length, data.list.length);
});
