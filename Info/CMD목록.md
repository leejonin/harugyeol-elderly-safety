# CMD 목록

- 버전: v0.0.0
- 최초 작성·수정 일시: 2026-12-03 11:59:44 (KST)
- 최근 수정 일시: 2026-12-03 11:59:44 (KST)
- 지시자: 이종인
- 작업자: GPT-6 (Codex, 세부 모델 식별자 미확인)
- 관련 기능: GPT 대화·서버 연결 10.1.1, 정적 배포 10.2.1

## AI 시연 서버·HTTPS 터널 — 10.1.1

프로젝트 루트의 PowerShell에서 실행한다. Node.js v24.18.0, Git에서 제외된 `.env.server.local`, 공식 `server/.local/cloudflared.exe`가 필요하다. API 키·접속 암호를 명령행에 붙이지 않는다.

### 시작

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File server/start.ps1
```

### 가동

시작 명령이 서버와 터널을 숨김 백그라운드로 실행한다. 이미 실행 중이면 중복 시작하지 않는다. PC와 두 프로세스가 켜져 있어야 다른 기기에서 접속할 수 있다.

### 상태

```powershell
Get-Content server/.local/processes.json
Get-Content server/.local/tunnel.err.log -Tail 15
```

첫 파일의 프로세스 번호를 작업 관리자 또는 `Get-Process -Id <번호>`로 확인한다. 터널의 연결 로그가 있어도 실제 AI 호출 성공을 뜻하지 않는다. 허용된 시연 암호로만 다음 검증을 수행한다. 서버는 검증 요청도 전체 호출 수에 포함한다.

```powershell
node --env-file=.env.server.local server/verify-live.mjs
```

외부 주소 확인에는 같은 명령의 마지막 인수로 현재 HTTPS 서버 주소를 넣는다. 공개 주소는 `js/common.js`의 `DEFAULT_LLM_SERVER_URL`에서 확인한다. 출력에는 키·접속 암호·세션을 포함하지 않는다.

### 정지

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File server/stop.ps1
```

### 종료

정지와 같은 명령이다. 기록된 프로세스의 이름·시작 시각이 일치할 때만 서버와 터널을 종료한다. 키·암호·만료 설정·사용량 파일은 삭제하지 않는다. 다시 시작해도 기존 만료 시각과 전체 호출 수는 유지한다.

## GitHub Pages 상태 — 10.2.1

프로젝트 루트에서 GitHub CLI 인증이 필요하다. 공개 웹 파일만 Actions 배포에 포함된다.

- 시작·가동: main에 승인된 변경을 push하면 자동 실행한다. 이 문서의 명령을 읽었다는 이유로 자동 push하지 않는다.
- 상태:

```powershell
gh run list --workflow pages.yml --limit 3
```

- 정지·종료: 배포된 정적 사이트에는 상시 로컬 프로세스가 없다. 사이트 공개 중단은 별도 설정 변경이므로 여기서 실행하지 않는다. AI만 중단하려면 위 로컬 서버 정지 명령을 사용한다.
