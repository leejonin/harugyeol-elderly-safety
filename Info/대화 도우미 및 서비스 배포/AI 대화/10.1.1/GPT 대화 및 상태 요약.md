# 10.1.1 GPT 대화 및 상태 요약

- 문서 초기 생성 일시: 2026-10-15 12:04 KST
- 문서 수정 일시: 2026-12-03 11:57:32 KST

## 1. 개요

접근 가능한 대상 어르신을 선택해 AI 도우미와 대화하고 사용자가 명시적으로 요청할 때 상태 요약을 생성하는 기능입니다.

## 2. 용어 정의

- GPT 대화: 접속 암호로 인증된 브라우저가 로컬 서버의 OpenAI 연결을 통해 사용하는 대화입니다.
- 목 응답: API 키가 없거나 목 모드가 켜졌을 때 로컬 규칙으로 생성하는 시연 응답입니다.
- 상태 요약: 식사·수면·기분·몸 상태·추가 확인 항목을 대화에서 확인된 내용만으로 정리한 결과입니다.

## 3. 개념 설명

사용자는 접근 가능한 어르신을 선택하고 대화할 수 있습니다. 운영자가 전달한 시연 접속 암호로 서버에 인증한 후 AI 대화를 사용합니다. API 키는 운영자 PC의 서버 환경변수에만 보관합니다. 모의 응답 선택·미인증·API 연결 실패 시 모의 응답을 사용합니다. 상태 요약은 명시적으로 요청한 경우에만 생성하고 대화·요약은 기기별 브라우저에 저장합니다.

합성 CSV 시연(E001) 요약·규칙 분석 결과는 `sessionStorage` 스냅샷으로 AI 대화 시스템 프롬프트에 `[CSV 시연·규칙 분석 참고]` 블록으로 전달됩니다. CSV 시연·생활패턴 화면에서 CSV를 로드하면 스냅샷이 갱신되고, AI 대화 설정에서 「CSV 참고 갱신」으로 HTTP 환경에서 직접 불러올 수 있습니다.

사용자가 「10월 11일 생활패턴 분석 보고서」 등 **보고서·리포트·제출+날짜**를 요청하면 OpenAI 호출 전에 `js/chat-csv-context.js`가 CSV 행을 확보하고 규칙 분석을 포함한 **일별 마크다운 보고서**를 생성합니다. 답변 아래 **문서 미리보기**와 **다운로드(.md)** 를 제공하며, CSV 시연 기간(2026-10-01~14) 밖·잘못된 날짜는 오류 안내합니다. 합성 시연·공식 제출 아님.

## 4. 현재 구현 상태

- 상태: **구현 완료**
- 실제 동작: 대상자 선택, 대화 저장·초기화, 시연 접속 암호 인증, 서버 경유 AI 호출, 미인증·호출 실패 시 모의 응답 및 명시적 상태 요약을 제공합니다.
- 제한: 접속 암호를 공유하는 1일 시연 서버이며 운영자 PC가 켜져 있어야 합니다. 운영 DB·개별 사용자 신원 확인·의료 판단·안전 확정 기능은 없습니다. 서버 만료는 OpenAI 키 자체의 폐기와 별개입니다.
- 주요 코드 경로: `chat.html`, `js/pages/chat.js`, `js/chat-csv-context.js`, `js/csv-demo.js`, `js/pattern-analysis.js`, `js/llm/harugyeol-llm.js`, `js/common.js`, `js/data.js`
- 참고 경로: `js/llm/engine.js`, `js/llm/openai-backend.js`, `js/llm/mock-backend.js`, `js/prompts/harugyeol-assistant.js`는 모듈형 구현 파일이며 현재 `chat.html`은 통합본 `js/llm/harugyeol-llm.js`를 로드합니다.

## 5. 수정한 작업 전후 내용

- 수정 전: 기능 문서 미작성
- 수정 후: API 키 입력 시 OpenAI API 호출, 미입력 시 목 응답, 오류 시 목 폴백 및 상태 요약의 실제 동작과 저장·보안 제한을 기록
- 변경 이유: GPT 연결 조건과 목 응답 범위를 코드 동작에 맞게 최초 문서화
- 관련 파일: `chat.html`, `js/pages/chat.js`, `js/llm/harugyeol-llm.js`, `js/common.js`, `js/data.js`

## 6. 기능 ID 및 관련 기능 ID

- 기능 ID: `10.1.1`
- 관련 기능 ID: `2.1.2`, `2.2.3`, `8.1.2`, `8.3.2`, `10.1.2`

## 7. 2026-12-03 서버 환경변수 연결

- 지시자: 이종인 / 작업자: GPT-6 (Codex, 세부 모델 식별자 미확인)
- 목적: 외부 PC·휴대폰에서도 키 원문을 받지 않고 AI 대화를 사용한다.
- 목표: 운영자 PC의 환경변수 보관, 접속 암호 인증, 제한된 AI 호출, HTTPS 터널 및 Pages 재배포를 확인한다.
- 변경 전: 브라우저가 개별 API 키를 저장하고 OpenAI를 직접 호출했다. 기본 키 하드코딩 시도는 자동 승인 검토가 거부하여 배포되지 않았다.
- 변경 후: 서버에서만 `OPENAI_API_KEY`를 읽는다. 브라우저의 기존 API 키 입력은 시연 접속 암호 인증으로 바뀌었다. 실제 API 키를 읽거나 전송하지 않는다.
- 기술: Node.js v24.18.0 내장 HTTP·Fetch·Crypto·FileSystem, cloudflared 2026.11.2, 기존 일반 JavaScript·Web Storage·Fetch, 모델 gpt-4o-mini.

### 실제 호출과 상태 변경

`server/ai-server.mjs`의 `createAiServer(env, options)`는 서버 환경변수를 받아 HTTP 서버를 반환한다. 운영 실행은 127.0.0.1:8787에만 바인딩한다. `POST /api/session`은 시연 접속 암호의 SHA-256 고정 길이 해시를 시간 차이가 드러나지 않는 비교 함수로 확인하고 무작위 세션을 발급한다. `POST /api/chat`은 세션·origin·만료·본문·횟수를 확인한 뒤 OpenAI를 호출한다. `POST /api/logout`은 세션을 제거한다. API 키는 원본 오류·로그·응답에 넣지 않는다.

```js
const upstream = await requestUpstream('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.OPENAI_API_KEY },
  body: JSON.stringify({ model: MODEL, messages: body.messages, temperature: 0.5, max_tokens: 500 }),
  signal: AbortSignal.timeout(30000),
});
```

위 코드는 실제 서버 구현 발췌다. `env.OPENAI_API_KEY`는 Git에서 제외한 `.env.server.local`을 Node의 `--env-file` 옵션으로 읽는다. 세션은 최대 1시간이며 전체 시연의 절대 종료 시각을 넘지 못한다. 세션당 분당 6회, 동시 호출 2개, 디스크에 저장한 전체 호출 150회를 제한한다. API 키의 공급자 측 자동 폐기 기능은 구현하지 않았다.

브라우저 `connect(code)`는 접속 암호를 서버 인증 요청에만 쓰고 저장하지 않는다. 받은 세션은 sessionStorage에만 저장한다. `chat()`은 서버로 전송할 최근 대화를 20개·메시지당 2,000자·전체 22,000자 한도 안으로 구성하며 서버가 다시 검증한다. 과거 CSV 보고서 원본 및 화면 대화는 바꾸지 않는다. `saveConfig()`는 모의 응답 여부만 localStorage에 저장하여 과거 키 필드를 재저장하지 않는다.

- 실제 서버 응답은 성공 결과의 content만 전달한다. 공급자 오류 원문은 일반 안내로 치환한다.
- 시연 접속 암호는 공유 암호 인증이며 사용자별 신원 확인 기능은 아니다. 암호를 받은 사람은 정해진 한도 내에서 호출할 수 있다.
- CORS는 GitHub Pages origin만 허용하지만 인증을 대신하지 않는다.
- PC 종료·절전 또는 터널 종료 시 연결이 끊어진다. 임시 터널 재시작으로 주소가 바뀌면 공개 서버 주소 갱신과 재배포가 필요하다.
- 계획: [서버 방식으로 변경한 계획](../../../plan/2026-12-03/113258_AI키_기본값_적용_재배포_plan.md)
- 작업 기록: [서버 환경변수 연결](day/2026-12-03_115732_10.1.1_서버환경변수연결.md)
