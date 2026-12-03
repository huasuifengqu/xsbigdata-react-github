import fs from 'node:fs'
import path from 'node:path'

// 开源组件声明生成器(2026-11-02 合规声明批次,参考 nkyoa 同族脚本):
//   前端: 读 web/portal 生产构建产物 dist/licenses.json(Vite build.license 按真实 bundle 模块图收集)
//   后端: 从 server/XsBigData.Api 的 project.assets.json 走依赖闭包,只取运行时引用
//         (私有 PackageReference/分析器/EF Design 等不入交付面),再读 NuGet 缓存内 nuspec 的许可证元数据
//   产物: web/public + portal/public 各一份 open-source-licenses.json(声明页数据源),
//         仓库根 THIRD-PARTY-NOTICES.txt(人读清单);两份 JSON 同内容,不留第三份中间件。
// 任何组件缺失许可证信息即失败(exit 1),不允许静默产出"UNKNOWN"声明。

const ROOT = path.resolve(import.meta.dirname, '..')
const APPS = ['web', 'portal']
const CSPROJ = path.join(ROOT, 'server', 'XsBigData.Api', 'XsBigData.Api.csproj')
const ASSETS = path.join(ROOT, 'server', 'XsBigData.Api', 'obj', 'project.assets.json')
const NUGET_ROOT = path.join(
  process.env.USERPROFILE ?? process.env.HOME ?? '',
  '.nuget',
  'packages',
)

/** PostgreSQL 许可证全文(NuGet 的 Npgsql 只给 expression=PostgreSQL,包内无 LICENSE 文件)。 */
const POSTGRESQL_LICENSE = `PostgreSQL Database Management System
(formerly known as Postgres, then as Postgres95)

Portions Copyright (c) 1996-2025, PostgreSQL Global Development Group
Portions Copyright (c) 1994, The Regents of the University of California

Permission to use, copy, modify, and distribute this software and its
documentation for any purpose, without fee, and without a written agreement
is hereby granted, provided that the above copyright notice and this
paragraph and the following two paragraphs appear in all copies.

IN NO EVENT SHALL THE UNIVERSITY OF CALIFORNIA BE LIABLE TO ANY PARTY FOR
DIRECT, INDIRECT, SPECIAL, INCIDENTAL, OR CONSEQUENTIAL DAMAGES, INCLUDING
LOST PROFITS, ARISING OUT OF THE USE OF THIS SOFTWARE AND ITS
DOCUMENTATION, EVEN IF THE UNIVERSITY OF CALIFORNIA HAS BEEN ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.

THE UNIVERSITY OF CALIFORNIA SPECIFICALLY DISCLAIMS ANY WARRANTIES,
INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS FOR A PARTICULAR PURPOSE. THE SOFTWARE PROVIDED HEREUNDER IS
ON AN "AS IS" BASIS, AND THE UNIVERSITY OF CALIFORNIA HAS NO OBLIGATIONS TO
PROVIDE MAINTENANCE, SUPPORT, UPDATES, ENHANCEMENTS, OR MODIFICATIONS.`

function fail(message) {
  console.error(`\n[gen-notices] ${message}\n`)
  process.exit(1)
}

function readJson(file) {
  if (!fs.existsSync(file)) {
    fail(`缺少 ${path.relative(ROOT, file)}:请先运行 npm run build(前端产物含 licenses.json)`)
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

/** 前端两份 licenses.json 合并:同名同版本取文本更长的一份(组件自带全文差异)。 */
function collectFrontend() {
  const merged = new Map()
  for (const app of APPS) {
    const entries = readJson(path.join(ROOT, app, 'dist', 'licenses.json'))
    if (!Array.isArray(entries)) fail(`${app}/dist/licenses.json 不是数组,构建产物格式已变`)
    for (const entry of entries) {
      if (!entry?.name || !entry?.version || !entry?.identifier) {
        fail(`${app}: 组件 ${entry?.name ?? '?'} 缺少 name/version/identifier`)
      }
      const key = `${entry.name}@${entry.version}`
      const prev = merged.get(key)
      const text = entry.text ?? ''
      if (!prev || text.length > prev.text.length) {
        merged.set(key, {
          ecosystem: 'npm',
          name: entry.name,
          version: entry.version,
          license: entry.identifier,
          text,
        })
      }
    }
  }
  return [...merged.values()]
}

/** 直接依赖(PackageReference):PrivateAssets=all 的是构建期依赖,不进交付声明。 */
function directRuntimePackages() {
  const xml = fs.readFileSync(CSPROJ, 'utf8')
  const refs = []
  const pattern = /<PackageReference\b([^>]*?)(?:\/>|>([\s\S]*?)<\/PackageReference>)/g
  for (const match of xml.matchAll(pattern)) {
    const attrs = match[1] ?? ''
    const inner = match[2] ?? ''
    const include = attrs.match(/Include="([^"]+)"/)?.[1]
    if (!include) continue
    const privateAssets =
      attrs.match(/PrivateAssets="([^"]+)"/)?.[1] ??
      inner.match(/<PrivateAssets>([^<]+)</)?.[1] ??
      ''
    if (/all/i.test(privateAssets)) continue
    refs.push(include)
  }
  if (refs.length === 0) fail('csproj 未解析到任何运行时 PackageReference')
  return refs
}

/** 依赖闭包:从运行时直接依赖出发,沿 project.assets.json 的 dependencies 图展开。 */
function runtimeClosure() {
  const assets = readJson(ASSETS)
  const targetName = Object.keys(assets.targets ?? {}).find((t) => t.startsWith('net'))
  if (!targetName) fail('project.assets.json 找不到 net* 目标框架')
  const target = assets.targets[targetName]
  const byName = new Map()
  for (const [key, node] of Object.entries(target)) {
    const name = key.split('/')[0]
    const version = key.split('/')[1]
    if (!byName.has(name))
      byName.set(name, { name, version, dependencies: node.dependencies ?? {} })
  }
  const seen = new Map()
  const queue = [...directRuntimePackages()]
  while (queue.length > 0) {
    const name = queue.shift()
    if (seen.has(name)) continue
    const node = byName.get(name)
    if (!node) {
      fail(`依赖闭包缺少 ${name}:project.assets.json 可能未还原,先 dotnet restore`)
    }
    seen.set(name, node)
    for (const dep of Object.keys(node.dependencies)) queue.push(dep)
  }
  return [...seen.values()]
}

function readNuspec(packagePath) {
  if (!fs.existsSync(packagePath)) {
    fail(`NuGet 缓存缺少包目录:${packagePath}(先 dotnet restore)`)
  }
  const nuspec = fs
    .readdirSync(packagePath, { withFileTypes: true })
    .find((f) => f.isFile() && f.name.toLowerCase().endsWith('.nuspec'))
  if (!nuspec) fail(`包目录无 nuspec:${packagePath}`)
  const xml = fs.readFileSync(path.join(packagePath, nuspec.name), 'utf8')
  const pick = (tag) => xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]?.trim() ?? ''
  const license = xml.match(/<license\s+type="([^"]+)">([^<]+)</)
  return {
    licenseType: license?.[1] ?? '',
    licenseValue: license?.[2]?.trim() ?? '',
    authors: pick('authors'),
    projectUrl: pick('projectUrl'),
    copyright: pick('copyright'),
  }
}

function readPackageFile(packagePath, fileName) {
  const hit = fs
    .readdirSync(packagePath, { withFileTypes: true })
    .find((f) => f.isFile() && f.name.toLowerCase() === fileName.toLowerCase())
  if (!hit) fail(`包内缺少许可证文件 ${fileName}:${packagePath}`)
  return fs.readFileSync(path.join(packagePath, hit.name), 'utf8')
}

function collectBackend(canonicalTexts) {
  return (
    runtimeClosure()
      // 自有契约从源码链接改为仓内包；开源声明只列第三方组件，仍遍历它的依赖闭包。
      .filter(({ name }) => name !== 'XsBigData.Contracts')
      .map(({ name, version }) => {
        const packageDir = path.join(NUGET_ROOT, name.toLowerCase(), version)
        const meta = readNuspec(packageDir)
        if (!meta.licenseType) fail(`NuGet 包 ${name}@${version} 的 nuspec 无 license 元数据`)

        if (meta.licenseType === 'file') {
          const text = readPackageFile(packageDir, meta.licenseValue || 'LICENSE')
          // nuspec 只给文件名,清单里换成可读的许可证标识(MIT / CC-BY-4.0);识别不了就保留全文兜底
          const license = /MIT License/i.test(text)
            ? 'MIT'
            : /creativecommons\.org\/licenses\/by\/4\.0/i.test(text)
              ? 'CC-BY-4.0'
              : `see ${meta.licenseValue || 'LICENSE'}`
          return {
            ecosystem: 'nuget',
            name,
            version,
            license,
            homepage: meta.projectUrl,
            copyright: meta.copyright,
            text,
          }
        }

        if (meta.licenseType !== 'expression') {
          fail(`NuGet 包 ${name} 的 license 类型未知:${meta.licenseType}`)
        }
        const text =
          canonicalTexts.get(meta.licenseValue) ??
          (meta.licenseValue === 'PostgreSQL' ? POSTGRESQL_LICENSE : '')
        if (!text) {
          fail(
            `NuGet 包 ${name} 的许可证 ${meta.licenseValue} 无全文可引用(前端产物的 canonical 表未覆盖)`,
          )
        }
        return {
          ecosystem: 'nuget',
          name,
          version,
          license: meta.licenseValue,
          homepage: meta.projectUrl,
          copyright: meta.copyright,
          text,
        }
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  )
}

function writeNotices(packages) {
  const listing = packages
    .map((p) => `${p.ecosystem.padEnd(5)}  ${p.name} ${p.version}  ${p.license}`)
    .join('\n')
  const generatedAt = new Date().toISOString()
  const txt = `开源组件声明(第三方组件清单)
生成时间: ${generatedAt}
本产品包含以下开源组件。各组件版权归其原作者所有,许可证全文见同目录 open-source-licenses.json
或应用内「开源组件声明」页面。

${listing}

如需按许可证条款获取完整文本,请打开上述 JSON 中的 text 字段。
`
  const json = `${JSON.stringify({ generatedAt, packages }, null, 2)}\n`
  for (const app of APPS) {
    const publicDir = path.join(ROOT, app, 'public')
    fs.mkdirSync(publicDir, { recursive: true })
    fs.writeFileSync(path.join(publicDir, 'open-source-licenses.json'), json)
    fs.writeFileSync(path.join(publicDir, 'THIRD-PARTY-NOTICES.txt'), txt)
    // dist 同步落盘(2026-11 评审):build 顺序是 vite 拷 public→dist 再跑本脚本,
    // 只写 public 会让交付物恒滞后一次构建;这里以同一份 json/txt 覆盖 dist,两边 generatedAt 一致
    const distDir = path.join(ROOT, app, 'dist')
    if (fs.existsSync(distDir)) {
      fs.writeFileSync(path.join(distDir, 'open-source-licenses.json'), json)
      fs.writeFileSync(path.join(distDir, 'THIRD-PARTY-NOTICES.txt'), txt)
    }
  }
  fs.writeFileSync(path.join(ROOT, 'THIRD-PARTY-NOTICES.txt'), txt)
  // 中间件就地删除:交付面只留声明数据与人读清单
  for (const app of APPS) fs.rmSync(path.join(ROOT, app, 'dist', 'licenses.json'), { force: true })
  console.log(
    `[gen-notices] npm ${packages.filter((p) => p.ecosystem === 'npm').length} 个 / NuGet ${packages.filter((p) => p.ecosystem === 'nuget').length} 个`,
  )
}

/** 校验已提交的 public 声明与当前依赖闭包一致(忽略 generatedAt):依赖升级后忘重算会在这里失败。 */
function checkNotices(packages) {
  for (const app of APPS) {
    const file = path.join(ROOT, app, 'public', 'open-source-licenses.json')
    if (!fs.existsSync(file)) {
      fail(`缺少 ${app}/public/open-source-licenses.json;请先运行 npm run notices`)
    }
    const committed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (JSON.stringify(committed.packages) !== JSON.stringify(packages)) {
      fail(
        `${app}/public/open-source-licenses.json 与当前依赖不一致(依赖升级后需重跑 npm run notices 并提交产物)`,
      )
    }
  }
  console.log(
    `[gen-notices:check] 通过:${APPS.join('/')} public 声明与当前依赖闭包一致(npm ${packages.filter((p) => p.ecosystem === 'npm').length} / NuGet ${packages.filter((p) => p.ecosystem === 'nuget').length})`,
  )
}

const frontend = collectFrontend()
const canonicalTexts = new Map()
for (const pkg of frontend) {
  if (pkg.text && !canonicalTexts.has(pkg.license)) canonicalTexts.set(pkg.license, pkg.text)
}
// Vite 对少数未随包分发 LICENSE 文件的组件只给 identifier:用同许可证的 canonical 全文补齐
for (const pkg of frontend) {
  if (!pkg.text) {
    const text =
      canonicalTexts.get(pkg.license) ?? (pkg.license === 'PostgreSQL' ? POSTGRESQL_LICENSE : '')
    if (!text) fail(`npm 组件 ${pkg.name}@${pkg.version} 的许可证 ${pkg.license} 无全文可引用`)
    pkg.text = text
  }
}
const backend = collectBackend(canonicalTexts)
const packages = [...frontend.sort((a, b) => a.name.localeCompare(b.name)), ...backend]
if (process.argv.includes('--check')) checkNotices(packages)
else writeNotices(packages)
