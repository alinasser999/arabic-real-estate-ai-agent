# Supervisor: keeps `node dist/main.js` running and restarts it after any exit.
# Logs: var\worker.log (stdout) and var\worker.err.log (stderr).
$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Set-Location $root
$varDir = Join-Path $root 'var'
$log = Join-Path $varDir 'worker.log'
$errLog = Join-Path $varDir 'worker.err.log'
New-Item -ItemType Directory -Force -Path $varDir | Out-Null

# Single-instance guard: exit if another supervisor already holds the mutex.
$mutex = New-Object System.Threading.Mutex($false, 'Local\AcmeBotSupervisor')
if (-not $mutex.WaitOne(0)) { exit 0 }

function Write-Log([string]$msg, [string]$file = $log) {
  Add-Content -Path $file -Encoding UTF8 -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $msg)
}

while ($true) {
  if (-not (Test-Path (Join-Path $root 'dist\main.js'))) {
    Write-Log 'supervisor: dist/main.js missing, retrying in 60s'
    Start-Sleep -Seconds 60
    continue
  }
  Write-Log 'supervisor: starting node dist/main.js'
  & node dist/main.js 2>&1 | ForEach-Object {
    if ($_ -is [System.Management.Automation.ErrorRecord]) { Write-Log $_.ToString() $errLog }
    else { Write-Log "$_" }
  }
  Write-Log "supervisor: node exited with code $LASTEXITCODE, restarting in 10s"
  Start-Sleep -Seconds 10
}
