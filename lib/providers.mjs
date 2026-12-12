// Model identifiers are data, never base URLs. Credentials are supplied per call.
export const providers = [
  { id: 'ollama', name: 'Ollama', model: '', env: null },
  { id: 'lmstudio', name: 'LM Studio', model: '', env: null },
  { id: 'openai', name: 'OpenAI', model: 'gpt-5.4-mini', env: 'OPENAI_API_KEY' },
  { id: 'anthropic', name: 'Claude', model: 'claude-haiku-5-5', env: 'ANTHROPIC_API_KEY' },
  { id: 'gemini', name: 'Gemini', model: 'gemini-3.5-flash-lite', env: 'GEMINI_API_KEY' },
];

const ollama = 'http://127.0.0.1:11434/api';
const studio = 'http://127.0.0.1:1234';
const array = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value : '';

function providerInfo(id) {
  const info = providers.find(item => item.id === id);
  if (!info) throw new Error('지원하지 않는 AI 서비스입니다.');
  return info;
}

function statusError(status, cloud) {
  if (status === 401 || status === 403) return cloud
    ? 'API 키와 모델 사용 권한을 확인하세요.'
    : '인증이 필요한 로컬 서버는 지원하지 않습니다.';
  if (status === 429) return '요청 한도 또는 잔여 크레딧을 확인하세요.';
  if (status === 404) return '모델 이름과 서버 버전을 확인하세요.';
  if (status === 400 || status === 413 || status === 422) {
    return '모델 이름과 설정을 확인하거나 첨부 노트와 질문을 줄여 보세요.';
  }
  return `서버가 요청을 처리하지 못했습니다 (HTTP ${status}).`;
}

// Errors may echo credentials or notes. Never pass upstream messages through.
async function request(info, url, { body, headers, signal, timeout } = {}) {
  const deadline = AbortSignal.timeout(timeout ?? (info.env ? 120_000 : 300_000));
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let message;
  try {
    combined.throwIfAborted();
    const response = await fetch(url, {
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
      headers: body ? { 'content-type': 'application/json', ...headers } : {},
      redirect: 'error', signal: combined,
    });
    if (response.ok) {
      const data = await response.json();
      if (data && typeof data === 'object' && !data.error) return data;
      message = '올바른 응답을 받지 못했습니다.';
    } else {
      message = statusError(response.status, info.env);
      await response.body?.cancel();
    }
  } catch {
    if (signal?.aborted) message = '요청을 취소했습니다.';
    else if (deadline.aborted) message = '응답 대기 시간이 초과되었습니다. 입력을 줄여 보세요.';
    else message = info.env ? '인터넷 연결과 서비스 상태를 확인하세요.' : '이 PC에서 로컬 서버가 실행 중인지 확인하세요.';
  }
  throw new Error(`${info.name} · ${message}`);
}

function localChatModel(item) {
  if (!item || item.remote_host || item.remote_model || item.remote || item.cloud) return false;
  if (item.type && item.type !== 'llm') return false;
  if (array(item.capabilities).length && !item.capabilities.includes('completion')) return false;
  return !/embed|rerank|(?:^|[/:._-])(?:bge|e5|bert|xlm-roberta)(?:$|[/:._-])/i.test(item.details?.family);
}

export async function localModels(providerId, signal) {
  const info = providerInfo(providerId);
  if (info.env) throw new Error('로컬 AI 서비스만 조회할 수 있습니다.');
  const isOllama = providerId === 'ollama';
  const url = isOllama ? `${ollama}/tags` : `${studio}/api/v1/models`;
  const data = await request(info, url, { signal, timeout: 3500 });
  const ids = array(data.models).filter(localChatModel)
    .map(item => text(isOllama ? item.name || item.model : item.key))
    .filter(id => id && id.length <= 256 && !/[\s\x00-\x1f]|cloud|embed|rerank|(?:^|[/:._-])(?:bge|e5|bert)(?:$|[/:._-])/i.test(id));
  return [...new Set(ids)].sort((a, b) => Number(b === 'qwen3:8b') - Number(a === 'qwen3:8b'));
}

export async function generate({ provider, model, key, system = '', prompt, signal }) {
  const info = providerInfo(provider);
  model = text(model).trim() || info.model;
  if (!text(prompt).trim() || typeof system !== 'string') throw new Error('질문을 입력하세요.');
  if (info.env) {
    key = text(key).trim();
    if (!/^[!-~]{1,2048}$/.test(key)) throw new Error(`${info.name} API 키를 확인하세요.`);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/.test(model)) throw new Error('모델 이름을 확인하세요.');
  } else if (!(await localModels(provider, signal)).includes(model)) {
    throw new Error('사용할 수 있는 로컬 대화 모델을 다시 선택하세요.');
  }
  const post = (url, body, headers) => request(info, url, { body, headers, signal });
  const user = { role: 'user', content: prompt };
  const messages = [{ role: 'system', content: system }, user];
  let answer, limited;
  if (provider === 'openai') {
    const data = await post('https://api.openai.com/v1/responses', {
      model, instructions: system, input: prompt, store: false, max_output_tokens: 4096,
    }, { authorization: `Bearer ${key}` });
    answer = array(data.output).filter(item => item?.type === 'message')
      .flatMap(item => array(item.content)).filter(part => part?.type === 'output_text')
      .map(part => text(part.text)).join('\n');
    limited = data.status === 'incomplete';
  } else if (provider === 'anthropic') {
    const data = await post('https://api.anthropic.com/v1/messages', {
      model, system, messages: [user], max_tokens: 4096,
    }, { 'x-api-key': key, 'anthropic-version': '2026-10-21' });
    answer = array(data.content).filter(part => part?.type === 'text').map(part => text(part.text)).join('\n');
    limited = data.stop_reason === 'max_tokens';
  } else if (provider === 'gemini') {
    const data = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: 4096 },
    }, { 'x-goog-api-key': key });
    const candidate = data.candidates?.[0];
    answer = array(candidate?.content?.parts).filter(part => !part?.thought).map(part => text(part?.text)).join('');
    limited = candidate?.finishReason === 'MAX_TOKENS';
  } else if (provider === 'ollama') {
    // Check the actual alias before any note text reaches /chat.
    const details = await request(info, `${ollama}/show`, { body: { model }, signal, timeout: 15_000 });
    if (!localChatModel(details)) throw new Error('Ollama에서 로컬 대화 모델을 선택하세요.');
    const qwen3 = /qwen3(?:[:._/-]|$)/i.test(model);
    const data = await post(`${ollama}/chat`, {
      model, messages, stream: false, truncate: false,
      ...(qwen3 ? { think: false } : {}),
      options: { num_predict: 2048, ...(qwen3 ? { num_ctx: 8192 } : {}) },
    });
    answer = text(data.message?.content);
    limited = data.done_reason === 'length';
  } else if (provider === 'lmstudio') {
    const data = await post(`${studio}/v1/chat/completions`, { model, messages, stream: false, max_tokens: 2048 });
    answer = text(data.choices?.[0]?.message?.content);
    limited = data.choices?.[0]?.finish_reason === 'length';
  }
  if (!answer?.trim()) throw new Error(`${info.name} · 텍스트 응답이 없습니다. 질문을 줄이거나 모델을 변경하세요.`);
  return answer.trim() + (limited ? '\n\n[응답 길이 제한으로 일부만 표시됩니다.]' : '');
}
