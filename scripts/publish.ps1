param(
    [switch]$SkipWeb,
    [switch]$SkipPortal,
    [string]$WwwrootTarget = "../server/XsBigData.Api/wwwroot"
)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

# 统一发布脚本:前端构建 → 校验 → 同步管理端 dist 到后端 wwwroot(门户 dist 独立部署,路径自行接管)
# 用法: pwsh scripts/publish.ps1 [-SkipWeb] [-SkipPortal] [-WwwrootTarget <wwwroot 路径>]
# 脚本先切到仓库根目录，再解析目标路径。默认 ../server 指向仓库同级的 server 目录。
# 同步到仓内后端时，显式传 -WwwrootTarget server/XsBigData.Api/wwwroot（该目录须已存在）。

if (!$SkipWeb) {
    Write-Host "==> 1/3 管理端构建 (web)" -ForegroundColor Cyan
    Push-Location web
    npm run build
    if ($LASTEXITCODE -ne 0) { Pop-Location; throw "管理端构建失败" }
    Pop-Location
    if (!(Test-Path "web/dist/index.html") -or !(Test-Path "web/dist/assets")) {
        throw "web/dist 缺 index.html 或 assets,构建产物不完整,中止"
    }
}

if (!$SkipPortal) {
    Write-Host "==> 2/3 门户构建 (portal)" -ForegroundColor Cyan
    Push-Location portal
    npm run build
    if ($LASTEXITCODE -ne 0) { Pop-Location; throw "门户构建失败" }
    Pop-Location
    if (!(Test-Path "portal/dist/index.html")) {
        throw "portal/dist 缺 index.html,构建产物不完整,中止"
    }
}

if (!$SkipWeb) {
    Write-Host "==> 3/3 同步 web/dist → $WwwrootTarget" -ForegroundColor Cyan
    $wwwroot = Resolve-Path $WwwrootTarget -ErrorAction SilentlyContinue
    if (!$wwwroot) { throw "目标 wwwroot 不存在:$WwwrootTarget" }
    $backup = "$wwwroot.bak"
    if (Test-Path $backup) { Remove-Item $backup -Recurse -Force }
    Move-Item $wwwroot $backup                # 保留上一版,回滚 = 改回目录名
    Copy-Item -Recurse web/dist $wwwroot
    # 校验索引页引用的资源齐全,防拷贝中断
    $missing = Select-String -Path "$wwwroot/index.html" -Pattern '/assets/([\w.-]+)' -AllMatches |
        ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } |
        Where-Object { !(Test-Path "$wwwroot/assets/$_") }
    if ($missing) { throw "wwwroot 缺少 index.html 引用的资源:$($missing -join ', ')" }
    # H-2(2026-10-07):门户上传已迁出 wwwroot(XsBigData:PortalFilesRoot,默认与 wwwroot 平级的 portal-files 目录),
    # 本段的搬移/删除只涉前端构建产物,不再影响用户上传数据
    Remove-Item $backup -Recurse -Force       # 校验通过才删备份
}

Write-Host "==> 完成" -ForegroundColor Green
Write-Host "  管理端: web/dist → $WwwrootTarget(由仓内 server 后端 5210 同源托管)"
Write-Host "  门户:   portal/dist(独立公网部署,按既有 Nginx/静态托管口径发放)"
