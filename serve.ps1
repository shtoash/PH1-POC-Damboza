# Minimal static file server for local preview (no Node or Python needed), with HTTP Range support
# so the films stream and seek. Usage:
#   powershell -ExecutionPolicy Bypass -File serve.ps1      then open http://127.0.0.1:5173
param([int]$Port = 5173)
$root = $PSScriptRoot
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.json'='application/json'; '.png'='image/png'; '.jpg'='image/jpeg'; '.webp'='image/webp'; '.svg'='image/svg+xml';
  '.mp4'='video/mp4'; '.ico'='image/x-icon' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://127.0.0.1:$Port/")
$l.Start()
Write-Host "Serving $root at http://127.0.0.1:$Port/"
$buf = New-Object byte[] 1048576
while ($l.IsListening) {
  $ctx = $l.GetContext()
  $res = $ctx.Response
  try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    if (-not ($file.StartsWith($root) -and (Test-Path -LiteralPath $file -PathType Leaf))) { $res.StatusCode = 404; continue }
    $ext = [IO.Path]::GetExtension($file).ToLower()
    $res.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $res.Headers.Add('Cache-Control', $(if ($ext -in '.html', '.js', '.css') { 'no-store' } else { 'max-age=3600' }))
    $fs = [IO.File]::OpenRead($file)
    try {
      $len = $fs.Length; $start = 0; $end = $len - 1
      $range = $ctx.Request.Headers['Range']
      if ($range -match 'bytes=(\d*)-(\d*)') {
        if ($Matches[1]) { $start = [int64]$Matches[1] }
        if ($Matches[2]) { $end = [math]::Min([int64]$Matches[2], $len - 1) }
        elseif (-not $Matches[1]) { $start = [math]::Max(0, $len - [int64]$Matches[2]) }
        $res.StatusCode = 206
        $res.Headers.Add('Content-Range', "bytes $start-$end/$len")
      }
      $res.ContentLength64 = $end - $start + 1
      if ($ctx.Request.HttpMethod -ne 'HEAD') {
        $fs.Position = $start
        $left = $end - $start + 1
        while ($left -gt 0) {
          $n = $fs.Read($buf, 0, [int][math]::Min($buf.Length, $left))
          if ($n -le 0) { break }
          $res.OutputStream.Write($buf, 0, $n)
          $left -= $n
        }
      }
    } finally { $fs.Dispose() }
  } catch { } finally { try { $res.Close() } catch { } }
}
