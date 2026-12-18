/** 기능 10.1.1: 기존 화면 보존·QR 인증 진입·인증값 비저장을 격리 검증합니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../js/llm/qr-entry.js', import.meta.url), 'utf8');
const llmSource = readFileSync(new URL('../js/llm/harugyeol-llm.js', import.meta.url), 'utf8');
const TOKEN = 'test-private-qr-token-with-at-least-32-characters';

/** 원본 브라우저 데이터 없이 진입 처리와 호출만 관찰하는 대역을 만듭니다. */
async function runEntry(hash, { existing = null, fail = false } = {}) {
  const events = [];
  let session = existing;
  const location = { hash, pathname: '/harugyeol-elderly-safety/chat.html', search: '?v=test' };
  const scope = { window: {
    location,
    history: { replaceState(a, b, value) { events.push(['clear', value]); location.hash = ''; } },
    document: {
      createElement() { return {}; },
      body: { appendChild(script) { events.push(['script', script.src]); } }
    },
    alert(message) { events.push(['alert', message]); },
    Harugyeol: {
      Common: { getSession: () => session, setSession(value) { session = value; events.push(['login', value.userId]); } },
      Data: { getStore: () => ({}), findUserByLoginKey: () => ({ id: 'guardian-test', name: '가족 시연', role: '가족' }) },
      LLM: {
        connectQrToken(token) { assert.equal(location.hash, ''); assert.equal(token, TOKEN); events.push(['auth']); return fail ? Promise.reject(Error('인증 실패')) : Promise.resolve(); },
        saveConfig(config) { assert.equal(config.forceMock, false); events.push(['settings']); }
      }
    }
  } };
  vm.runInNewContext(source, scope);
  await new Promise(resolve => setImmediate(resolve));
  return { events, session };
}

test('normal entry loads original chat without auto-login', async () => {
  const result = await runEntry('');
  assert.equal(result.session, null);
  assert.deepEqual(result.events, [['script', 'js/pages/chat.js?v=20261203c']]);
});

test('QR entry removes fragment before request and authenticates new demo user', async () => {
  const result = await runEntry('#demo-qr=' + TOKEN);
  assert.deepEqual(result.events.map(event => event[0]), ['clear', 'auth', 'login', 'settings', 'script']);
  assert.ok(!JSON.stringify(result.events).includes(TOKEN));
  assert.equal(result.session.userId, 'guardian-test');
});

test('QR entry preserves existing user; invalid credential does not create a user', async () => {
  const result = await runEntry('#demo-qr=' + TOKEN, { existing: { userId: 'facility-test' } });
  assert.equal(result.session.userId, 'facility-test');
  assert.ok(!result.events.some(event => event[0] === 'login'));
  const failed = await runEntry('#demo-qr=' + TOKEN, { fail: true });
  assert.equal(failed.session, null);
  assert.ok(failed.events.some(event => event[0] === 'alert'));
});

test('client sends QR token once and stores only returned session', async () => {
  const values = new Map();
  let request;
  const scope = { window: {
    Harugyeol: { Common: { DEFAULT_LLM_SERVER_URL: 'https://test.invalid' } },
    localStorage: { getItem: () => null },
    sessionStorage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) }
  }, fetch: async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ token: 'test-session-only', expiresAt: Date.now() + 60000 }) };
  } };
  vm.runInNewContext(llmSource, scope);
  await scope.window.Harugyeol.LLM.connectQrToken(TOKEN);
  assert.equal(request.url, 'https://test.invalid/api/session');
  assert.equal(JSON.parse(request.options.body).qrToken, TOKEN);
  assert.ok(!JSON.stringify([...values]).includes(TOKEN));
  assert.equal(scope.window.Harugyeol.LLM.getConfig().sessionToken, 'test-session-only');
});
