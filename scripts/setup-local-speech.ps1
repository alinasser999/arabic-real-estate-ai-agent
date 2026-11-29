param(
  [string]$PythonPath,
  [switch]$DownloadModel
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$venvPath = Join-Path $projectRoot '.venv-speech'
$venvPython = Join-Path $venvPath 'Scripts/python.exe'

Push-Location $projectRoot
try {
  if (-not (Test-Path -LiteralPath $venvPython)) {
    if (-not $PythonPath) {
      $pythonCommand = Get-Command python.exe -ErrorAction SilentlyContinue
      if ($pythonCommand) {
        $PythonPath = $pythonCommand.Source
      } else {
        $pythonLauncher = Get-Command py.exe -ErrorAction SilentlyContinue
        if ($pythonLauncher) {
          & $pythonLauncher.Source -3.11 -m venv $venvPath
        } else {
          throw 'Python 3.11+ was not found. Install Python, then rerun with -PythonPath <python.exe>.'
        }
      }
    }
    if ($PythonPath) {
      if (-not (Test-Path -LiteralPath $PythonPath)) { throw "Python executable not found: $PythonPath" }
      & $PythonPath -m venv $venvPath
    }
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the private speech virtual environment.' }
  }

  & $venvPython -m pip install --disable-pip-version-check -r requirements-speech.txt
  if ($LASTEXITCODE -ne 0) { throw 'Could not install faster-whisper into .venv-speech.' }

  if ($DownloadModel) {
    New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot 'var/speech-models') | Out-Null
    & $venvPython -c 'from faster_whisper import WhisperModel; WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4, num_workers=1, download_root="var/speech-models")'
    if ($LASTEXITCODE -ne 0) { throw 'Could not download/load the small Arabic-capable Whisper model. Check the network and rerun.' }
  }

  Write-Output 'Local speech setup is ready.'
  if (-not $DownloadModel) { Write-Output 'Run this script again with -DownloadModel to cache the model before the first voice message.' }
} finally {
  Pop-Location
}
