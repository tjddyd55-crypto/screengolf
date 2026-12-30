#Requires -Version 5.1
[CmdletBinding()]
param(
  [switch]$DryRun
)

$startup = [Environment]::GetFolderPath("Startup")
$shortcutPath = Join-Path $startup "GajaEntranceDisplays.lnk"
Write-Output "자동 실행 바로가기: $shortcutPath"

if ($DryRun) { return }

if (Test-Path -LiteralPath $shortcutPath) {
  Remove-Item -LiteralPath $shortcutPath -Force
  Write-Output "자동 실행을 해제했습니다."
} else {
  Write-Output "등록된 자동 실행이 없습니다."
}
