# 词岸 App · 零依赖本地静态服务（一键启动的后端）
# 入口：双击项目根目录「一键启动.cmd」；也可手动执行：
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\serve-web.ps1 [-Port 4321] [-NoBrowser] [-LogFile 路径]
# 约束：仅绑定 localhost；只读服务 H5 内核目录；不修改任何学习数据与生产代码。
param(
  [int]$Port = 4321,
  [switch]$NoBrowser,
  [string]$LogFile
)
$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$webRoot = Join-Path $projectRoot 'apps\shell\static\hybrid\web'
if (-not (Test-Path -LiteralPath (Join-Path $webRoot 'index.html'))) {
  Write-Error "未找到 H5 内核 index.html：$webRoot"
  exit 1
}
$webRootFull = [System.IO.Path]::GetFullPath($webRoot).TrimEnd('\') + '\'

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.htm' = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'
  '.map'  = 'application/json; charset=utf-8'
  '.md'   = 'text/plain; charset=utf-8'; '.txt' = 'text/plain; charset=utf-8'
  '.svg'  = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif'; '.ico' = 'image/x-icon'; '.webp' = 'image/webp'
  '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'
  '.mp3'  = 'audio/mpeg'; '.wav' = 'audio/wav'; '.ogg' = 'audio/ogg'
}

function Write-Log([string]$msg) {
  $line = '[{0}] {1}' -f (Get-Date -Format 'HH:mm:ss'), $msg
  Write-Host $line
  if ($LogFile) { Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8 }
}

function Open-Browser([string]$url) {
  if (-not $NoBrowser) { Start-Process $url | Out-Null }
}

# 复用检测：同一端口已有词岸实例在跑时，直接打开浏览器退出（双击多次不会起多个服务）
$probeUrl = "http://localhost:$Port/"
try {
  $probe = Invoke-WebRequest -Uri $probeUrl -UseBasicParsing -TimeoutSec 2
  if ($probe.Headers['X-Wordshore-Server'] -eq '1') {
    Write-Host "词岸已在运行：$probeUrl（复用现有实例，直接打开浏览器）"
    Open-Browser $probeUrl
    exit 0
  }
} catch { }

# 选端口并启动（http://localhost 前缀无需管理员权限；被占用则自动顺延）
$listener = $null; $bound = 0
foreach ($p in @($Port) + (($Port + 1)..($Port + 20))) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $bound = $p; break } catch { $l.Close() }
}
if (-not $listener) { Write-Error "端口 $Port..$($Port + 20) 均不可用，无法启动。"; exit 1 }

$url = "http://localhost:$bound/"
Write-Host ''
Write-Host '  ============================================'
Write-Host '   词岸 App · 本地一键启动（零依赖）'
Write-Host "   地址：$url"
Write-Host "   根目录：$webRoot"
Write-Host '   停止：按 Ctrl+C 或直接关闭本窗口'
Write-Host '  ============================================'
Write-Host ''
Write-Log "服务已启动 $url -> $webRoot"
Open-Browser $url

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $req = $ctx.Request; $res = $ctx.Response
    $status = 200; $ctype = 'text/html; charset=utf-8'; $body = $null
    try {
      $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath).TrimStart('/')
      if ([string]::IsNullOrEmpty($rel)) { $rel = 'index.html' }
      $file = [System.IO.Path]::GetFullPath((Join-Path $webRoot $rel))
      $allowed = $file.StartsWith($webRootFull, [System.StringComparison]::OrdinalIgnoreCase)
      if ($allowed -and (Test-Path -LiteralPath $file -PathType Container)) {
        $file = Join-Path $file 'index.html'
      }
      if ($allowed -and (Test-Path -LiteralPath $file -PathType Leaf)) {
        $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
        if ($mime.ContainsKey($ext)) { $ctype = $mime[$ext] } else { $ctype = 'application/octet-stream' }
        $body = [System.IO.File]::ReadAllBytes($file)
      } else {
        if ($allowed) { $status = 404 } else { $status = 403 }
        $body = [System.Text.Encoding]::UTF8.GetBytes("<!doctype html><meta charset=`"utf-8`"><title>$status</title><p>词岸本地服务：$status（仅服务 H5 内核目录）</p>")
      }
    } catch {
      $status = 500
      $body = [System.Text.Encoding]::UTF8.GetBytes('<!doctype html><meta charset="utf-8"><title>500</title><p>词岸本地服务内部错误</p>')
    }
    $res.StatusCode = $status
    $res.ContentType = $ctype
    $res.AddHeader('Cache-Control', 'no-store')
    $res.AddHeader('X-Wordshore-Server', '1')
    $res.ContentLength64 = $body.Length
    if ($req.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($body, 0, $body.Length) }
    $res.OutputStream.Close()
    $ua = $req.UserAgent; if ($ua -and $ua.Length -gt 80) { $ua = $ua.Substring(0, 80) }
    Write-Log ('{0} {1} -> {2} ({3}B) {4}' -f $req.HttpMethod, $req.Url.AbsolutePath, $status, $body.Length, $ua)
  }
} finally {
  if ($listener) { $listener.Stop(); $listener.Close() }
  Write-Log '服务已停止'
}