/** 승인된 로컬·HTTPS 경유 응답을 비밀값 출력 없이 확인합니다. */
const endpoint = new URL(process.argv[2] || 'http://127.0.0.1:8787');
if (!(endpoint.origin === 'http://127.0.0.1:8787' || (endpoint.protocol === 'https:' && endpoint.hostname.endsWith('.trycloudflare.com')))) throw new Error('검증 대상 주소를 확인하세요.');
const headers = { Origin: process.env.ALLOWED_ORIGIN, 'Content-Type': 'application/json' };
const login = await fetch(new URL('/api/session', endpoint), {
  method: 'POST', headers,
  body: JSON.stringify(process.argv.includes('--qr') ? { qrToken: process.env.DEMO_QR_TOKEN } : { code: process.env.DEMO_ACCESS_CODE }), signal: AbortSignal.timeout(20000)
});
if (!login.ok) { console.log(JSON.stringify({ loginStatus: login.status })); process.exit(1); }
const session = await login.json();
const response = await fetch(new URL('/api/chat', endpoint), {
  method: 'POST', headers: { ...headers, Authorization: 'Bearer ' + session.token },
  body: JSON.stringify({ messages: [{ role: 'user', content: '안녕하세요. 짧게 인사해 주세요.' }] }), signal: AbortSignal.timeout(40000)
});
const body = await response.json();
console.log(JSON.stringify({ loginStatus: login.status, chatStatus: response.status, hasReply: typeof body.content === 'string' && body.content.length > 0, cors: response.headers.get('access-control-allow-origin') === process.env.ALLOWED_ORIGIN }));
await fetch(new URL('/api/logout', endpoint), { method: 'POST', headers: { ...headers, Authorization: 'Bearer ' + session.token }, body: '{}' });
if (!response.ok) process.exitCode = 1;
