#Requires -Version 5.1
[CmdletBinding()]
param(
  [switch]$DryRun
)

$script = Join-Path $PSScriptRoot "Start-EntranceDisplays.ps1"
$startup = [Environment]::GetFolderPath("Startup")
$shortcutPath = Join-Path $startup "GajaEntranceDisplays.lnk"
$target = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Watch"

Write-Output "자동 실행 바로가기: $shortcutPath"
Write-Output "대상: $target $arguments"

if ($DryRun) { return }

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $target
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Output "로그인 시 자동 실행을 등록했습니다."
