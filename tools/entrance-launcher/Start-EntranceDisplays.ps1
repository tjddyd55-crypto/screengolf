#Requires -Version 5.1
<#
.SYNOPSIS
  입구 PC에서 모니터 1 QR / 모니터 2 실적 화면을 독립 실행한다.
.NOTES
  시스템 전원/BIOS 설정은 변경하지 않는다. -DryRun 으로 동작만 확인한다.
#>
[CmdletBinding()]
param(
  [string]$ConfigPath = (Join-Path $PSScriptRoot "config.json"),
  [switch]$DryRun,
  [switch]$Watch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-LauncherConfig {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    throw "설정 파일이 없습니다: $Path"
  }
  return Get-Content -LiteralPath $Path -Raw -Encoding UTF8 | ConvertFrom-Json
}

function Get-BrowserPath {
  param([string]$Preferred)
  $candidates = @()
  if ($Preferred -eq "chrome" -or $Preferred -eq "auto") {
    $candidates += @(
      "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
      "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
    )
  }
  if ($Preferred -eq "edge" -or $Preferred -eq "auto") {
    $candidates += @(
      "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
      "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
    )
  }
  foreach ($path in $candidates) {
    if ($path -and (Test-Path -LiteralPath $path)) { return $path }
  }
  throw "Chrome 또는 Edge를 찾을 수 없습니다."
}

function Get-OrderedScreens {
  param([string]$Order)
  Add-Type -AssemblyName System.Windows.Forms
  $screens = [System.Windows.Forms.Screen]::AllScreens
  if ($Order -eq "right-to-left") {
    return $screens | Sort-Object { $_.Bounds.X } -Descending
  }
  return $screens | Sort-Object { $_.Bounds.X }
}

function Get-PidFile {
  param([string]$Name)
  return Join-Path $env:TEMP "gaja-entrance-$Name.pid"
}

function Test-PidAlive {
  param([string]$PidFile)
  if (-not (Test-Path -LiteralPath $PidFile)) { return $false }
  $raw = (Get-Content -LiteralPath $PidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
  $procId = 0
  if (-not [int]::TryParse($raw, [ref]$procId)) { return $false }
  try {
    $null = Get-Process -Id $procId -ErrorAction Stop
    return $true
  } catch {
    return $false
  }
}

function Start-MonitorWindow {
  param(
    [string]$BrowserPath,
    [string]$Url,
    [object]$Screen,
    [string]$Name,
    [bool]$Kiosk,
    [switch]$DryRun
  )
  $pidFile = Get-PidFile $Name
  if (Test-PidAlive $pidFile) {
    Write-Output "[$Name] 이미 실행 중입니다."
    return
  }

  $x = [int]$Screen.Bounds.X
  $y = [int]$Screen.Bounds.Y
  $w = [int]$Screen.Bounds.Width
  $h = [int]$Screen.Bounds.Height
  $args = @(
    "--user-data-dir=$env:TEMP\gaja-entrance-$Name",
    "--window-position=$x,$y",
    "--window-size=$w,$h",
    "--no-first-run",
    "--disable-session-crashed-bubble",
    "--disable-infobars"
  )
  if ($Kiosk) {
    $args += @("--kiosk", "--app=$Url")
  } else {
    $args += @("--app=$Url")
  }

  Write-Output "[$Name] $Url @ $x,$y ${w}x${h}"
  if ($DryRun) { return }

  $proc = Start-Process -FilePath $BrowserPath -ArgumentList $args -PassThru
  Set-Content -LiteralPath $pidFile -Value $proc.Id -Encoding ASCII
}

function Start-EntranceDisplays {
  param($Config, [switch]$DryRun)
  $screens = @(Get-OrderedScreens -Order $Config.monitorOrder)
  if ($screens.Count -lt 1) { throw "모니터를 찾지 못했습니다." }

  $browser = $null
  if (-not $DryRun) {
    $browser = Get-BrowserPath -Preferred $Config.browser
  } else {
    $browser = "DRY-RUN-BROWSER"
  }

  $base = $Config.displayBaseUrl.TrimEnd("/")
  $url1 = "$base$($Config.monitor1Path)"
  $url2 = "$base$($Config.monitor2Path)"

  Start-MonitorWindow -BrowserPath $browser -Url $url1 -Screen $screens[0] -Name "monitor1" -Kiosk ([bool]$Config.kiosk) -DryRun:$DryRun

  if ($screens.Count -ge 2) {
    Start-MonitorWindow -BrowserPath $browser -Url $url2 -Screen $screens[1] -Name "monitor2" -Kiosk ([bool]$Config.kiosk) -DryRun:$DryRun
  } else {
    Write-Output "모니터가 1대뿐입니다. 2번 화면은 건너뜁니다."
  }
}

$config = Get-LauncherConfig -Path $ConfigPath
$mutex = New-Object System.Threading.Mutex($false, "Global\GajaEntranceDisplayLauncher")
$owned = $false
try {
  $owned = $mutex.WaitOne(0)
  if (-not $owned) {
    Write-Output "이미 실행 중인 런처가 있습니다."
    exit 0
  }

  Start-EntranceDisplays -Config $config -DryRun:$DryRun

  if ($Watch -and -not $DryRun) {
    $delay = [int]$config.relaunchDelaySec
    $interval = [int]$config.watchIntervalSec
    while ($true) {
      Start-Sleep -Seconds $interval
      $need1 = -not (Test-PidAlive (Get-PidFile "monitor1"))
      $need2 = -not (Test-PidAlive (Get-PidFile "monitor2"))
      if ($need1 -or $need2) {
        Start-Sleep -Seconds $delay
        Start-EntranceDisplays -Config $config
      }
    }
  }
} finally {
  if ($owned) { $mutex.ReleaseMutex() | Out-Null }
  $mutex.Dispose()
}
