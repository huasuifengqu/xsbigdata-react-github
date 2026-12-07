// 覆盖率口径固化与阈值拦截(2026-09-29 覆盖率提升方案 §四/§五;2026-09-30 第二轮重做前端聚合):
//   后端:读 coverlet Cobertura,剔除 obj/ 与 Migrations/(约 7.3 万行不可测产物)后按
//         Features/Infrastructure 二级目录聚合,输出手写源码行覆盖分区表;
//   前端:读 vitest json-summary,web/shared/portal 三口径各自独立跑;文件键一律取
//         `/<app>/src/` 之后的相对路径归一——不依赖仓库目录名,主仓与镜像仓结果一致。
//   --check:按 THRESHOLDS 比对(区域级,防全局均值幻觉),跌破即非零退出。
//         阈值键可带子路径汇总(如 web:pages 汇总 web:pages 及其全部子目录);
//         不带冒号的整端键(shared/portal)汇总该端全部文件。
//         阈值只升不降,上调须伴随说明提交。
//
// 用法:
//   node scripts/coverage-summary.mjs --cobertura <xml> --web <json> --shared <json> --portal <json> [--check]
//   一条命令产出全部输入:npm run coverage [-- --check](编排见 scripts/coverage-run.mjs)
import { readFile } from 'node:fs/promises'

// ---- 区域级阈值(行覆盖 %;值 = 各批次 DoD - 5pt 余量) ----
// server 聚合键:<root>/<Feature|Infrastructure>/<子目录>;前端聚合键:<app>:<src 下目录路径>
// 2026-09-30 前端口径切换为全量(coverage.all,含未触达文件)并剔除生成物 contracts/guards,
// 既有前端阈值已按新口径实测值重算固化(口径切换一次性校准,此后只升不降);
// 新增区域阈值随对应批次落地时固化,不预设未达成值。
const THRESHOLDS = {
  'server:Infrastructure': 60,
  'server:Features/Auth': 65,
  'server:Features/Devices': 45,
  // 2026-09-30 S1 批次(大屏/设备屏/农联网/阀门)落地新增,值 = 批次 DoD - 5pt
  'server:Features/IndustryScreen': 55,
  'server:Features/DeviceScreen': 55,
  // 2026-09-30 S2 批次(门户管理面/普查)落地新增,值 = 批次 DoD - 5pt
  'server:Features/Portal': 65,
  'server:Features/Census': 55,
  // 2026-09-30 S3 批次(ETL 治理/设置/农机/告警)落地新增,值 = 批次 DoD - 5pt
  'server:Features/EtlGovernance': 55,
  'server:Features/Settings': 55,
  'server:Features/Alerts': 55,
  // 新口径实测 43.4%,55 为旧"仅触达文件"口径的值;api 剩余臂补测后(2026-09-30 填充批)
  // 恢复方案预设值
  'shared:api': 55,
  shared: 65,
  'web:components': 65,
  // 2026-09-30 W1 批次(页面族谱)落地新增;hooks 分区 101/154 行是 useChart/useHlsPlayer/
  // useTMap(外部 SDK,既定不测清单),该分区可达上限约 34%,30 为按可达实测固化
  'web:pages': 25,
  'web:hooks': 30,
  // 2026-09-30 P1 批次(portal 判据层)起步,P2 页面族谱落地后按实测上调
  portal: 80,
}

const BS = String.fromCharCode(92)
const args = process.argv.slice(2)
const argOf = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const check = args.includes('--check')
const coberturaPath = argOf('--cobertura')
const webSummary = argOf('--web')
const sharedSummary = argOf('--shared')
const portalSummary = argOf('--portal')

if (!coberturaPath && !webSummary && !sharedSummary && !portalSummary) {
  console.error(
    '用法: --cobertura <xml> / --web <json> / --shared <json> / --portal <json>,可组合;--check 启用阈值拦截',
  )
  process.exit(2)
}

const violations = []

// 阈值键匹配:带冒号 = 区域(键相等或为其子路径);不带冒号 = 整端(如 shared/portal 全部)
function regionTotals(agg, thKey) {
  let hit = 0
  let total = 0
  for (const [k, v] of agg) {
    const matched = thKey.includes(':')
      ? k === thKey || k.startsWith(`${thKey}/`)
      : k.startsWith(`${thKey}:`)
    if (matched) {
      hit += v.hit
      total += v.total
    }
  }
  return { hit, total }
}

function checkThreshold(agg, thKey, floor) {
  const { hit, total } = regionTotals(agg, thKey)
  const pct = (hit * 100) / Math.max(1, total)
  if (pct < floor) violations.push(`${thKey} ${pct.toFixed(1)}% < ${floor}%`)
}

// ---- 服务端(Cobertura) ----
if (coberturaPath) {
  const xml = await readFile(coberturaPath, 'utf8')
  const apiClasses =
    xml.match(/<package\b[^>]*\bname="XsBigData\.Api"[^>]*>([\s\S]*?)<\/package>/)?.[1] ?? ''
  const apiSourceRoot = [...xml.matchAll(/<source>([^<]+)<\/source>/g)].some(([, source]) =>
    /(?:^|\/)XsBigData\.Api\/?$/.test(source.trim().replaceAll(BS, '/')),
  )
  // coverlet 会为编译器生成的状态机再发一个指向同源码行的 class 块——
  // 以 (文件,行号) 去重取最大命中,否则可执行行被重复计数(总量虚增近一倍)
  const perFile = new Map()
  for (const m of apiClasses.matchAll(
    /<class name="[^"]*" filename="([^"]+)"[^>]*>([\s\S]*?)<\/class>/g,
  )) {
    // Coverlet 的源根可以落在 API 项目内或上级目录，filename 因此有两种相对口径。
    const filename = decodeURIComponent(m[1]).replaceAll(BS, '/')
    const projectPath = filename.match(/(?:^|\/)XsBigData\.Api\/(.+)$/)?.[1]
    // 源根在上级目录时，没有 API 路径段的行也可能来自编译链接的其他项目。
    if (!projectPath && (!apiSourceRoot || /^(?:\/|[a-z]+:|\.\.\/)/i.test(filename))) continue
    const file = projectPath ?? filename.replace(/^\.\//, '')
    if (file.startsWith('obj/') || file.startsWith('Migrations/')) continue
    const lines = perFile.get(file) ?? new Map()
    for (const ln of m[2].matchAll(/<line number="(\d+)" hits="(\d+)"/g)) {
      const lineNo = Number(ln[1])
      const hits = Number(ln[2])
      lines.set(lineNo, Math.max(lines.get(lineNo) ?? 0, hits))
    }
    perFile.set(file, lines)
  }
  const agg = new Map()
  for (const [file, lines] of perFile) {
    const parts = file.split('/')
    const key =
      parts.length >= 3 && (parts[0] === 'Features' || parts[0] === 'Infrastructure')
        ? `server:${parts[0]}/${parts[1]}`
        : `server:${parts[0].replace(/\.cs$/, '')}`
    const slot = agg.get(key) ?? { hit: 0, total: 0 }
    for (const hits of lines.values()) {
      slot.total++
      if (hits > 0) slot.hit++
    }
    agg.set(key, slot)
  }
  const rows = [...agg.entries()]
    .map(([k, v]) => [k, v])
    .sort((a, b) => a[1].hit / Math.max(1, a[1].total) - b[1].hit / Math.max(1, b[1].total))
  const sum = rows.reduce((acc, [, v]) => [acc[0] + v.hit, acc[1] + v.total], [0, 0])
  console.log(
    `== 服务端手写源码(剔除 obj/Migrations):${sum[0]}/${sum[1]} = ${((sum[0] * 100) / Math.max(1, sum[1])).toFixed(1)}% ==`,
  )
  for (const [k, { hit, total }] of rows) {
    const pct = (hit * 100) / Math.max(1, total)
    console.log(
      `${k.padEnd(42)}${pct.toFixed(1).padStart(6)}%  ${String(hit).padStart(5)}/${total}`,
    )
  }
  if (check) {
    for (const [key, floor] of Object.entries(THRESHOLDS)) {
      if (!key.startsWith('server:')) continue
      checkThreshold(agg, key, floor)
    }
  }
}

// ---- 前端(vitest json-summary) ----
function aggregateFrontend(json, label, prefix) {
  const agg = new Map()
  let total = null
  const marker = `/${prefix}/src/`
  for (const [path, d] of Object.entries(json)) {
    if (path === 'total') {
      total = d
      continue
    }
    const norm = path.replaceAll(BS, '/')
    // 键归一:取 `<app>/src/` 之后,相对/绝对路径同形,仓库目录名不再参与;
    // 找不到锚点说明口径漂移,原样保留行数仍进总量,输出里一眼可辨
    const at = norm.lastIndexOf(marker)
    const rel = at >= 0 ? norm.slice(at + marker.length) : norm
    const parts = rel.split('/')
    const key = parts.length > 1 ? `${prefix}:${parts.slice(0, -1).join('/')}` : `${prefix}:(root)`
    const slot = agg.get(key) ?? { hit: 0, total: 0 }
    slot.hit += d.lines.covered
    slot.total += d.lines.total
    agg.set(key, slot)
  }
  if (total) {
    console.log(
      `== ${label}:lines ${total.lines.pct}% / funcs ${total.functions.pct}% / branches ${total.branches.pct}% ==`,
    )
  }
  for (const [k, { hit, total: t }] of [...agg.entries()]
    .filter(([, v]) => v.total > 0)
    .sort((a, b) => a[1].hit / Math.max(1, a[1].total) - b[1].hit / Math.max(1, b[1].total))) {
    console.log(
      `${k.padEnd(42)}${((hit * 100) / Math.max(1, t)).toFixed(1).padStart(6)}%  ${String(hit).padStart(5)}/${t}`,
    )
  }
  return agg
}

const frontendInputs = []
if (webSummary) frontendInputs.push([webSummary, 'web/src', 'web'])
if (sharedSummary) frontendInputs.push([sharedSummary, 'shared/src', 'shared'])
if (portalSummary) frontendInputs.push([portalSummary, 'portal/src', 'portal'])
for (const [file, label, prefix] of frontendInputs) {
  const agg = aggregateFrontend(JSON.parse(await readFile(file, 'utf8')), label, prefix)
  if (check) {
    for (const [thKey, floor] of Object.entries(THRESHOLDS)) {
      const owner = thKey.includes(':') ? thKey.slice(0, thKey.indexOf(':')) : thKey
      if (owner !== prefix) continue
      checkThreshold(agg, thKey, floor)
    }
  }
}

if (check) {
  if (violations.length > 0) {
    console.error(`\n覆盖率阈值未达标:\n  ${violations.join('\n  ')}`)
    process.exit(1)
  }
  console.log('\n覆盖率阈值全部达标。')
}
