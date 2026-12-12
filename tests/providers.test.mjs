import test from 'node:test';
import assert from 'node:assert/strict';
import { providers, localModels, generate } from '../lib/providers.mjs';

const args = { system: '답변 방침', prompt: '메모 요약', key: 'dummy-test-value' };

function replies(t, ...values) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { headers, body, redirect, signal, method } = options;
    calls.push({ url, headers, body: body && JSON.parse(body), redirect, signal, method });
    const value = values.shift();
    if (value instanceof Error) throw value;
    return value instanceof Response ? value : Response.json(value);
  });
  return calls;
}

test('OpenAI Responses sends only a header key, disables storage and reads answer text blocks', async t => {
  const calls = replies(t, { output: [
    { type: 'reasoning', content: [{ type: 'output_text', text: 'hidden' }] },
    { type: 'message', content: [{ type: 'output_text', text: '첫째' }, { type: 'output_text', text: '둘째' }] },
  ] });
  assert.equal(await generate({ ...args, provider: 'openai' }), '첫째\n둘째');
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, 'https://api.openai.com/v1/responses');
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'error');
  assert.ok(call.signal instanceof AbortSignal);
  assert.equal(call.headers.authorization, 'Bearer ' + args.key);
  assert.equal(call.body.model, providers.find(p => p.id === 'openai').model);
  assert.equal(call.body.instructions, args.system);
  assert.equal(call.body.input, args.prompt);
  assert.equal(call.body.store, false);
  assert.ok(!JSON.stringify(call.body).includes(args.key));
});

test('Claude uses Messages and removes non-text blocks', async t => {
  const calls = replies(t, { content: [{ type: 'thinking', text: 'hidden' }, { type: 'text', text: '요약' }] });
  assert.equal(await generate({ ...args, provider: 'anthropic', model: 'my-model' }), '요약');
  const [call] = calls;
  assert.equal(call.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(call.headers['x-api-key'], args.key);
  assert.match(call.headers['anthropic-version'], /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(call.body.model, 'my-model');
  assert.equal(call.body.system, args.system);
  assert.deepEqual(call.body.messages, [{ role: 'user', content: args.prompt }]);
});

test('Gemini keeps API key out of URLs and skips thoughts and alternate candidates', async t => {
  const calls = replies(t, { candidates: [
    { content: { parts: [{ thought: true, text: 'hidden' }, { text: '메' }, { text: '모' }] } },
    { content: { parts: [{ text: 'other' }] } },
  ] });
  assert.equal(await generate({ ...args, provider: 'gemini', model: 'demo-1.1' }), '메모');
  const [call] = calls;
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/demo-1.1:generateContent');
  assert.equal(call.headers['x-goog-api-key'], args.key);
  assert.equal(call.body.systemInstruction.parts[0].text, args.system);
  assert.equal(call.body.contents[0].parts[0].text, args.prompt);
  assert.equal(call.redirect, 'error');
});

const tags = { models: [
  { name: 'hf.co/org/file:Q4' }, { model: 'qwen3:8b' }, { name: 'qwen3:8b' },
  { name: 'bge-m3:latest' }, { name: 'alias', details: { family: 'bert' } },
  { name: 'private-alias', remote_host: 'example.test' }, { name: 'model:cloud' },
  { name: 'a:13b-cloud' }, { name: 'other', remote_model: 'example' }, { name: 'text-embedding' },
] };

test('Ollama defaults to Qwen and sends notes only after confirming local completion support', async t => {
  const calls = replies(t, tags, tags, { capabilities: ['completion', 'thinking'] }, { message: { content: '로컬' } });
  assert.deepEqual(await localModels('ollama'), ['qwen3:8b', 'hf.co/org/file:Q4']);
  assert.equal(await generate({ ...args, provider: 'ollama', model: 'qwen3:8b' }), '로컬');
  assert.deepEqual(calls.map(c => c.url), ['tags', 'tags', 'show', 'chat'].map(path => 'http://127.0.0.1:11434/api/' + path));
  assert.equal(calls[0].method, 'GET');
  assert.deepEqual(calls[2].body, { model: 'qwen3:8b' });
  assert.ok(!JSON.stringify(calls).includes(args.key));
  assert.ok(calls.every(call => call.redirect === 'error'));
  const { body } = calls[3];
  assert.equal(body.stream, false);
  assert.equal(body.think, false);
  assert.equal(body.truncate, false);
  assert.equal(body.options.num_ctx, 8192);
  assert.deepEqual(body.messages, [{ role: 'system', content: args.system }, { role: 'user', content: args.prompt }]);
});

test('Ollama rejects unlisted or remote model aliases and embed-only capabilities before sending notes', async t => {
  const calls = replies(t, tags, tags, { remote_host: 'example.test' }, tags, { capabilities: ['embedding'] });
  for (const model of ['model:cloud', 'qwen3:8b', 'qwen3:8b']) {
    await assert.rejects(generate({ ...args, provider: 'ollama', model }), /로컬 대화 모델/);
  }
  assert.equal(calls.length, 5);
  assert.ok(!JSON.stringify(calls).includes(args.prompt));
});

test('LM Studio selects only chat models and uses the local OpenAI-compatible endpoint', async t => {
  const listing = { models: [{ type: 'embedding', key: 'other' }, { type: 'llm', key: 'demo' }] };
  const calls = replies(t, listing, listing, { choices: [{ message: { content: '본문' }, finish_reason: 'length' }] });
  assert.deepEqual(await localModels('lmstudio'), ['demo']);
  assert.match(await generate({ ...args, provider: 'lmstudio', model: 'demo' }), /^본문.*길이 제한/s);
  assert.equal(calls[0].url, 'http://127.0.0.1:1234/api/v1/models');
  assert.equal(calls[2].url, 'http://127.0.0.1:1234/v1/chat/completions');
  assert.ok(!JSON.stringify(calls).includes(args.key));
});

test('Unknown provider, unsafe model, missing API key and pre-aborted request make no network calls', async t => {
  const calls = replies(t);
  await assert.rejects(localModels('gemini'), /로컬/);
  await assert.rejects(generate({ ...args, provider: '__proto__' }), /지원하지/);
  await assert.rejects(generate({ ...args, provider: 'gemini', model: '../?key=value' }), /모델 이름/);
  await assert.rejects(generate({ ...args, provider: 'openai', key: '' }), /API 키/);
  await assert.rejects(generate({ ...args, provider: 'openai', signal: AbortSignal.abort(args.key) }), /취소/);
  assert.equal(calls.length, 0);
});

test('Provider errors do not leak upstream text, API keys, note content or raw transport errors', async t => {
  const secret = args.key + args.prompt;
  replies(t, new Response(secret, { status: 401 }), new Error(secret), new Response(secret), { error: secret }, {});
  for (const pattern of [/API 키/, /인터넷/, /인터넷/, /응답/, /텍스트/]) {
    await assert.rejects(generate({ ...args, provider: 'openai' }), error => {
      assert.match(error.message, pattern);
      assert.ok(!error.message.includes(args.key) && !error.message.includes(args.prompt));
      return true;
    });
  }
});
