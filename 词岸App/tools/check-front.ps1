# 词岸前端回归：cloud.js 一致性 + 内嵌自检 + 十四视图 + 关键元素（R9 前为七视图）
# 在任意目录执行均可；输出仅写入项目 .temp/，不修改学习数据。
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$web = Join-Path $projectRoot 'apps\shell\static\hybrid\web'
$urlbase = 'file:///' + ($web -replace '\\', '/')
$out = Join-Path $projectRoot '.temp\edge-out'
$prof = Join-Path $projectRoot '.temp\edge-prof'
New-Item -ItemType Directory -Force $out, $prof | Out-Null

$edge = $null
$systemDrive = if ($env:SystemDrive) { $env:SystemDrive } else { 'C:' }
$edgeRoots = @(${env:ProgramFiles(x86)}, $env:ProgramFiles, (Join-Path $systemDrive 'Program Files (x86)'), $env:LOCALAPPDATA) | Where-Object { $_ }
foreach ($root in $edgeRoots) {
  $candidate = Join-Path $root 'Microsoft\Edge\Application\msedge.exe'
  if (Test-Path $candidate) { $edge = $candidate; break }
}
if (-not $edge) {
  foreach ($root in $edgeRoots) {
    $appRoot = Join-Path $root 'Microsoft\Edge\Application'
    if (Test-Path $appRoot) {
      $found = Get-ChildItem $appRoot -Filter msedge.exe -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($found) { $edge = $found.FullName; break }
    }
  }
}
if (-not $edge) { Write-Error '未找到 Microsoft Edge，无法执行无头回归。'; exit 1 }

function Dump-Dom([string]$frag, [string]$name) {
  $dst = Join-Path $out $name
  cmd /c "`"$edge`" --headless --disable-gpu --user-data-dir=$prof --virtual-time-budget=15000 --dump-dom `"$urlbase/index.html#$frag`" > `"$dst`" 2>&1" | Out-Null
  if (Test-Path $dst) { return (Get-Content -Raw -Encoding UTF8 $dst) } else { return '' }
}

$pass = 0; $fail = 0
function Check([string]$label, [bool]$ok) {
  if ($ok) { $script:pass++; Write-Host ("  PASS  " + $label) }
  else { $script:fail++; Write-Host ("  FAIL  " + $label) -ForegroundColor Red }
}

Write-Host '=== 1) cloud.js 双副本一致性 ==='
$cloudH5 = Join-Path $web 'cloud.js'
$cloudApi = Join-Path $projectRoot 'services\api\public\cloud.js'
$syncOk = (Test-Path $cloudH5) -and (Test-Path $cloudApi)
if ($syncOk) {
  $h5Hash = (Get-FileHash -Algorithm SHA256 $cloudH5).Hash
  $apiHash = (Get-FileHash -Algorithm SHA256 $cloudApi).Hash
  $syncOk = $h5Hash -eq $apiHash
  Write-Host ("  H5  SHA-256: " + $h5Hash)
  Write-Host ("  API SHA-256: " + $apiHash)
}
Check 'cloud.js 双副本存在且 SHA-256 一致' $syncOk

Write-Host '=== 2) 自检（#selftest 触发 app.js 内嵌 selfTest） ==='
$h = Dump-Dom 'selftest' 'self.html'
if ($h -match '自检 (\d+)/(\d+) 通过') {
  Write-Host ("  自检结果：$($Matches[1])/$($Matches[2]) 通过")
  if ($Matches[1] -eq $Matches[2]) { $pass++ } else { $fail++ }
  $bad = [regex]::Matches($h, '✗\s*([^<]{2,60})')
  if ($bad.Count) { Write-Host '  失败项：'; $bad | ForEach-Object { Write-Host ('    ✗ ' + $_.Groups[1].Value) } }
} else { $fail++; Write-Host '  FAIL  未找到自检结果标记（selfTest 未执行或抛错）' }

Write-Host '=== 3) 十四视图（hash 路由切换 + 关键内容；R9 前为七视图） ==='
$views = @{
  study      = @('翻开看释义', '今日队列', '撤销评分')
  dictation  = @('听单词发音', '拼写听到的单词')
  reading    = @('阅读训练', '不是官方真题原卷', '提交并看结果')
  listening  = @('听力训练', '本样例题库无音频', '播放材料')
  writing    = @('作文与翻译', '非 AI 自动批改', '保存草稿')
  exam       = @('整套模考', '开始模考', '整卷时长')
  lookup     = @('搜单词', '共 1000 词')
  sentence   = @('长难句精析', 'AI 拆解成分', '词库精选长句')
  stats      = @('学习统计', '近 12 周复习热力图')
  checkin    = @('打卡日历')
  import     = @('导入中心', '题库 JSON', '单词本')
  notes      = @('学习笔记', '自由笔记', '新建笔记')
  mistakes   = @('错题本', '连续答对 2 次毕业', '重练错题')
  manage     = @('数据备份', '重置全部数据')
}
foreach ($v in @('study', 'dictation', 'reading', 'listening', 'writing', 'exam', 'lookup', 'sentence', 'stats', 'checkin', 'import', 'notes', 'mistakes', 'manage')) {
  $hv = Dump-Dom $v ("view-$v.html")
  Check ("视图 $v 已激活（pane active）") ($hv -match ('class="pane active" id="pane-' + $v + '"'))
  foreach ($needle in $views[$v]) { Check ("视图 $v 含「$needle」") ($hv -match [regex]::Escape($needle)) }
}

Write-Host '=== 4) 手账关键元素存在性 ==='
Check '邮票章节点（CET·4）' ($h -match 'CET·4')
Check '封面 2 秒兜底已收起（不残留遮挡）' ($h -notmatch '翻开今天的一页')
Check '噪点层节点（id=grain）' ($h -match 'id="grain"')
Check '小熊眼睛锚点（class=eye）' ($h -match 'class="eye"')
Check '小熊星星锚点（class=star）' ($h -match 'class="star"')

Write-Host ''
Write-Host ("===== 汇总：$pass 通过 / $fail 失败 =====")
if ($fail -gt 0) { exit 1 } else { exit 0 }
