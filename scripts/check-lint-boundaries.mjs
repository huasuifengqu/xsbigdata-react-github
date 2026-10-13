// 分层边界与模式禁令的结构性守卫:只依赖 node 内置模块的文本级扫描。
// 来路:这批约束原先由 ESLint 的 import-x/order、no-restricted-globals 承担,存在的意义正是
// 「TS7 切换日删除整个 ESLint 栈」后原样存活——ESLint 已整体退役,本脚本是这批约束的唯一载体,
// 改这里即改制度,别再考虑在别处开第二份。
// 用法:npm run check:boundaries;规则语义见各段注释。
import { readdir, readFile } from 'node:fs/promises'
import { join, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SRC_DIRS = ['shared/src', 'web/src', 'portal/src']

// 目录遍历:fs.readdir 的 recursive 选项(Node 20+)替代手写递归 walk,
// 返回的 entry 自带 parentPath(完整父目录路径),拼上 name 即文件全路径
const files = []
for (const dir of SRC_DIRS) {
  let entries
  try {
    entries = await readdir(join(ROOT, dir), { withFileTypes: true, recursive: true })
  } catch {
    continue
  }
  for (const entry of entries) {
    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name))
      files.push(join(entry.parentPath, entry.name))
  }
}
// 收尾统一排序:违规清单的呈现顺序不随平台 readdir 实现漂移(输出是确定性清单)
files.sort()
const sources = new Map()
for (const f of files) sources.set(f, await readFile(f, 'utf8'))

/** 仓库内相对路径:path.relative 兜平台分隔符差异,统一正斜杠展示口径 */
function relOf(f) {
  return relative(ROOT, f).replaceAll('\\', '/')
}

const failures = []
const push = (file, line, message) => failures.push(`${relOf(file)}:${line}  ${message}`)

/** 行级逃逸口:`boundaries-exempt: <理由>` 标记的行豁免本守卫——用于「形似但非违规」的合法场景;
 * 每个逃逸口必须带理由,审阅时一眼可查 */
const EXEMPT_RE = /boundaries-exempt:/

/** 剥离字符串字面量与注释后再扫描:测试/文档注释大量含「规则判据自身」的字面串,
 * 不剥离会把守卫测试当违规误伤 */
function stripStringsAndComments(src) {
  let out = ''
  let i = 0
  const n = src.length
  // 剥离全程保留换行:行号必须与原始文件一一对应,否则报错定位失准
  const keepNewlines = (from, to) => {
    for (let k = from; k < to; k++) if (src[k] === '\n') out += '\n'
  }
  while (i < n) {
    const ch = src[i]
    const next = src[i + 1]
    if (ch === '/' && next === '/') {
      while (i < n && src[i] !== '\n') i++
    } else if (ch === '/' && next === '*') {
      i += 2
      const start = i
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++
      keepNewlines(start, i)
      i += 2
    } else if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch
      i++
      const start = i
      while (i < n && src[i] !== quote) {
        if (src[i] === '\\') i++
        i++
      }
      keepNewlines(start, i)
      i++
      out += ' '
    } else {
      out += ch
      i++
    }
  }
  return out
}

/** 对单文件跑「剥离行做模式匹配 + 原始行做豁免判定」的共用骨架;当前判据直接在扫描段内联,
 * 保留该注释说明约定:剥离保行号,豁免标记在注释里会被剥离掉,豁免判定必须看原始行 */

// ── import 排序守卫:oxlint 未移植 import/order(分组 + 组内字典序),本段承接 ──
// 判据:groups 依位次不降、同组内按来源串大小写不敏感升序(分组表见 GROUP_RANK)。
// 只读静态 import/export-from 声明;副作用导入(import 'x',无 from 子句)不参与排序——
// import-x 的既定行为:移动它们会改变执行副作用(main.tsx 的 global.css 实证),镜像必须同样跳过;
// 动态 import() 与 require 不在 import-x 规则射程,同样不追
const GROUP_RANK = { builtin: 0, external: 1, internal: 2, parent: 3, sibling: 4, index: 5 }
const groupOf = (spec) => {
  if (spec.startsWith('node:')) return 'builtin'
  if (spec.startsWith('./')) return 'sibling'
  if (spec.startsWith('../')) return 'parent'
  if (spec.startsWith('/')) return 'index'
  if (spec.startsWith('@') || !spec.startsWith('.')) return 'external'
  return 'internal'
}
// 捕获段说明符内不含引号/分号:多行 import({ 换行 } from)天然跨越,且不会把无 from 的
// 副作用导入的来源串错配给下一条声明(引号边界挡住串接)。
// 前缀熔断 (?:(?!STATEMENT_START)...)*:本仓 semi:false,`export { x }` 这类无 from 无分号的
// 语句会让懒惰匹配一路吞到下一条声明的 from——遇到行首新语句关键词必须停。
// 只判 import 声明;export-from 不进射程——本仓的 re-export shim(门户 api/基建收编件)
// 按形态分布在文件中部,对它们做排序判红只会逼人把 shim 搬进头部,零收益
const ORDER_RE =
  /\bimport\s(?:(?!\b(?:import|export|const|let|var|function|type|interface)\b)[^;'"])*?from\s*['"]([^'"]+)['"]/g
for (const [f, src] of sources) {
  const stmts = []
  let m
  // 扫描用原始源码:import 声明的来源串是真实语法成分,过字符串剥离器会把 from 'x' 的
  // 引号内容抹成空格导致永不命中(空转缺陷,portal 扫场时实证);测试夹具里"import 语句
  // 出现在字符串里"的形态在本仓不存在,误报面为零
  ORDER_RE.lastIndex = 0
  let prevEnd = 0
  while ((m = ORDER_RE.exec(src)) !== null) {
    const spec = m[1]
    const line = src.slice(0, m.index).split('\n').length
    // 段分界豁免:vi.mock 提升语义(mock 工厂后的静态 import 是 vitest 的既定写法)与
    // @vitest-environment 中段切换(单文件双环境)都会合法地把 import 分成两段——组序基准
    // 在新段重置,不对跨段组序判罚;段内字典序与组序照常判定,豁免不放松段内纪律
    const segBreak = /vi\.mock\(|@vitest-environment/.test(src.slice(prevEnd, m.index))
    stmts.push({ spec, line, group: groupOf(spec), segBreak })
    prevEnd = m.index + m[0].length
  }
  let prevRank = -1
  let runStart = 0
  const checkRun = (lo, hi) => {
    for (let k = lo + 1; k < hi; k++) {
      if (stmts[k].spec.toLowerCase() < stmts[k - 1].spec.toLowerCase())
        push(
          f,
          stmts[k].line,
          `同组 import 未按字典序(${stmts[k - 1].spec} → ${stmts[k].spec})——import-x/order 对齐口径`,
        )
    }
  }
  for (let i = 0; i < stmts.length; i++) {
    const rank = GROUP_RANK[stmts[i].group]
    if (stmts[i].segBreak && i > runStart) {
      checkRun(runStart, i)
      runStart = i
      prevRank = rank
      continue
    }
    if (rank < prevRank) {
      push(
        f,
        stmts[i].line,
        `import 分组次序颠倒(${stmts[i].group} 组出现在更早组之后)——import-x/order 对齐口径`,
      )
      prevRank = rank
      runStart = i
      continue
    }
    if (rank !== prevRank) {
      checkRun(runStart, i)
      runStart = i
      prevRank = rank
    }
  }
  checkRun(runStart, stmts.length)
}

// ── zod 回魂禁令:表单层已迁 valibot(schema 在 shared/src/schema,双端共用),zod 及其子路径全仓禁入 ──
{
  const ZOD_RE = /from\s+['"]zod(\/|['"])/g
  for (const [f, src] of sources) {
    const code = stripStringsAndComments(src)
    ZOD_RE.lastIndex = 0
    let m
    while ((m = ZOD_RE.exec(code)) !== null) {
      const line = code.slice(0, m.index).split('\n').length
      push(relOf(f), line, 'zod 已退役(表单层=valibot,见 shared/src/schema),勿再引入')
    }
  }
}

// ── domain/vm 层纯净守卫(R3-1/R5-5):只聚合语义,不引 UI 库、不做浏览器 IO ──
// 判据按来源串(包名)而非符号名:UI 库入口形态太多(es/* 子路径、@ant-design 同族包),
// 只有包名稳定。测试文件豁免(*.test.ts 不进产物图)。
{
  const PURE_SCOPE_RE = /^shared\/src\/(domain|vm)\//
  const PURE_UI_RE = /^(?:antd|antd-mobile|@ant-design|react(?!-)|react-dom)(?:\/|$)/
  const PURE_IO_RE = /\bwindow\.|\blocalStorage\.|\bdocument\.|\bfetch\s*\(/
  for (const [f, src] of sources) {
    const rel = relOf(f)
    if (!PURE_SCOPE_RE.test(rel) || /\.test\.(ts|tsx)$/.test(rel)) continue
    const code = stripStringsAndComments(src)
    const lineOf = (idx) => code.slice(0, idx).split('\n').length
    let m
    const IMPORTS = /from\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g
    IMPORTS.lastIndex = 0
    while ((m = IMPORTS.exec(code)) !== null) {
      const spec = m[1] ?? m[2]
      if (PURE_UI_RE.test(spec)) {
        push(
          relOf(f),
          lineOf(m.index),
          `${rel.startsWith('shared/src/vm') ? 'vm' : 'domain'} 层不得 import UI 库或框架视图件(${spec})——只聚合与 UI 无关的语义`,
        )
      }
    }
    PURE_IO_RE.lastIndex = 0
    while ((m = PURE_IO_RE.exec(code)) !== null) {
      push(relOf(f), lineOf(m.index), 'domain/vm 层禁浏览器 IO——IO 归 effects 或皮层')
    }
  }
}

// ── store 纯状态守卫(R4-1):stores/ 内禁 import api 模块、禁 window.location/
// localStorage/document.cookie 直写——认证与提交的 IO 编排归 hooks/useAuthActions 与 effects ──
{
  const STORE_RE = /^(?:web|portal)\/src\/stores\//
  const STORE_API_IMPORT_RE = /from\s+['"](?:\.\.\/api\/|@shared\/api\/(http|queryClient))/
  const STORE_IO_RE = /\bwindow\.location\b|\blocalStorage\b|\bdocument\.cookie\b/
  for (const [f, src] of sources) {
    const rel = relOf(f)
    if (!STORE_RE.test(rel) || /\.test\.(ts|tsx)$/.test(rel)) continue
    const code = stripStringsAndComments(src)
    let m
    STORE_API_IMPORT_RE.lastIndex = 0
    while ((m = STORE_API_IMPORT_RE.exec(code)) !== null) {
      const line = code.slice(0, m.index).split('\n').length
      push(rel, line, 'store 内不得 import api 模块——IO 编排外提到 hooks(见 R4-1)')
    }
    STORE_IO_RE.lastIndex = 0
    while ((m = STORE_IO_RE.exec(code)) !== null) {
      const line = code.slice(0, m.index).split('\n').length
      push(
        rel,
        line,
        'store 内不得直写浏览器 IO(window.location/localStorage/document.cookie)——归 effects 或 hooks',
      )
    }
  }
}

// ── 裸 fetch 闸:API 调用一律走 @shared/api/http 的 http 实例(信封解包/CSRF/401 口径统一),
// 裸 fetch 仅限静态资源文件加载 ──
// 射程仅两端皮层:shared 的 http 基座(P6 换 fetch)是该闸的合法持有者,不在其内。
const FETCH_SCOPE_RE = /^(web|portal)\/src\//
const FETCH_FILE_EXEMPT = new Set([
  // 静态资源豁免:public/ 下的大 JSON 与 GeoJSON 文件端点(非信封响应,与 API 无关)
  'web/src/lib/mapJson.ts',
  'web/src/lib/farmland.ts',
])
const FETCH_RE = /\bfetch\s*\(/g
for (const [f, src] of sources) {
  const rel = relOf(f)
  if (!FETCH_SCOPE_RE.test(rel) || FETCH_FILE_EXEMPT.has(rel)) continue
  const code = stripStringsAndComments(src)
  FETCH_RE.lastIndex = 0
  let m
  // 豁免标记看原始行(注释会被剥离抹掉),命中行或其紧邻上一行(注释的自然位置)带标记即豁免
  const rawLines = src.split('\n')
  while ((m = FETCH_RE.exec(code)) !== null) {
    const line = code.slice(0, m.index).split('\n').length
    if (EXEMPT_RE.test(rawLines[line - 1] ?? '') || EXEMPT_RE.test(rawLines[line - 2] ?? ''))
      continue
    push(
      f,
      line,
      '裸 fetch 被禁:API 调用必须走 @shared/api/http 的 http 实例;裸 fetch 仅限静态资源文件(mapJson/farmland 已豁免)',
    )
  }
}

if (failures.length) {
  console.error(`分层边界守卫被破坏(共 ${failures.length} 处):`)
  for (const f of failures) console.error(`  ✗ ${f}`)
  console.error('提示:本守卫承接 ESLint 退役后的结构性约束,语义修正必须改这里,别在别处开第二份。')
  process.exit(1)
}
console.log(`✓ 分层边界守卫正常:${files.length} 个 TS 文件——import 排序、裸 fetch 闸均零违例`)
