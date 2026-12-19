# Regenerate the native FleetPulse launcher artwork on Windows.
$ErrorActionPreference = 'Stop'
# PowerShell 7 ships System.Drawing.Common; Windows PowerShell 5.1 has System.Drawing.
try { Add-Type -AssemblyName System.Drawing.Common } catch { Add-Type -AssemblyName System.Drawing }
$appRoot = Split-Path -Parent $PSScriptRoot

function Write-LauncherIcon([string] $target, [int] $pixels) {
    $bitmap = [System.Drawing.Bitmap]::new($pixels, $pixels, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $tile = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $orangeBrush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml('#BF421B'))
    $cab = [System.Drawing.Drawing2D.GraphicsPath]::new()
    try {
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.Clear([System.Drawing.ColorTranslator]::FromHtml('#103C34'))
        $graphics.ScaleTransform($pixels / 1024.0, $pixels / 1024.0)
        $tile.AddArc(180, 180, 290, 290, 180, 90)
        $tile.AddArc(554, 180, 290, 290, 270, 90)
        $tile.AddArc(554, 554, 290, 290, 0, 90)
        $tile.AddArc(180, 554, 290, 290, 90, 90)
        $tile.CloseFigure()
        $graphics.FillPath($orangeBrush, $tile)
        $white = [System.Drawing.Brushes]::White
        $graphics.FillRectangle($white, 314, 394, 254, 176)
        $cab.AddLines([System.Drawing.Point[]] @(
            [System.Drawing.Point]::new(580, 450), [System.Drawing.Point]::new(650, 450),
            [System.Drawing.Point]::new(714, 514), [System.Drawing.Point]::new(714, 574),
            [System.Drawing.Point]::new(580, 574)
        ))
        $cab.CloseFigure()
        $graphics.FillPath($white, $cab)
        $graphics.FillRectangle($orangeBrush, 602, 471, 44, 28)
        foreach ($x in @(342, 614)) {
            $graphics.FillEllipse($orangeBrush, $x, 538, 95, 95)
            $graphics.FillEllipse($white, ($x + 10), 548, 75, 75)
            $graphics.FillEllipse($orangeBrush, ($x + 32), 570, 31, 31)
        }
        $bitmap.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $cab.Dispose()
        $orangeBrush.Dispose()
        $tile.Dispose()
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}

$catalog = Join-Path $appRoot 'ios/Runner/Assets.xcassets/AppIcon.appiconset'
$images = (Get-Content -LiteralPath (Join-Path $catalog 'Contents.json') -Raw | ConvertFrom-Json).images
foreach ($image in $images) {
    if ($image.filename -notmatch '^Icon-App-[0-9.x@]+\.png$') { throw 'Unexpected icon filename' }
    $size = [double]::Parse($image.size.Split('x')[0], [Globalization.CultureInfo]::InvariantCulture)
    $scale = [int] $image.scale.TrimEnd('x')
    Write-LauncherIcon (Join-Path $catalog $image.filename) ([int] ($size * $scale))
}
$android = Join-Path $appRoot 'android/app/src/main/res'
$densities = @{ mdpi = 48; hdpi = 72; xhdpi = 96; xxhdpi = 144; xxxhdpi = 192 }
foreach ($density in $densities.Keys) {
    Write-LauncherIcon (Join-Path $android "mipmap-$density/ic_launcher.png") $densities[$density]
}

# macOS app icon set.
$mac = Join-Path $appRoot 'macos/Runner/Assets.xcassets/AppIcon.appiconset'
foreach ($pixels in @(16, 32, 64, 128, 256, 512, 1024)) {
    Write-LauncherIcon (Join-Path $mac "app_icon_$pixels.png") $pixels
}

# Windows .ico: PNG-compressed entries (16-256 px) in one icon file.
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$pngs = foreach ($pixels in $sizes) {
    $file = [System.IO.Path]::GetTempFileName()
    Write-LauncherIcon $file $pixels
    $bytes = [System.IO.File]::ReadAllBytes($file)
    Remove-Item -LiteralPath $file
    , $bytes
}
$ico = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($ico)
$writer.Write([UInt16]0); $writer.Write([UInt16]1); $writer.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
    $edge = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
    $writer.Write([byte]$edge); $writer.Write([byte]$edge); $writer.Write([byte]0); $writer.Write([byte]0)
    $writer.Write([UInt16]1); $writer.Write([UInt16]32)
    $writer.Write([UInt32]$pngs[$i].Length); $writer.Write([UInt32]$offset)
    $offset += $pngs[$i].Length
}
foreach ($png in $pngs) { $writer.Write($png) }
$writer.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $appRoot 'windows/runner/resources/app_icon.ico'), $ico.ToArray())
$writer.Dispose()
