import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const dir = new URL('../obsidian-plugin/notebridge/', import.meta.url);
const source = await readFile(new URL('main.js', dir), 'utf8');
const root = 'C:\\자료 + #1\\나의 & 메모';
const note = '업무/계획 #1 + 새 메모 & 첨부 100%.md';
const endpoint = 'http://127.0.0.1:48761/';

function mock({ path = note, base = root, health = { status: 200, json: { app: 'NoteBridge' } }, failOpen = false } = {}) {
  const commands = {}, opened = [], notices = [], checks = [];
  let ribbon;
  class MarkdownView {}
  class Plugin {
    app = {
      vault: { adapter: { getBasePath: () => base } },
      workspace: { getActiveViewOfType(Type) {
        assert.equal(Type, MarkdownView);
        return path && { file: { path } };
      } }
    };
    addRibbonIcon(icon, title, action) { ribbon = action; }
    addCommand({ id, callback }) { commands[id] = callback; }
  }
  const modules = {
    obsidian: {
      Plugin, MarkdownView,
      Notice: class { constructor(text) { notices.push(text); } },
      async requestUrl(params) {
        checks.push({ ...params });
        if (health instanceof Error) throw health;
        return health;
      }
    },
    electron: { shell: { async openExternal(url) {
      if (failOpen) throw new Error('OS error');
      opened.push(url);
    } } }
  };
  const module = {};
  vm.runInNewContext(source, { require: key => modules[key], module, URLSearchParams, setTimeout, clearTimeout });
  new module.exports().onload();
  return { commands, ribbon, opened, notices, checks };
}

test('plugin manifest matches the manual install directory and targets desktop', async () => {
  const meta = JSON.parse(await readFile(new URL('manifest.json', dir), 'utf8'));
  assert.equal(meta.id, 'notebridge');
  assert.equal(meta.isDesktopOnly, true);
});

test('ribbon and command encode Korean note paths only in the fragment, after a fixed health check', async () => {
  const { ribbon, commands, opened, notices, checks } = mock();
  await ribbon();
  await commands['open-note']();
  assert.deepEqual(checks, Array(2).fill({ url: endpoint + 'health', method: 'GET', throw: false }));
  assert.deepEqual(opened, Array(2).fill(endpoint + '#obsidian?' + new URLSearchParams({ root, path: note })));
  assert.deepEqual(notices, []);
});

test('graph works without an active note and sends only the vault path', async () => {
  const { commands, opened } = mock({ path: null });
  await commands['open-graph']();
  assert.deepEqual(opened, [endpoint + '#obsidian?' + new URLSearchParams({ root })]);
});

test('missing vault, non-Markdown views and overlong URLs do not launch a browser', async () => {
  for (const options of [{ base: '' }, { path: null }, { path: 'draft.canvas' }, { path: '이'.repeat(240) + '.md' }]) {
    const { ribbon, notices, opened, checks } = mock(options);
    await ribbon();
    assert.equal(notices.length, 1);
    assert.deepEqual(opened, []);
    assert.deepEqual(checks, []);
  }
});

test('wrong app, HTTP failure, malformed and unavailable health checks produce a startup hint', async () => {
  for (const health of [{ status: 200, json: { app: 'other' } }, { status: 404, json: { app: 'NoteBridge' } }, { status: 200 }, new Error('offline')]) {
    const { ribbon, opened, notices } = mock({ health });
    await ribbon();
    assert.deepEqual(opened, []);
    assert.match(notices[0], /Start\.cmd/);
  }
});

test('browser launch failures are reported without system error details', async () => {
  const { ribbon, notices } = mock({ failOpen: true });
  await ribbon();
  assert.match(notices[0], /브라우저/);
  assert.doesNotMatch(notices[0], /OS error/);
});
