<#
Runs the cv-dog demo on Windows (after .\install.ps1): starts the flwrs
server, enables the scene, serves the page, and prints its address. Ctrl+C
disables the scene and stops everything.

  .\run.ps1                  the page at http://127.0.0.1:8078/
  .\run.ps1 -Open            and open it in the browser
  .\run.ps1 -Video <file>    an MJPEG recording instead of the camera (looped)
  .\run.ps1 -Rotate <deg>    turn the picture 90, 180 or 270 degrees clockwise,
                             for a camera mounted sideways or upside down
  .\run.ps1 -Bind <addr>     serve the page and the dog's commands on <addr>
                             instead of 127.0.0.1, e.g. 0.0.0.0 for every
                             network, so a screen on another machine can open
                             http://<this machine>:8078/ (no login: use it on
                             a private network only). The flwrs UI stays local.
  .\run.ps1 -Thermometer     with the thermometer (board\README.md): its plugin
                             connects to the hub on <addr>:7400. Without it,
                             the thermometer node is removed from the scene.

The Windows version of ./run: keep the two in step. Untested on Windows
(flwrs has no Windows CI yet either).
#>
[CmdletBinding()]
param(
    [switch]$Open,
    [switch]$Thermometer,
    [string]$Video = '',
    [string]$Bind = '127.0.0.1',
    [ValidateSet('0', '90', '180', '270')][string]$Rotate = '0',
    [switch]$Help
)
Set-StrictMode -Version 3
$ErrorActionPreference = 'Stop'

if ($Help) { Get-Help $PSCommandPath -Full | Out-String | Write-Host; exit 0 }

$Demo = $PSScriptRoot
$PagePort = 8078

function Die([string]$Text) { Write-Host "run: $Text" -ForegroundColor Red; exit 1 }
function Has([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }

# Python 3.8+, as install.ps1 finds it.
function Find-Python {
    foreach ($candidate in @(@('py', '-3'), @('python3'), @('python'))) {
        $exe = $candidate[0]
        if (-not (Has $exe)) { continue }
        $rest = @($candidate | Select-Object -Skip 1)
        try {
            $ver = & $exe @rest -c 'import sys; print("%d.%d" % sys.version_info[:2])' 2>$null
        } catch { continue }
        if ($LASTEXITCODE -eq 0 -and $ver -match '^(\d+)\.(\d+)$' -and
            ([int]$Matches[1] -gt 3 -or ([int]$Matches[1] -eq 3 -and [int]$Matches[2] -ge 8))) {
            return , $candidate
        }
    }
    return $null
}

$exe = Join-Path $Demo 'bin\flwrs-app.exe'
if (-not (Test-Path $exe)) { Die 'not installed: run .\install.ps1 first' }
$Python = Find-Python
if (-not $Python) { Die 'Python 3.8 or newer is needed' }
$Py = $Python[0]
$PyArgs = @($Python | Select-Object -Skip 1)
function Setup([string[]]$Arguments) {
    & $Py @($PyArgs + @('scene/setup.py') + $Arguments)
    if ($LASTEXITCODE -ne 0) { throw "scene/setup.py $($Arguments -join ' ') failed" }
}
if ($Video) { $Video = (Resolve-Path $Video).Path }

Set-Location $Demo
New-Item -ItemType Directory -Force (Join-Path $Demo '.data') | Out-Null
# The server and the page server in hidden windows of their own, so a Ctrl+C
# here reaches only this script, whose finally block disables the scene
# before it stops them.
$config = 'scene/config.toml'
if ($Thermometer) {
    Setup @('config', '.data/config.toml', $Bind)
    $config = '.data/config.toml'
}
$server = Start-Process -FilePath $exe -ArgumentList @('--config', $config) `
    -WorkingDirectory $Demo -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $Demo '.data\server.log') `
    -RedirectStandardError (Join-Path $Demo '.data\server.err.log')
$page = $null
try {
    Setup @('wait', '60')
    if ($Video) { Setup @('input-video', $Video, $Rotate) } else { Setup @('input-camera', $Rotate) }
    Setup @('listen', $Bind)
    Setup @('thermometer', $(if ($Thermometer) { 'on' } else { 'off' }))
    Setup @('enable')
    $page = Start-Process -FilePath $Py `
        -ArgumentList ($PyArgs + @('-m', 'http.server', "$PagePort", '--bind', $Bind, '--directory', $Demo)) `
        -WindowStyle Hidden -PassThru
    $url = switch -Regex ($Bind) {
        '^(0\.0\.0\.0|::)$' { "http://<this machine's address>:$PagePort/" }
        ':' { "http://[$Bind]:$PagePort/" }
        default { "http://${Bind}:$PagePort/" }
    }
    Write-Host "The dog: $url"
    Write-Host 'flwrs:   http://127.0.0.1:8077/ (the server, its scene and logs)'
    if ($Thermometer) { Write-Host "The thermometer connects to ${Bind}:7400 (remote id thermometer)." }
    Write-Host 'Ctrl+C stops.'
    if ($Open -and $Bind -notmatch '^(0\.0\.0\.0|::)$') { Start-Process $url }
    # Wait in short steps, so Ctrl+C is handled promptly.
    while (-not $server.HasExited) { Start-Sleep -Milliseconds 500 }
} finally {
    Write-Host "`nStopping…"
    try { Setup @('disable') } catch { }
    if ($page -and -not $page.HasExited) { Stop-Process -Id $page.Id -Force }
    # No console signal reaches a process in another console: a plain stop,
    # after the scene's nodes were shut down by the disable above.
    if (-not $server.HasExited) { Stop-Process -Id $server.Id -Force }
}
