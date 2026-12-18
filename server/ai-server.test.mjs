/** 기능 10.1.1 보안 경계 검증: 가짜 키·격리 파일·테스트 네트워크만 사용합니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAiServer } from './ai-server.mjs';

const ORIGIN = 'https://leejonin.github.io';
const CODE = 'test-access-code-123456';
const QR_TOKEN = 'test-private-qr-token-with-at-least-32-characters';

/** 원본 환경변수·저장소·외부 API와 분리된 테스트 서버를 만듭니다. */
async function fixture(t, overrides = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'harugyeol-server-test-'));
  let clock = Date.now();
  const expiresAt = clock + 86400000;
  let calls = 0;
  let lastBody;
  const env = { OPENAI_API_KEY: 'test-upstream-secret', DEMO_ACCESS_CODE: CODE, DEMO_QR_TOKEN: QR_TOKEN, DEMO_EXPIRES_AT: new Date(expiresAt).toISOString(), ALLOWED_ORIGIN: ORIGIN };
  const usageFile = join(directory, 'usage.json');
  if (overrides.used) writeFileSync(usageFile, JSON.stringify({ expiresAt, calls: overrides.used }));
  const server = createAiServer(env, {
    now: () => clock, usageFile,
    fetch: async (url, options) => {
      calls++; lastBody = JSON.parse(options.body);
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(options.headers.Authorization, 'Bearer test-upstream-secret');
      if (overrides.failure) throw new Error('test-upstream-secret');
      return new Response(JSON.stringify({ choices: [{ message: { content: '테스트 응답' } }] }), { status: 200 });
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    // 이번 테스트가 생성한 고정 디렉터리의 파일만 정리합니다. 재귀 삭제는 사용하지 않습니다.
    for (const name of readdirSync(directory)) unlinkSync(join(directory, name));
    rmdirSync(directory);
  });
  async function request(path, body = {}, token = '', origin = ORIGIN, method = 'POST') {
    return fetch(url + path, { method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(method !== 'GET' && method !== 'OPTIONS' ? { body: JSON.stringify(body) } : {}) });
  }
  async function login() {
    const res = await request('/api/session', { code: CODE }); assert.equal(res.status, 200);
    return (await res.json()).token;
  }
  return { request, login, calls: () => calls, lastBody: () => lastBody, advance: amount => { clock += amount; } };
}

test('origin, method, session and input validation reject before OpenAI', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/api/chat')).status, 401);
  assert.equal((await f.request('/api/chat', {}, '', 'https://evil.invalid')).status, 403);
  assert.equal((await f.request('/api/session', {}, '', ORIGIN, 'GET')).status, 405);
  assert.equal((await f.request('/api/session', { code: 'wrong' })).status, 401);
  const preflight = await f.request('/api/chat', {}, '', ORIGIN, 'OPTIONS');
  assert.equal(preflight.status, 204); assert.equal(preflight.headers.get('access-control-allow-origin'), ORIGIN);
  const token = await f.login();
  assert.equal((await f.request('/api/chat', { messages: [{ role: 'tool', content: 'bad' }] }, token)).status, 400);
  assert.equal((await f.request('/api/chat', { messages: [{ role: 'user', content: 'a'.repeat(2001) }] }, token)).status, 400);
  assert.equal((await f.request('/api/chat', { messages: Array(22).fill({ role: 'user', content: 'a' }) }, token)).status, 400);
  assert.equal((await f.request('/api/chat', { padding: 'a'.repeat(50000) }, token)).status, 413);
  assert.equal(f.calls(), 0);
});

test('model and output limits are server-controlled; logout revokes session', async t => {
  const f = await fixture(t), token = await f.login();
  const result = await f.request('/api/chat', { model: 'untrusted', max_tokens: 99999, messages: [{ role: 'user', content: 'hi' }] }, token);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).content, '테스트 응답');
  assert.equal(f.lastBody().model, 'gpt-4o-mini'); assert.equal(f.lastBody().max_tokens, 500);
  assert.equal((await f.request('/api/logout', {}, token)).status, 200);
  assert.equal((await f.request('/api/chat', {}, token)).status, 401);
});

test('private QR token authenticates; altered token is denied and legacy password still works', async t => {
  const f = await fixture(t);
  assert.equal((await f.request('/api/session', { qrToken: QR_TOKEN + 'wrong' })).status, 401);
  const qrLogin = await f.request('/api/session', { qrToken: QR_TOKEN });
  assert.equal(qrLogin.status, 200);
  const data = await qrLogin.json();
  assert.ok(data.token && data.token !== QR_TOKEN);
  assert.equal((await f.request('/api/chat', { messages: [{ role: 'user', content: 'hi' }] }, data.token)).status, 200);
  assert.ok(await f.login());
});

test('login rate, session expiration, and server expiration are enforced', async t => {
  const f = await fixture(t), token = await f.login();
  for (let i = 0; i < 4; i++) assert.equal((await f.request('/api/session', { code: 'wrong' })).status, 401);
  assert.equal((await f.request('/api/session', { code: CODE })).status, 429);
  f.advance(3600001);
  assert.equal((await f.request('/api/chat', {}, token)).status, 401);
  f.advance(86400000);
  assert.equal((await f.request('/api/session', { code: CODE })).status, 410);
  assert.equal(f.calls(), 0);
});

test('six requests per minute, persisted total quota, sanitized upstream failure', async t => {
  const f = await fixture(t), token = await f.login();
  for (let i = 0; i < 6; i++) assert.equal((await f.request('/api/chat', { messages: [{ role: 'user', content: 'hi' }] }, token)).status, 200);
  assert.equal((await f.request('/api/chat', { messages: [{ role: 'user', content: 'hi' }] }, token)).status, 429);
  assert.equal(f.calls(), 6);
  const limited = await fixture(t, { used: 150 }), limitedToken = await limited.login();
  assert.equal((await limited.request('/api/chat', { messages: [{ role: 'user', content: 'hi' }] }, limitedToken)).status, 429);
  assert.equal(limited.calls(), 0);
  const failed = await fixture(t, { failure: true }), failedToken = await failed.login();
  const response = await failed.request('/api/chat', { messages: [{ role: 'user', content: 'hi' }] }, failedToken);
  assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('test-upstream-secret'));
});
