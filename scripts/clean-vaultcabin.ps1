#Requires -Version 5.1
<#
  clean-vaultcabin.ps1 - 清理 VaultCabin 开发构建缓存、依赖与生成代码

  用法:
    双击同目录 clean-vaultcabin.bat 启动；也可直接执行：
      powershell -NoProfile -ExecutionPolicy Bypass -File clean-vaultcabin.ps1
      powershell -NoProfile -ExecutionPolicy Bypass -File clean-vaultcabin.ps1 -Yes
      powershell -NoProfile -ExecutionPolicy Bypass -File clean-vaultcabin.ps1 -DryRun
      powershell -NoProfile -ExecutionPolicy Bypass -File clean-vaultcabin.ps1 -SkipNodeModules
      powershell -NoProfile -ExecutionPolicy Bypass -File clean-vaultcabin.ps1 -SkipGenerated

  默认清理:
    .next                  Next.js 开发/生产构建缓存（删除后需重新 pnpm dev/build）
    tsconfig.tsbuildinfo   TypeScript 增量编译缓存
    storage/tmp            分片上传临时文件（保留 storage/tmp 目录本身）
    src/generated/prisma   Prisma 生成客户端（pnpm dev/build 会自动生成）
    node_modules           项目依赖（删除后需 pnpm install）

  可选跳过:
    -SkipNodeModules       保留 node_modules，只清理其他内容
    -SkipGenerated         保留 src/generated/prisma

  安全说明:
    - storage/blobs、storage/thumbnails、.env、数据库与业务源码不会被删除。
    - 删除采用不跟随符号链接/目录联接的递归方式，避免误删 pnpm 链接目标。
    - 建议先停止 pnpm dev / pnpm start 再清理，避免文件占用。
    - 脚本只删除本文件所在项目目录下的已知路径。

  参数:
    -Root              项目根目录，默认脚本上一级目录
    -SkipNodeModules   跳过 node_modules
    -SkipGenerated     跳过 src/generated/prisma
    -Yes               跳过交互确认
    -DryRun            只列出目标和大小，不执行删除

  退出码: 0 成功；1 校验失败或存在删除失败项；2 用户取消
#>

param(
    [string]$Root = (Split-Path -Parent $PSScriptRoot),
    [switch]$SkipNodeModules,
    [switch]$SkipGenerated,
    [switch]$Yes,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$script:Failures = New-Object System.Collections.ArrayList

function Format-Size {
    param([long]$Bytes)

    if ($Bytes -ge 1GB) { return ('{0:N2} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N2} MB' -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ('{0:N1} KB' -f ($Bytes / 1KB)) }
    return ('{0} B' -f $Bytes)
}

function Write-RestoreSteps {
    param([string[]]$Steps)

    if ($Steps.Count -eq 0) { return }
    Write-Host ''
    Write-Host '启动前请依次执行：' -ForegroundColor Yellow
    for ($i = 0; $i -lt $Steps.Count; $i++) {
        Write-Host ("  {0}. {1}" -f ($i + 1), $Steps[$i]) -ForegroundColor Yellow
    }
}

function Get-TreeStats {
    param([string]$Path)

    $files = 0
    $bytes = [long]0
    if (-not (Test-Path -LiteralPath $Path)) {
        return [pscustomobject]@{ Files = 0; Bytes = [long]0 }
    }

    $rootAttrs = [System.IO.File]::GetAttributes($Path)
    if ($rootAttrs -band [System.IO.FileAttributes]::ReparsePoint) {
        return [pscustomobject]@{ Files = 0; Bytes = [long]0 }
    }
    if (-not ($rootAttrs -band [System.IO.FileAttributes]::Directory)) {
        return [pscustomobject]@{ Files = 1; Bytes = ([System.IO.FileInfo]::new($Path)).Length }
    }

    $stack = New-Object System.Collections.Stack
    $stack.Push($Path)
    while ($stack.Count -gt 0) {
        $current = [string]$stack.Pop()
        try {
            $entries = [System.IO.Directory]::GetFileSystemEntries($current)
        } catch {
            continue
        }
        foreach ($entry in $entries) {
            try {
                $attrs = [System.IO.File]::GetAttributes($entry)
                if ($attrs -band [System.IO.FileAttributes]::ReparsePoint) { continue }
                if ($attrs -band [System.IO.FileAttributes]::Directory) {
                    $stack.Push($entry)
                } else {
                    $files += 1
                    $bytes += ([System.IO.FileInfo]::new($entry)).Length
                }
            } catch {
                continue
            }
        }
    }
    return [pscustomobject]@{ Files = $files; Bytes = $bytes }
}

function New-Target {
    param(
        [string]$Name,
        [string]$Path,
        [string]$Action,
        [string]$Note = ''
    )

    $stats = Get-TreeStats -Path $Path
    return [pscustomobject]@{
        Name = $Name
        Path = $Path
        Action = $Action
        Note = $Note
        Files = $stats.Files
        Bytes = $stats.Bytes
        Exists = Test-Path -LiteralPath $Path
    }
}

function Remove-PathSafe {
    param([string]$Path)

    try {
        $attrs = [System.IO.File]::GetAttributes($Path)
    } catch [System.IO.FileNotFoundException] {
        return
    } catch [System.IO.DirectoryNotFoundException] {
        return
    }

    # 符号链接/目录联接只删除链接本身，绝不递归进入链接目标。
    if ($attrs -band [System.IO.FileAttributes]::ReparsePoint) {
        if ($attrs -band [System.IO.FileAttributes]::Directory) {
            [System.IO.Directory]::Delete($Path, $false)
        } else {
            [System.IO.File]::Delete($Path)
        }
        return
    }

    if ($attrs -band [System.IO.FileAttributes]::Directory) {
        foreach ($entry in [System.IO.Directory]::GetFileSystemEntries($Path)) {
            Remove-PathSafe -Path $entry
        }
        [System.IO.Directory]::Delete($Path, $false)
        return
    }

    if ($attrs -band [System.IO.FileAttributes]::ReadOnly) {
        [System.IO.File]::SetAttributes($Path, [System.IO.FileAttributes]::Normal)
    }
    [System.IO.File]::Delete($Path)
}

function Remove-Target {
    param($Target)

    if (-not $Target.Exists) { return }
    try {
        if ($Target.Action -eq '清空内容') {
            foreach ($entry in [System.IO.Directory]::GetFileSystemEntries($Target.Path)) {
                Remove-PathSafe -Path $entry
            }
        } else {
            Remove-PathSafe -Path $Target.Path
        }
        Write-Host ("  已清理 {0}" -f $Target.Name) -ForegroundColor Green
    } catch {
        [void]$script:Failures.Add(("{0}: {1}" -f $Target.Name, $_.Exception.Message))
        Write-Host ("  清理失败 {0}: {1}" -f $Target.Name, $_.Exception.Message) -ForegroundColor Red
    }
}

# ---------- 校验项目根目录 ----------

$Root = [System.IO.Path]::GetFullPath($Root)
$markers = @('package.json', 'next.config.ts', 'src', 'prisma')
$hits = @($markers | Where-Object { Test-Path -LiteralPath (Join-Path $Root $_) })
if ($hits.Count -lt 3) {
    Write-Host "目录校验失败：$Root" -ForegroundColor Red
    Write-Host "未找到足够的 VaultCabin 特征文件（package.json / next.config.ts / src / prisma）。" -ForegroundColor Red
    exit 1
}

$nextPath = Join-Path $Root '.next'
$tsBuildInfo = Join-Path $Root 'tsconfig.tsbuildinfo'
$tmpPath = Join-Path $Root 'storage\tmp'
$generatedPath = Join-Path $Root 'src\generated\prisma'
$nodeModulesPath = Join-Path $Root 'node_modules'

$targets = @(
    (New-Target -Name '.next' -Path $nextPath -Action '删除目录' -Note 'Next.js 构建/开发缓存'),
    (New-Target -Name 'tsconfig.tsbuildinfo' -Path $tsBuildInfo -Action '删除文件' -Note 'TypeScript 增量缓存'),
    (New-Target -Name 'storage/tmp' -Path $tmpPath -Action '清空内容' -Note '保留目录本身')
)
if (-not $SkipGenerated) {
    $targets += New-Target -Name 'src/generated/prisma' -Path $generatedPath -Action '删除目录' -Note 'Prisma 生成客户端，pnpm dev/build 会自动生成'
}
if (-not $SkipNodeModules) {
    $targets += New-Target -Name 'node_modules' -Path $nodeModulesPath -Action '删除目录' -Note '项目依赖，之后需 pnpm install'
}

# ---------- 展示 ----------

Write-Host ''
Write-Host '========== VaultCabin 数据清理 ==========' -ForegroundColor Cyan
Write-Host ''
Write-Host '待清理目录/文件：' -ForegroundColor Cyan

$totalFiles = 0
$totalBytes = [long]0
$available = @()
foreach ($target in $targets) {
    if (-not $target.Exists) {
        Write-Host ("  {0,-24} {1,6} 个  {2,10}  {3}" -f $target.Name, 0, '0 B', '不存在，跳过') -ForegroundColor DarkGray
        continue
    }
    $available += $target
    $totalFiles += $target.Files
    $totalBytes += $target.Bytes
    Write-Host ("  {0,-24} {1,6} 个  {2,10}  {3}" -f $target.Name, $target.Files, (Format-Size $target.Bytes), $target.Action) -ForegroundColor White
    if ($target.Note) {
        Write-Host ("  {0,-24} {1}" -f '', $target.Note) -ForegroundColor DarkGray
    }
}

Write-Host ''
Write-Host ("合计: {0} 个文件，{1}" -f $totalFiles, (Format-Size $totalBytes)) -ForegroundColor Yellow
if ($SkipNodeModules -or $SkipGenerated) {
    Write-Host ''
    Write-Host '本次跳过：' -ForegroundColor DarkGray
    if ($SkipGenerated) {
        Write-Host '  src/generated/prisma  （-SkipGenerated）' -ForegroundColor DarkGray
    }
    if ($SkipNodeModules) {
        Write-Host '  node_modules          （-SkipNodeModules）' -ForegroundColor DarkGray
    }
}
Write-Host ''
Write-Host '不会删除：storage/blobs、storage/thumbnails、.env、数据库、业务源码。' -ForegroundColor DarkGray
Write-Host '建议先停止 pnpm dev / pnpm start，避免 .next 文件被占用。' -ForegroundColor DarkYellow
Write-Host '清理 storage/tmp 前请确认没有正在进行的上传任务。' -ForegroundColor DarkYellow
if (-not $SkipNodeModules) {
    Write-Host '删除 node_modules 后需重新执行 pnpm install，首次启动会慢一些。' -ForegroundColor DarkYellow
}
if (-not $SkipGenerated) {
    Write-Host '删除 src/generated/prisma 后，pnpm dev/build 会自动生成，也可手动执行 pnpm db:generate。' -ForegroundColor DarkYellow
}

if ($DryRun) {
    Write-Host ''
    Write-Host '已启用 -DryRun，仅展示，不执行删除。' -ForegroundColor Cyan
    exit 0
}

if ($available.Count -eq 0) {
    Write-Host ''
    Write-Host '没有需要清理的内容。' -ForegroundColor Green
    exit 0
}

if (-not $Yes) {
    $answer = Read-Host '是否执行清理？输入 y 确认，其他任意键取消'
    if ($answer.Trim().ToLowerInvariant() -ne 'y') {
        Write-Host '已取消。' -ForegroundColor Yellow
        exit 2
    }
}

Write-Host ''
Write-Host '开始清理...' -ForegroundColor Cyan
foreach ($target in $available) {
    Remove-Target -Target $target
}

Write-Host ''
$restoreSteps = @()
$generatedRemoved = @($available | Where-Object { $_.Name -eq 'src/generated/prisma' }).Count -gt 0
if (@($available | Where-Object { $_.Name -eq 'node_modules' }).Count -gt 0) {
    $restoreSteps += 'pnpm install'
}
$restoreSteps += 'pnpm dev'

if ($script:Failures.Count -gt 0) {
    Write-Host ("清理完成，但有 {0} 项失败：" -f $script:Failures.Count) -ForegroundColor Red
    foreach ($failure in $script:Failures) {
        Write-Host ("  - {0}" -f $failure) -ForegroundColor Red
    }
    Write-RestoreSteps -Steps $restoreSteps
    if ($generatedRemoved) {
        Write-Host 'Prisma Client 会在 pnpm dev 时自动生成，也可手动执行 pnpm db:generate。' -ForegroundColor DarkGray
    }
    exit 1
}

Write-Host ("清理完成，共释放约 {0}" -f (Format-Size $totalBytes)) -ForegroundColor Green
Write-RestoreSteps -Steps $restoreSteps
if ($generatedRemoved) {
    Write-Host 'Prisma Client 会在 pnpm dev 时自动生成，也可手动执行 pnpm db:generate。' -ForegroundColor DarkGray
}
exit 0