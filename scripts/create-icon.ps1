Add-Type -AssemblyName System.Drawing
$bitmap = [System.Drawing.Bitmap]::new(1024, 1024)
$canvas = [System.Drawing.Graphics]::FromImage($bitmap)
$canvas.SmoothingMode = 'AntiAlias'
$canvas.Clear([System.Drawing.ColorTranslator]::FromHtml('#0b1420'))
function Draw-Face($color, $coordinates) {
    $points = [System.Drawing.Point[]]@($coordinates | ForEach-Object { [System.Drawing.Point]::new($_[0], $_[1]) })
    $brush = [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color))
    $canvas.FillPolygon($brush, $points)
    $brush.Dispose()
}
Draw-Face '#6ce6ce' @(@(512,190),@(760,330),@(512,470),@(264,330))
Draw-Face '#2e8d84' @(@(264,345),@(503,485),@(503,745),@(264,605))
Draw-Face '#b1fff0' @(@(521,485),@(760,345),@(760,605),@(521,745))
$font = [System.Drawing.Font]::new('Segoe UI', 66, [System.Drawing.FontStyle]::Bold)
$brush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::White)
$format = [System.Drawing.StringFormat]::new()
$format.Alignment = 'Center'
$canvas.DrawString('My3D', $font, $brush, [System.Drawing.RectangleF]::new(0,775,1024,160), $format)
$bitmap.Save((Join-Path $PSScriptRoot '..\assets\icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$canvas.Dispose(); $font.Dispose(); $brush.Dispose(); $format.Dispose(); $bitmap.Dispose()
Write-Output 'Đã tạo biểu tượng My3D.'
