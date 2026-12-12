import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { link, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { discoverVaults, openVault, VaultError, wikiLinks } from '../lib/vault.mjs';

async function fixture(t) {
  const temp = await mkdtemp(path.join(tmpdir(), 'notebridge-vault-test-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const root = path.join(await realpath(temp), '나의 보관함');
  await mkdir(root);
  const put = async (rel, data) => {
    const file = path.join(root, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  };
  return { temp, root, put, vault: await openVault(root) };
}

test('보관함 경로는 절대 경로인 로컬 하위 폴더만 허용한다', async t => {
  const { root, vault } = await fixture(t);
  for (const invalid of [null, '', './보관함', path.parse(root).root, root + '/없음', root + '\0']) {
    await assert.rejects(openVault(invalid), VaultError);
  }
  if (process.platform === 'win32') {
    for (const invalid of ['\\\\server\\folder', '\\\\?\\C:\\', 'C:\\folder:stream', '\\folder']) {
      await assert.rejects(openVault(invalid), VaultError);
    }
  }
  assert.equal(vault.name, '나의 보관함');
  assert.equal(vault.root, root);
  assert.deepEqual(await vault.list(), []);
});

test('목록에는 하위 폴더의 마크다운 파일만 표시하고 URI에는 실제 경로를 인코딩한다', async t => {
  const { vault, root, put } = await fixture(t);
  const rel = '기획/안건 & 기록 100%.MD';
  await put(rel, '\uFEFF한글 🏠\n');
  await put('이미지.png', '첨부 파일');
  await put('test.txt', '메모');
  await put('.obsidian/plugins/설정.md', '설정');
  await put('폴더/.trash/비밀.md', '삭제된 메모');
  await put('.비밀.md', '숨김');
  await put('node_modules/lib/README.md', '패키지');
  const files = await vault.list();
  assert.equal(files.length, 1);
  assert.equal(files[0].path, rel);
  assert.equal(files[0].title, '안건 & 기록 100%');
  assert.ok(files[0].mtime > 0);
  assert.equal(files[0].size, Buffer.byteLength('\uFEFF한글 🏠\n'));
  assert.equal(await vault.read(rel), '한글 🏠\n');
  assert.equal(new URL(vault.uri(rel)).searchParams.get('path'), path.join(root, rel));
});

test('검색은 한글 및 제목 우선 순위, 두 단어, 문맥, 외부 변경과 결과 제한을 지원한다', async t => {
  const { vault, put, root } = await fixture(t);
  await put('회의/설계.md', '새 일정을 논의');
  await put('회의/지난 기록.md', 'A'.repeat(230) + ' 설계 회의\n  일정 변경');
  await put('회의/목표.md', '링크 [[설계]]');
  const matches = await vault.search('설계 일정');
  assert.deepEqual(matches.map(m => m.title), ['설계', '지난 기록']);
  assert.match(matches[1].snippet, /^…A+ 설계 회의 일정 변경/);
  assert.equal((await vault.search('설계', 1))[0].title, '설계');
  assert.equal((await vault.search('aaaa', 1))[0].title, '지난 기록');
  assert.equal((await vault.search('일정'.normalize('NFD'))).length, 2);
  assert.equal((await vault.search('', 2)).length, 2);
  assert.equal((await vault.search('설계', 0)).length, 0);
  await put('회의/설계.md', '이제 업데이트됨');
  assert.equal((await vault.search('설계 일정')).length, 1);
  await rename(path.join(root, '회의/지난 기록.md'), path.join(root, '회의/지난 기록.bak'));
  assert.deepEqual(await vault.search('설계 일정'), []);
  await assert.rejects(vault.search('가'.repeat(501)), VaultError);
});

test('위키 링크의 별칭, 블록, 제목, 중복, 첨부, 코드 예제 처리', () => {
  assert.deepEqual(wikiLinks(
    '[[기획/참고.md#안건|표시]] ![[설계#^a]] [[설계]] [[#내부]] [[../밖]] [[.숨김]] '
    + '![[그림.png]] [[매뉴얼.pdf]] [[기획/참고]] [[표 항목\\|표시 이름]] ' +
    '\x60[[코드]]\x60\n\x60\x60\x60\n[[예제]]\n\x60\x60\x60'
  ), ['기획/참고', '설계', '표 항목']);
});

test('숨긴 경로, 상대 탈출, 절대 경로, 장치명, ADS, 혼합 구분자를 차단한다', async t => {
  const { vault, put, root } = await fixture(t);
  await put('.obsidian/설정.md', '설정');
  await put('안내.md', '일반');
  for (const invalid of [
    '../노트.md', 'a/../안내.md', 'a\\..\\안내.md', '/안내.md', path.join(root, '안내.md'),
    'C:/안내.md', 'C:안내.md', '.obsidian/설정.md', '안내.md:내용.md', '메모.txt', '폴더//메모.md',
    '폴더./안내.md', '폴더 /안내.md', 'NUL.md', 'CoM1.md', 'con .md', 'lpt¹.md', 'NUL/안내.md',
    '안\0내.md', null, [], 5
  ]) {
    await assert.rejects(vault.read(invalid), VaultError);
    assert.throws(() => vault.uri(invalid), VaultError);
  }
  await assert.rejects(vault.read('없음.md'), e => e instanceof VaultError && !e.message.includes(root));
});

test('보관함 밖의 폴더 연결, 하드 링크, 저장 경로 연결을 차단한다', async t => {
  const { temp, root, vault } = await fixture(t);
  const outside = path.join(temp, '외부');
  await mkdir(outside);
  const secret = path.join(outside, '비밀.md');
  await writeFile(secret, '민감');
  const junction = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(outside, path.join(root, 'NoteBridge'), junction);
  await link(secret, path.join(root, '사본.md'));
  assert.deepEqual(await vault.list(), []);
  assert.deepEqual(await vault.search('민감'), []);
  await assert.rejects(openVault(path.join(root, 'NoteBridge')), VaultError);
  await assert.rejects(vault.read('NoteBridge/비밀.md'), VaultError);
  await assert.rejects(vault.read('사본.md'), VaultError);
  await assert.rejects(vault.save('테스트', '본문'), VaultError);
  assert.deepEqual(await readdir(outside), ['비밀.md']);
  assert.equal(await readFile(secret, 'utf8'), '민감');
});

test('중복 저장과 경로 문자열이 포함된 제목도 NoteBridge 내부에 새 파일로만 저장한다', async t => {
  const { vault, put } = await fixture(t);
  await put('NoteBridge/기록.md', '원본');
  const names = await Promise.all(['A', 'B', 'C'].map(s => vault.save('기록.md', s)));
  assert.equal(new Set(names).size, 3);
  assert.deepEqual(await Promise.all(names.map(name => vault.read(name))), ['A', 'B', 'C']);
  assert.equal(await vault.read('NoteBridge/기록.md'), '원본');
  for (const name of ['../.obsidian\\설정:ads.md', 'CON', '...', '한글'.repeat(100), '제목 [링크] | #기호']) {
    const rel = await vault.save(name, '저장 내용');
    assert.match(rel, /^NoteBridge\/[^/\\:#\[\]|]+\.md$/);
    assert.equal(await vault.read(rel), '저장 내용');
  }
});

test('제한을 초과하는 본문과 잘못된 인코딩을 거절한다', async t => {
  const { vault, put } = await fixture(t);
  const big = 'a'.repeat(2 * 1024 * 1024 + 1);
  await put('대용량.md', big);
  await put('인코딩.md', Buffer.from([0xc1, 0xff]));
  await assert.rejects(vault.read('대용량.md'), /2 MiB/);
  await assert.rejects(vault.read('인코딩.md'), /UTF-8/);
  await assert.rejects(vault.save('실패', big), /2 MiB/);
  assert.equal((await vault.search('대용량'))[0].snippet, '');
  assert.deepEqual(await vault.search('aaaaa'), []);
});

test('Obsidian 설정 파일에서는 사용 가능한 보관함 목록만 중복 없이 가져온다', async t => {
  const { temp, root } = await fixture(t);
  const second = path.join(temp, '두 번째');
  await mkdir(second);
  const env = process.platform === 'win32' ? 'APPDATA' : process.platform === 'darwin' ? 'HOME' : 'XDG_CONFIG_HOME';
  const previous = process.env[env];
  process.env[env] = temp;
  t.after(() => {
    if (previous === undefined) delete process.env[env];
    else process.env[env] = previous;
  });
  const config = path.join(temp, process.platform === 'darwin' ? 'Library/Application Support' : '', 'obsidian');
  await mkdir(config, { recursive: true });
  const file = path.join(config, 'obsidian.json');
  assert.deepEqual(await discoverVaults(), []);
  await writeFile(file, '잘못된 JSON');
  assert.deepEqual(await discoverVaults(), []);
  await writeFile(file, JSON.stringify({ vaults: {
    a: { path: second, ts: 20 }, b: { path: root, ts: 10, open: true },
    c: { path: root }, d: { path: path.join(temp, '없는 폴더') }, e: null
  } }));
  assert.deepEqual(await discoverVaults(), [root, await realpath(second)]);
});
