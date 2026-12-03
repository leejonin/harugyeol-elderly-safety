<# 기능 10.1.1: 비밀 환경변수로 로컬 서버와 HTTPS 시연 터널을 숨김 실행합니다. #>
$ErrorActionPreference = 'Stop'
$taskProjectRoot = Split-Path -Parent $PSScriptRoot
$taskLocalDir = Join-Path $PSScriptRoot '.local'
$taskEnvFile = Join-Path $taskProjectRoot '.env.server.local'
$taskTunnelExe = Join-Path $taskLocalDir 'cloudflared.exe'
$taskStateFile = Join-Path $taskLocalDir 'processes.json'
if (!(Test-Path -LiteralPath $taskEnvFile)) { throw '로컬 서버 환경변수 파일 .env.server.local이 필요합니다.' }
if (!(Test-Path -LiteralPath $taskTunnelExe)) { throw '공식 cloudflared 실행 파일을 server/.local/cloudflared.exe에 준비하세요.' }
if (Test-Path -LiteralPath $taskStateFile) {
  $taskPrevious = Get-Content -LiteralPath $taskStateFile -Raw | ConvertFrom-Json
  foreach ($taskEntry in @($taskPrevious.server, $taskPrevious.tunnel)) {
    if (Get-Process -Id $taskEntry.id -ErrorAction SilentlyContinue) { throw '기존 실행 기록이 있습니다. server/stop.ps1로 확인 후 종료하세요.' }
  }
}
$taskNodeExe = (Get-Command node -ErrorAction Stop).Source
$taskServerFile = Join-Path $PSScriptRoot 'ai-server.mjs'
$taskApi = Start-Process -FilePath $taskNodeExe -ArgumentList @('--env-file="' + $taskEnvFile + '"', '"' + $taskServerFile + '"') -WorkingDirectory $taskProjectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskLocalDir 'server.out.log') -RedirectStandardError (Join-Path $taskLocalDir 'server.err.log')
Start-Sleep -Milliseconds 500
$taskApi.Refresh()
if ($taskApi.HasExited) { throw '서버 시작에 실패했습니다. server/.local/server.err.log를 확인하세요.' }
try {
  $taskTunnel = Start-Process -FilePath $taskTunnelExe -ArgumentList @('tunnel','--no-autoupdate','--url','http://127.0.0.1:8787','--protocol','http2') -WorkingDirectory $taskProjectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskLocalDir 'tunnel.out.log') -RedirectStandardError (Join-Path $taskLocalDir 'tunnel.err.log')
} catch { Stop-Process -Id $taskApi.Id; throw }
@{
  server = @{ id = $taskApi.Id; started = $taskApi.StartTime.ToUniversalTime().ToString('o'); name = $taskApi.ProcessName }
  tunnel = @{ id = $taskTunnel.Id; started = $taskTunnel.StartTime.ToUniversalTime().ToString('o'); name = $taskTunnel.ProcessName }
} | ConvertTo-Json | Set-Content -LiteralPath $taskStateFile -Encoding utf8
Write-Output '서버와 터널을 실행했습니다. 터널 로그의 HTTPS 주소를 사이트 설정과 대조하세요.'
