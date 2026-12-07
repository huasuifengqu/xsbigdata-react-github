// 分层约束由 Oxc 解析 TypeScript/TSX 后检查。用法：npm run check:boundaries。
import { readdir, readFile } from 'node:fs/promises'
import { join, posix, relative, resolve } from 'node:path'
import { parseSync, Visitor } from 'oxc-parser'

const root = resolve(process.argv[2] ?? join(import.meta.dirname, '..'))
const sourceDirs = ['shared/src', 'web/src', 'portal/src']
const failures = []

const UI_PACKAGE = /^(?:antd|antd-mobile|@ant-design|react|react-dom)(?:\/|$)/
const ZOD_PACKAGE = /^zod(?:\/|$)/
const SHARED_API_IO = /^@shared\/api\/(?:http|queryClient)(?:\/|\.[cm]?tsx?$|$)/
const FETCH_FILE_EXEMPT = new Set(['web/src/lib/mapJson.ts', 'web/src/lib/farmland.ts'])
const BROWSER_GLOBALS = new Set(['globalThis', 'self', 'window'])

function importGroup(source) {
  if (source.startsWith('node:')) return [0, 'builtin']
  if (source.startsWith('../')) return [2, 'parent']
  if (source.startsWith('./')) return [3, 'sibling']
  if (source.startsWith('/')) return [4, 'index']
  return [1, 'external']
}

function checkImportOrder(imports, separators, report) {
  let previous
  for (const current of imports) {
    if (previous && !separators.some((start) => start >= previous.end && start < current.start)) {
      const [rank, group] = importGroup(current.source.value)
      const [previousRank] = importGroup(previous.source.value)
      if (rank < previousRank) {
        report(
          current.start,
          `import 分组次序颠倒(${group} 组出现在更早组之后)——import-x/order 对齐口径`,
        )
      } else if (
        rank === previousRank &&
        current.source.value.toLowerCase() < previous.source.value.toLowerCase()
      ) {
        report(
          current.start,
          `同组 import 未按字典序(${previous.source.value} → ${current.source.value})——import-x/order 对齐口径`,
        )
      }
    }
    previous = current
  }
}

function isStoreApiImport(file, source) {
  if (SHARED_API_IO.test(source)) return true
  if (source.startsWith('@/')) return /^@\/api(?:\/|$)/.test(source)
  if (!source.startsWith('.')) return false
  const target = posix.normalize(posix.join(posix.dirname(file), source))
  return /^(?:web|portal)\/src\/api(?:\/|$)/.test(target)
}

function literalString(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0].value.cooked
  }
}

function memberName(node) {
  if (node.type !== 'MemberExpression') return undefined
  if (!node.computed) return node.property.name
  return literalString(node.property)
}

function isBrowserReference(node, name) {
  if (node.type === 'Identifier') return node.name === name
  return memberName(node) === name && BROWSER_GLOBALS.has(node.object?.name)
}

function checkSource(file, source) {
  const lineOf = (start) => source.slice(0, start).split('\n').length
  const report = (start, message) => failures.push(`${file}:${lineOf(start)}  ${message}`)
  const result = parseSync(file, source)
  if (result.errors.length) {
    for (const error of result.errors) {
      report(error.labels[0]?.start ?? 0, `无法解析源码：${error.message}`)
    }
    return
  }

  const scope = file.match(/^shared\/src\/(domain|vm)\//)?.[1]
  const isTest = /\.test\.(ts|tsx)$/.test(file)
  const isPure = Boolean(scope) && !isTest
  const isStore = /^(?:web|portal)\/src\/stores\//.test(file) && !isTest
  const restrictFetch = /^(?:web|portal)\/src\//.test(file) && !FETCH_FILE_EXEMPT.has(file)

  const imports = []
  const separators = []
  const fetchExemptLines = new Set()
  for (const comment of result.comments) {
    if (/@vitest-environment\b/.test(comment.value)) separators.push(comment.start)
    if (!restrictFetch || !comment.value.includes('boundaries-exempt:')) continue
    for (const [offset, line] of comment.value.split('\n').entries()) {
      if (/\bboundaries-exempt:[ \t]*\S/.test(line)) {
        fetchExemptLines.add(lineOf(comment.start) + offset)
      }
    }
  }

  function checkImport(node) {
    const name = literalString(node.source)
    if (name === undefined || name === null) return
    if (ZOD_PACKAGE.test(name)) {
      report(node.start, 'zod 已退役(表单层=valibot,见 shared/src/schema),勿再引入')
    }
    if (isPure && UI_PACKAGE.test(name)) {
      report(
        node.start,
        `${scope} 层不得 import UI 库或框架视图件(${name})——只聚合与 UI 无关的语义`,
      )
    }
    if (isStore && isStoreApiImport(file, name)) {
      report(node.start, 'store 内不得 import api 模块——IO 编排外提到 hooks(见 R4-1)')
    }
  }

  const pureIo = 'domain/vm 层禁浏览器 IO——IO 归 effects 或皮层'
  const storeIo =
    'store 内不得直写浏览器 IO(window.location/localStorage/document.cookie)——归 effects 或 hooks'
  new Visitor({
    ImportDeclaration(node) {
      checkImport(node)
      // 副作用导入和单独的 import type 声明沿用原有排序口径。
      if (node.specifiers.length && node.importKind !== 'type') imports.push(node)
    },
    ImportExpression: checkImport,
    TSImportType: checkImport,
    ExportNamedDeclaration: checkImport,
    ExportAllDeclaration: checkImport,
    CallExpression(node) {
      const callee = node.callee
      if (memberName(callee) === 'mock' && callee.object?.name === 'vi') separators.push(node.start)
      if (!isBrowserReference(callee, 'fetch')) return
      if (isPure) report(node.start, pureIo)
      const line = lineOf(node.start)
      if (restrictFetch && !fetchExemptLines.has(line) && !fetchExemptLines.has(line - 1)) {
        report(
          node.start,
          '裸 fetch 被禁:API 调用必须走 @shared/api/http 的 http 实例;裸 fetch 仅限静态资源文件',
        )
      }
    },
    MemberExpression(node) {
      const object = node.object
      const name = memberName(node)
      if (
        isPure &&
        ['window', 'document', 'localStorage'].some((key) => isBrowserReference(object, key))
      ) {
        report(node.start, pureIo)
      }
      if (
        isStore &&
        ((name === 'location' && isBrowserReference(object, 'window')) ||
          (name === 'cookie' && isBrowserReference(object, 'document')) ||
          (node.computed && isBrowserReference(node, 'localStorage')))
      ) {
        report(node.start, storeIo)
      }
    },
    Identifier(node) {
      if (isStore && node.name === 'localStorage') report(node.start, storeIo)
    },
  }).visit(result.program)

  checkImportOrder(imports, separators, report)
}

const files = []
for (const dir of sourceDirs) {
  const entries = await readdir(join(root, dir), { withFileTypes: true, recursive: true })
  for (const entry of entries) {
    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(join(entry.parentPath, entry.name))
    }
  }
}

for (const file of files.sort()) {
  checkSource(relative(root, file).replaceAll('\\', '/'), await readFile(file, 'utf8'))
}

if (failures.length) {
  console.error(`分层边界守卫被破坏(共 ${failures.length} 处):`)
  for (const failure of failures) console.error(`  ✗ ${failure}`)
  process.exitCode = 1
} else {
  console.log(`✓ 分层边界守卫正常:${files.length} 个 TS 文件，全部规则通过`)
}
