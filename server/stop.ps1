<# 기능 10.1.1: 이번 시작 스크립트가 기록한 프로세스만 종료합니다. #>
$ErrorActionPreference = 'Stop'
$taskStateFile = Join-Path $PSScriptRoot '.local/processes.json'
if (!(Test-Path -LiteralPath $taskStateFile)) { Write-Output '저장된 실행 기록이 없습니다.'; return }
$taskState = Get-Content -LiteralPath $taskStateFile -Raw | ConvertFrom-Json
foreach ($taskEntry in @($taskState.tunnel, $taskState.server)) {
  $taskProcess = Get-Process -Id $taskEntry.id -ErrorAction SilentlyContinue
  if (!$taskProcess) { continue }
  if ($taskProcess.ProcessName -ne $taskEntry.name -or $taskProcess.StartTime.ToUniversalTime().ToString('o') -ne $taskEntry.started) {
    throw '프로세스 식별 정보가 바뀌어 자동 종료하지 않습니다.'
  }
  Stop-Process -Id $taskProcess.Id
}
Remove-Item -LiteralPath $taskStateFile
Write-Output '기록된 서버와 터널을 종료했습니다.'
