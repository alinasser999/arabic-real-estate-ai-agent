# Acme bot on Windows (auto-start, auto-restart)

Runs `node dist/main.js` through a supervisor (`run-bot.ps1`) under a per-user Scheduled Task named `AcmeBot`. No admin rights needed.

- **Install / تثبيت:** `powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows\install-task.ps1` then `Start-ScheduledTask AcmeBot`
- **Uninstall / إلغاء التثبيت:** `powershell -NoProfile -ExecutionPolicy Bypass -File deploy\windows\uninstall-task.ps1`
- **Status / الحالة:** `Get-ScheduledTask AcmeBot` and `Invoke-RestMethod http://127.0.0.1:3000/health`
- **Logs / السجلات:** `var\worker.log` (stdout) and `var\worker.err.log` (stderr), with supervisor start/exit lines.
- **Power / الطاقة:** laptop sleep must be disabled while plugged in. Document only, not run by the scripts: `powercfg /change standby-timeout-ac 0`
  (ar) يجب تعطيل وضع السكون أثناء التوصيل بالكهرباء.
