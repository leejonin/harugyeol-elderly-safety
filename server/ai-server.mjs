/**
 * 기능 10.1.1: 환경변수의 키로만 OpenAI를 호출하는 1일 시연 서버.
 * 외부 기기는 HTTPS 터널을 통해 접속하며, 원본 키는 응답·로그에 넣지 않습니다.
 */
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = dirname(fileURLToPath(import.meta.url));
const MODEL = 'gpt-4o-mini';
const MAX_BODY = 48000;
const MAX_CALLS = 150;

/** 고정 길이 해시로 접속 암호를 비교합니다. */
function digest(value) { return createHash('sha256').update(value).digest(); }

/** 테스트는 별도 저장소·시계·네트워크 대역을 주입하여 원본 데이터를 분리합니다. */
export function createAiServer(env, options = {}) {
  const now = options.now || Date.now;
  const requestUpstream = options.fetch || fetch;
  const expiresAt = Date.parse(env.DEMO_EXPIRES_AT);
  const allowedOrigin = env.ALLOWED_ORIGIN;
  if (!env.OPENAI_API_KEY || !env.DEMO_ACCESS_CODE || env.DEMO_ACCESS_CODE.length < 16 || !Number.isFinite(expiresAt) || !allowedOrigin) {
    throw new Error('필수 서버 환경변수 설정을 확인하세요.');
  }
  const accessHash = digest(env.DEMO_ACCESS_CODE);
  const qrHash = env.DEMO_QR_TOKEN && env.DEMO_QR_TOKEN.length >= 32 ? digest(env.DEMO_QR_TOKEN) : null;
  const sessions = new Map();
  const loginAttempts = new Map();
  const usageFile = options.usageFile || resolve(SERVER_DIR, '.local/usage.json');
  let usage = { expiresAt, calls: 0 };
  try {
    const saved = JSON.parse(readFileSync(usageFile, 'utf8'));
    if (saved.expiresAt === expiresAt && Number.isInteger(saved.calls) && saved.calls >= 0) usage = saved;
  } catch (err) {
    if (err.code !== 'ENOENT') throw new Error('사용량 상태를 확인할 수 없어 서버를 시작하지 않습니다.');
  }
  let activeCalls = 0;
  let loginWindow = { start: now(), count: 0 };

  /** 호출 예약 수를 디스크에 먼저 저장하여 재시작해도 전체 상한을 유지합니다. */
  function reserveCall() {
    mkdirSync(dirname(usageFile), { recursive: true });
    const next = { expiresAt, calls: usage.calls + 1 };
    writeFileSync(usageFile + '.tmp', JSON.stringify(next), { mode: 0o600 });
    renameSync(usageFile + '.tmp', usageFile);
    usage = next;
  }

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    const origin = req.headers.origin;
    const send = (status, payload) => {
      if (res.writableEnded) return;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
    };
    if (origin !== allowedOrigin) return send(403, { error: '허용되지 않은 접속입니다.' });
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.writeHead(204); return res.end();
    }
    if (now() >= expiresAt) return send(410, { error: '1일 시연 이용 기간이 종료되었습니다.' });
    if (expiresAt > now() + 86400000 + 60000) return send(503, { error: '서버 이용 기간 설정을 확인해 주세요.' });
    if (req.method !== 'POST') return send(405, { error: '지원하지 않는 요청입니다.' });
    if (!['/api/session', '/api/chat', '/api/logout'].includes(req.url)) return send(404, { error: '요청 경로를 확인하세요.' });
    if ((req.headers['content-type'] || '').split(';')[0].trim() !== 'application/json') return send(415, { error: 'JSON 요청만 허용됩니다.' });
    // 비싼 네트워크 요청·본문 읽기 전에 인증 상태를 확인합니다.
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const session = sessions.get(token);
    if (req.url !== '/api/session' && (!session || session.expiresAt <= now())) {
      sessions.delete(token);
      return send(401, { error: '시연 접속 암호로 다시 연결해 주세요.' });
    }
    if (req.url === '/api/logout') {
      sessions.delete(token); return send(200, { ok: true });
    }
    if (req.url === '/api/session') {
      if (now() - loginWindow.start >= 60000) loginWindow = { start: now(), count: 0 };
      if (++loginWindow.count > 30) return send(429, { error: '접속 시도가 많습니다. 잠시 후 다시 시도하세요.' });
      // cloudflared가 설정한 단일 IP 헤더만 이용하고 임의 X-Forwarded-For는 신뢰하지 않습니다.
      const ip = req.headers['cf-connecting-ip'] || req.socket.remoteAddress;
      let attempts = loginAttempts.get(ip);
      if (!attempts || now() - attempts.start >= 60000) attempts = { start: now(), count: 0 };
      if (++attempts.count > 5) return send(429, { error: '접속 암호 입력 횟수를 초과했습니다. 1분 후 시도하세요.' });
      loginAttempts.set(ip, attempts);
    }
    let body;
    try {
      if (Number(req.headers['content-length']) > MAX_BODY) return send(413, { error: '요청 내용이 너무 깁니다.' });
      let length = 0; const chunks = [];
      for await (const chunk of req) {
        length += chunk.length;
        if (length > MAX_BODY) { send(413, { error: '요청 내용이 너무 깁니다.' }); return; }
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return send(400, { error: '요청 형식을 확인하세요.' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(400, { error: '요청 형식을 확인하세요.' });
    if (req.url === '/api/session') {
      const validCode = typeof body.code === 'string' && body.code.length <= 128 && timingSafeEqual(digest(body.code), accessHash);
      const validQr = qrHash && typeof body.qrToken === 'string' && body.qrToken.length <= 128 && timingSafeEqual(digest(body.qrToken), qrHash);
      if (!validCode && !validQr) {
        return send(401, { error: '시연 접속 암호가 맞지 않습니다.' });
      }
      for (const [key, value] of sessions) if (value.expiresAt <= now()) sessions.delete(key);
      if (sessions.size >= 100) return send(429, { error: '현재 접속 인원이 많습니다.' });
      const newToken = randomBytes(32).toString('base64url');
      const sessionExpiry = Math.min(now() + 3600000, expiresAt);
      sessions.set(newToken, { expiresAt: sessionExpiry, window: now(), count: 0 });
      return send(200, { token: newToken, expiresAt: sessionExpiry });
    }
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 21) return send(400, { error: '대화 개수를 확인하세요.' });
    let total = 0;
    for (const message of body.messages) {
      if (!message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string' || message.content.length > (message.role === 'system' ? 16000 : 2000)) {
        return send(400, { error: '대화 내용이 너무 길거나 형식이 올바르지 않습니다.' });
      }
      total += message.content.length;
    }
    if (total > 22000) return send(413, { error: '대화 내용이 너무 깁니다. 새 대화를 시작해 주세요.' });
    if (now() - session.window >= 60000) { session.window = now(); session.count = 0; }
    if (session.count >= 6 || activeCalls >= 2 || usage.calls >= MAX_CALLS) return send(429, { error: '시연 요청 한도에 도달했습니다. 잠시 후 다시 시도하세요.' });
    try { reserveCall(); } catch { return send(503, { error: '사용량 저장에 실패하여 요청을 중단했습니다.' }); }
    session.count++; activeCalls++;
    try {
      const upstream = await requestUpstream('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.OPENAI_API_KEY },
        body: JSON.stringify({ model: MODEL, messages: body.messages, temperature: 0.5, max_tokens: 500 }),
        signal: AbortSignal.timeout(30000),
      });
      if (!upstream.ok) {
        await upstream.body?.cancel();
        return send(upstream.status === 429 ? 429 : 502, { error: upstream.status === 429 ? 'AI 서비스 이용 한도에 도달했습니다.' : 'AI 서비스에 연결하지 못했습니다.' });
      }
      const result = await upstream.json();
      const content = result.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) return send(502, { error: 'AI 응답을 받지 못했습니다.' });
      // 상위 서비스의 원본 오류·요청 헤더를 응답하거나 로그로 출력하지 않습니다.
      return send(200, { content: content.slice(0, 8000) });
    } catch { return send(502, { error: 'AI 연결이 지연되거나 중단되었습니다.' }); }
    finally { activeCalls--; }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const server = createAiServer(process.env);
    server.requestTimeout = 35000; server.headersTimeout = 10000;
    server.on('error', () => { console.error('서버 시작 실패: 포트 및 실행 상태를 확인하세요.'); process.exitCode = 1; });
    server.listen(Number(process.env.PORT || 8787), '127.0.0.1', () => console.log('하루결 AI 서버 준비 완료 (127.0.0.1)'));
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
