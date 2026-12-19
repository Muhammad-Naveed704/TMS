param(
    [string]$ExePath = (Join-Path $PSScriptRoot '..\build\windows\x64\runner\Release\FleetPulse.exe'),
    [string]$ShortcutPath = (Join-Path ([Environment]::GetFolderPath('Desktop')) 'FleetPulse.lnk')
)

$resolvedExe = (Resolve-Path -LiteralPath $ExePath -ErrorAction Stop).Path
if ([IO.Path]::GetExtension($resolvedExe) -ne '.exe') {
    throw 'The target must be a FleetPulse Windows executable.'
}

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($ShortcutPath)
$shortcut.TargetPath = $resolvedExe
$shortcut.WorkingDirectory = [IO.Path]::GetDirectoryName($resolvedExe)
$shortcut.IconLocation = "$resolvedExe,0"
$shortcut.Description = 'FleetPulse Transport Management System'
$shortcut.Save()
Write-Host "Created $ShortcutPath"
