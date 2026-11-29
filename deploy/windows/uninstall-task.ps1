# Removes the "AcmeBot" Scheduled Task and stops its supervisor and bot worker.
$ErrorActionPreference = 'Stop'
if (Get-ScheduledTask -TaskName 'AcmeBot' -ErrorAction SilentlyContinue) {
  Stop-ScheduledTask -TaskName 'AcmeBot' -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName 'AcmeBot' -Confirm:$false
  Write-Output 'Removed task AcmeBot.'
} else {
  Write-Output 'Task AcmeBot not found.'
}
# Stop any supervisor and the node worker it started.
$supervisors = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*run-bot.ps1*' }
foreach ($s in $supervisors) {
  Get-CimInstance Win32_Process -Filter "ParentProcessId=$($s.ProcessId)" |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Stop-Process -Id $s.ProcessId -Force -ErrorAction SilentlyContinue
  Write-Output "Stopped supervisor PID $($s.ProcessId)."
}
