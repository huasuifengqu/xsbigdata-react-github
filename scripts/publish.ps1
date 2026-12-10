param(
    [switch]$SkipWeb,
    [switch]$SkipPortal,
    [string]$WwwrootTarget = "server/XsBigData.Api/wwwroot"
)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

# 统一发布脚本:前端构建 → 校验 → 同步管理端 dist 到后端 wwwroot(门户 dist 独立部署,路径自行接管)
# 用法: pwsh scripts/publish.ps1 [-SkipWeb] [-SkipPortal] [-WwwrootTarget <wwwroot 路径>]
# 脚本先切到仓库根目录,再解析目标路径;默认目标即仓内后端 server/XsBigData.Api/wwwroot。
# 目标目录不存在时自动新建(wwwroot 被 .gitignore 忽略,全新检出无此目录)。
# 门户 dist 只构建不投递:独立公网部署由运维按站点口径自行发放。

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
    # wwwroot 被 .gitignore 忽略,全新检出时不存在:自动建空目录,免去"首次发布必失败"的手工步骤
    if (!(Test-Path $WwwrootTarget)) {
        New-Item -ItemType Directory -Path $WwwrootTarget -Force | Out-Null
        Write-Host "  目标目录不存在,已新建:$WwwrootTarget" -ForegroundColor Yellow
    }
    $wwwroot = (Resolve-Path $WwwrootTarget).Path
    $backup = "$wwwroot.bak"
    if (Test-Path $backup) { Remove-Item $backup -Recurse -Force }
    Move-Item $wwwroot $backup                # 保留上一版,回滚 = 改回目录名
    Copy-Item -Recurse web/dist $wwwroot
    # 校验索引页引用的资源齐全,防拷贝中断
    $missing = Select-String -Path "$wwwroot/index.html" -Pattern '/assets/([\w.-]+)' -AllMatches |
        ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } |
        Where-Object { !(Test-Path "$wwwroot/assets/$_") }
    if ($missing) {
        # 校验不过说明新产物不完整:自动回滚到上一版,不留半残站点
        Remove-Item $wwwroot -Recurse -Force
        Move-Item $backup $wwwroot
        throw "wwwroot 缺少 index.html 引用的资源,已回滚到上一版:$($missing -join ', ')"
    }
    # H-2(2026-10-07):门户上传已迁出 wwwroot(XsBigData:PortalFilesRoot,默认与 wwwroot 平级的 portal-files 目录),
    # 本段的搬移/删除只涉前端构建产物,不再影响用户上传数据
    Remove-Item $backup -Recurse -Force       # 校验通过才删备份
}

Write-Host "==> 完成" -ForegroundColor Green
Write-Host "  管理端: web/dist → $WwwrootTarget(由仓内 server 后端 5210 同源托管)"
Write-Host "  门户:   portal/dist(独立公网部署,按既有 Nginx/静态托管口径发放)"
