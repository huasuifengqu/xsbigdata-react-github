// 覆盖率口径固化与阈值拦截(2026-09-29 覆盖率提升方案 §四/§五):
//   后端:读 coverlet Cobertura,剔除 obj/ 与 Migrations/(约 7.3 万行不可测产物)后按
//         Features/Infrastructure 二级目录聚合,输出手写源码行覆盖分区表;
//   前端:读 vitest json-summary(coverage.include 决定口径,web 与 shared 各自独立跑),
//         按一/二级目录聚合。
//   --check:按 THRESHOLDS 比对(区域级,防全局均值幻觉),跌破即非零退出——
//         仓库无 CI,这是覆盖率门禁的本地拦截点;阈值只升不降,上调须伴随说明提交。
//
// 用法:
//   node scripts/coverage-summary.mjs --cobertura <path/to/coverage.cobertura.xml>
//   node scripts/coverage-summary.mjs --web <coverage-summary.json> [--shared <coverage-summary.json>]
//   node scripts/coverage-summary.mjs --cobertura <...> --check
import { readFile } from 'node:fs/promises'

// ---- 区域级阈值(行覆盖 %;2026-09-29 方案 §五,值 = 各批次 DoD - 5pt 余量) ----
// server 聚合键:<root>/<Feature|Infrastructure>/<子目录>;web/shared 聚合键见 aggregateFrontend
// 首轮实际值固化后 ratchet 只升不降(2026-09-29 执行轮):
// Auth/Devices 首轮 68.7/47.2 低于 DoD 预设(角色授权写路径覆盖不及预期,§九回填),按实际取整固化;
// web:components 批次 E 已落地(80.1),阈值上调至承诺值 65。
const THRESHOLDS = {
  'server:Infrastructure': 60,
  'server:Features/Auth': 65,
  'server:Features/Devices': 45,
  'shared:api': 55,
  'shared': 50,
  'web:components': 65,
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

if (!coberturaPath && !webSummary && !sharedSummary) {
  console.error('用法: --cobertura <xml> / --web <json> / --shared <json>,可组合;--check 启用阈值拦截')
  process.exit(2)
}

const violations = []

// ---- 服务端(Cobertura) ----
if (coberturaPath) {
  const xml = await readFile(coberturaPath, 'utf8')
  // coverlet 会为编译器生成的状态机再发一个指向同源码行的 class 块——
  // 以 (文件,行号) 去重取最大命中,否则可执行行被重复计数(总量虚增近一倍)
  const perFile = new Map()
  for (const m of xml.matchAll(/<class name="[^"]*" filename="([^"]+)"[^>]*>([\s\S]*?)<\/class>/g)) {
    let file = decodeURIComponent(m[1]).replaceAll(BS, '/')
    const marker = 'XsBigData.Api/'
    if (!file.includes(marker)) continue
    file = file.slice(file.indexOf(marker) + marker.length)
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
    const key = parts.length >= 3 && (parts[0] === 'Features' || parts[0] === 'Infrastructure')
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
  console.log(`== 服务端手写源码(剔除 obj/Migrations):${sum[0]}/${sum[1]} = ${((sum[0] * 100) / Math.max(1, sum[1])).toFixed(1)}% ==`)
  for (const [k, { hit, total }] of rows) {
    const pct = (hit * 100) / Math.max(1, total)
    console.log(`${k.padEnd(42)}${pct.toFixed(1).padStart(6)}%  ${String(hit).padStart(5)}/${total}`)
  }
  if (check) {
    for (const [key, floor] of Object.entries(THRESHOLDS)) {
      if (!key.startsWith('server:')) continue
      const v = agg.get(key)
      const pct = v ? (v.hit * 100) / Math.max(1, v.total) : 0
      if (pct < floor) violations.push(`${key} ${pct.toFixed(1)}% < ${floor}%`)
    }
  }
}

// ---- 前端(vitest json-summary) ----
function aggregateFrontend(json, label, prefix) {
  const agg = new Map()
  let total = null
  for (const [path, d] of Object.entries(json)) {
    if (path === 'total') {
      total = d
      continue
    }
    const rel = path.replaceAll(BS, '/').split('xsbigdata-react/').pop()
    const parts = rel.split('/')
    const key = parts.length > 3 ? `${prefix}:${parts.slice(1, -1).join('/')}` : `${prefix}:${rel}`
    const slot = agg.get(key) ?? { hit: 0, total: 0 }
    slot.hit += d.lines.covered
    slot.total += d.lines.total
    agg.set(key, slot)
  }
  if (total) {
    console.log(`== ${label}:lines ${total.lines.pct}% / funcs ${total.functions.pct}% / branches ${total.branches.pct}% ==`)
  }
  for (const [k, { hit, total: t }] of [...agg.entries()].filter(([, v]) => v.total > 0)
    .sort((a, b) => a[1].hit / Math.max(1, a[1].total) - b[1].hit / Math.max(1, b[1].total))) {
    console.log(`${k.padEnd(42)}${((hit * 100) / Math.max(1, t)).toFixed(1).padStart(6)}%  ${String(hit).padStart(5)}/${t}`)
  }
  return agg
}

if (webSummary) {
  const agg = aggregateFrontend(JSON.parse(await readFile(webSummary, 'utf8')), 'web/src', 'web')
  if (check) {
    const floor = THRESHOLDS['web:components']
    let hit = 0
    let total = 0
    for (const [k, v] of agg) {
      if (k === 'web:components') {
        hit += v.hit
        total += v.total
      }
    }
    const pct = (hit * 100) / Math.max(1, total)
    if (pct < floor) violations.push(`web:components ${pct.toFixed(1)}% < ${floor}%`)
  }
}

if (sharedSummary) {
  const agg = aggregateFrontend(JSON.parse(await readFile(sharedSummary, 'utf8')), 'shared/src', 'shared')
  if (check) {
    const apiFloor = THRESHOLDS['shared:api']
    const api = agg.get('shared:api') ?? { hit: 0, total: 0 }
    const apiPct = (api.hit * 100) / Math.max(1, api.total)
    if (apiPct < apiFloor) violations.push(`shared:api ${apiPct.toFixed(1)}% < ${apiFloor}%`)
    let hit = 0
    let total = 0
    for (const v of agg.values()) {
      hit += v.hit
      total += v.total
    }
    const pct = (hit * 100) / Math.max(1, total)
    if (pct < THRESHOLDS['shared']) violations.push(`shared ${pct.toFixed(1)}% < ${THRESHOLDS['shared']}%`)
  }
}

if (check) {
  if (violations.length > 0) {
    console.error(`\n覆盖率阈值未达标:\n  ${violations.join('\n  ')}`)
    process.exit(1)
  }
  console.log('\n覆盖率阈值全部达标。')
}
