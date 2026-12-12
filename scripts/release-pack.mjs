#!/usr/bin/env node
// 发布包打包器：把「build 一次 + publish 一次 + 手工拷贝 wwwroot + 手工打 tar」的四步人工链，
// 收成一条可证的命令，与 `nkyoa` 的 `scripts/release-pack.mjs` 同构（同一套判据、同一种产物）。
//
// 背景：本仓的交付面是「一个后端目录 + 一个门户静态目录」，此前由 `scripts/publish.ps1` 与
// 两条手工 `dotnet publish` 拼成：
//   · `pwsh scripts/publish.ps1` 只把 `web/dist` 同步进 `server/XsBigData.Api/wwwroot`，
//     `portal/dist` 只构建不投递，交付物停在「部署机上的目录」而不是一个可校验的包；
//   · 后端 `dotnet publish -o /opt/xsbigdata` 直接落在运行目录，没有中间暂存，也没有回滚面；
//   · 没有任何判据拦 `appsettings.Production.json`（含真连接串）、`portal-files/`（用户上传）、
//     `*.pdb`、`*.map`——这几样会不会被带出去，取决于打包那个人当时记不记得。
// 本脚本把这条链钉成三个判据：
//
//  ① 只收白名单来源：`web/dist`、`portal/dist` 与 `dotnet publish` 的暂存输出，
//     不从工作区拷任何散件（仓根、`server/XsBigData.Api` 源码树一概不在来源里）；
//  ② 路径黑名单 fail-closed：隐藏文件/目录、本机生产配置、运行数据目录（门户上传）、
//     证书私钥、映射、调试符号、前后端源码；
//  ③ 内容扫描：本机凭据真值（`.env.local` / `appsettings.Production.json` 里的口令、密钥）
//     + 凭据形态 + DataProtection 密文前缀（CfDJ8）——只报文件与形态名，绝不回显命中的值。
//
// 用法：
//   npm run release:pack                        # 构建双端 + 发布后端 + 判据 + 归档
//   npm run release:pack -- --runtime linux-x64 # 指定 RID（框架依赖发布）
//   npm run release:pack -- --skip-build        # 复用现有 web/dist 与 portal/dist（须已存在）
//   npm run release:pack -- --skip-publish      # 复用已暂存的 server/（只重跑合成/判据/归档）
//   npm run release:pack -- --allow-dirty       # 允许工作树有未提交改动（默认拒绝）
//   npm run release:pack -- --no-archive        # 只产出 release/xsbigdata-react-bundle/，不打包
//   npm run release:pack -- --out <目录>         # 改落点（必须在仓内）
//   npm run release:pack -- --keep-stage        # 判据失败时保留暂存树供排查
//
// 退出码：0 = 包可交付；非 0 = 至少一条判据红，暂存树默认删除（--keep-stage 保留排查）。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const WEB_DIST = join(ROOT, 'web', 'dist')
const PORTAL_DIST = join(ROOT, 'portal', 'dist')
const SERVER_PROJECT = join(ROOT, 'server', 'XsBigData.Api', 'XsBigData.Api.csproj')
const BUNDLE_NAME = 'xsbigdata-react-bundle'
const MANIFEST_NAME = 'RELEASE-MANIFEST.json'
const README_NAME = 'README-RELEASE.md'

/**
 * 路径黑名单：命中即拒。按「段」「名」「后缀」三类分开写，理由各自注释。
 * `bin`/`obj` 在发布面上一律不该出现——它们只会在有人把源码树整目录塞进暂存树时出现。
 */
export const DENY_SEGMENTS = new Set([
  'node_modules',
  'test-results',
  'playwright-report',
  'coverage',
  'backups',
  'uploads',
  // 门户上传的两个运行时根：`portal-files` 是用户附件，`portal-files-staging` 是上传中途的
  // 临时文件。二者在部署机上是运行数据、要单独备份，任何一次「顺手同步」都不该把它们带上飞机。
  'portal-files',
  'portal-files-staging',
  'bin',
  'obj',
])

/** 精确文件名黑名单：这些名字本身就是凭据/一次性令牌/本机状态，不是业务内容。 */
export const DENY_NAMES = new Set([
  // 生产配置真身：手工由 .example 创建，含连接串与 BootstrapAdminPassword。
  // 注意 `.example` 模板不在黑名单里——它是要随包发出去给运维照抄的。
  'appsettings.Production.json',
  'dbsecret.bin',
  'dpcert.key',
  'setup-token.txt',
  'id_rsa',
  'id_ed25519',
  'migrator.db',
])

/** 后缀黑名单：证书/私钥、映射、调试符号、源码。发布面出现任意一个都不是「产物」。 */
export const DENY_SUFFIXES = [
  '.pem',
  '.pfx',
  '.p12',
  '.key',
  '.map',
  '.pdb',
  '.cs',
  '.csproj',
  '.slnx',
  '.sln',
  '.ts',
  '.tsx',
  '.jsx',
  '.local',
]

/** 文本扫描面：只读这些后缀；二进制（dll/so/png/woff2）不读，避免把字节序列误判成形态。 */
export const TEXT_EXTENSIONS = new Set([
  '.json',
  '.xml',
  '.config',
  '.txt',
  '.md',
  '.html',
  '.js',
  '.mjs',
  '.cjs',
  '.css',
  '.yml',
  '.yaml',
  '.ini',
  '.conf',
  '.sh',
  '.service',
  '.csv',
  '.sql',
])

/** 单文件文本扫描上限：超过即判「无法扫描」——发布包里不该有几十 MB 的文本。 */
const MAX_TEXT_BYTES = 32 * 1024 * 1024

/** 归一化相对路径：统一 `/`、去掉前导 `./` 与根分隔符。 */
export function normalizeRel(rel) {
  return String(rel).replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, '')
}

/**
 * 单条路径判据。返回 null = 放行；返回字符串 = 拒绝理由（不回显文件内容）。
 * 顺序：隐藏段 → 精确名 → 后缀 → 目录段。隐藏段放最前，`.env*`/`.git`/`.build-*` 一并覆盖。
 */
export function classifyReleasePath(rel) {
  const normalized = normalizeRel(rel)
  if (!normalized) return '空路径'
  const segments = normalized.split('/')
  for (const segment of segments) {
    if (segment.startsWith('.')) return `隐藏文件或目录「${segment}」`
  }
  const base = segments.at(-1)
  if (DENY_NAMES.has(base)) return `本机配置/凭据文件名「${base}」`
  // appsettings.Local.json / appsettings.Development.local.json 不以点开头，单独按后缀拦；
  // 正常的 appsettings.json 与 appsettings.Development.json、以及 .example 模板一律放行
  if (/^appsettings\.(?:.*\.)?local\.json$/i.test(base)) return `本地配置覆盖「${base}」`
  const lower = base.toLowerCase()
  for (const suffix of DENY_SUFFIXES) {
    if (lower.endsWith(suffix)) return `禁止入包的后缀「${suffix}」`
  }
  for (const segment of segments) {
    if (DENY_SEGMENTS.has(segment)) return `机器产物/运行时数据目录「${segment}」`
  }
  return null
}

/**
 * 目录/文件拷贝。
 * 不用裸 `cpSync` 的原因：它走 `copy_file_range`/reflink 快路径，在受限容器与部分 overlayfs 上
 * 会被 seccomp 拦成 EPERM，打包脚本会死在「拷贝自己刚构建出来的产物」这种不该失败的地方。
 * 快路径失败就退回读写拷贝；权限位随后由 normalizeModes 统一，不依赖拷贝是否保留模式。
 */
export function copyTree(src, dest, filter = () => true) {
  if (statSync(src).isDirectory()) {
    mkdirSync(dest, { recursive: true })
    for (const name of readdirSync(src)) {
      const from = join(src, name)
      if (!filter(from)) continue
      copyTree(from, join(dest, name), filter)
    }
    return
  }
  try {
    cpSync(src, dest)
  } catch (err) {
    if (!['EPERM', 'EXDEV', 'ENOSYS', 'ENOTSUP'].includes(err.code)) throw err
    writeFileSync(dest, readFileSync(src))
  }
}

/**
 * 发布包内的静态根以本轮构建为准。
 * `dotnet publish` 会把 `server/XsBigData.Api/wwwroot` 里现存的内容原样带出，而那份目录被
 * `.gitignore` 忽略——里面是哪一轮的产物取决于本机上一次跑 publish.ps1 的时间。
 * 这里整目录替换成本轮 `web/dist` 的非点文件副本，包因此开箱即可直服，也不会因隐藏文件触发判据。
 */
export function stageStaticAssets(stageDir, { webDist = WEB_DIST, portalDist = PORTAL_DIST } = {}) {
  const wwwroot = join(stageDir, 'server', 'wwwroot')
  rmSync(wwwroot, { recursive: true, force: true })
  copyTree(webDist, wwwroot, (src) => !basename(src).startsWith('.'))

  const portal = join(stageDir, 'portal')
  rmSync(portal, { recursive: true, force: true })
  copyTree(portalDist, portal, (src) => !basename(src).startsWith('.'))
}

/**
 * 静态资产端点清单非空判据。
 * `MapStaticAssets` 的资产端点来自 publish 时生成的 `XsBigData.Api.staticwebassets.endpoints.json`。
 * 清单若是空数组，运行时不会注册任何资产端点，`/assets/*`、`/favicon.svg` 会落到兜底鉴权端点
 * 返回 401——HTML 200、前端白屏。`missingIndexAssets` 只看文件在不在包里，看不出这种残缺
 * （文件在包里，只是从未被注册成端点），所以必须单独断言。
 * 2026-12-12 的本机部署现场踩到过：包内 assets 齐全，清单却是 `{"Endpoints":[]}`。
 */
export function staticAssetEndpointCount(serverDir) {
  const manifest = join(serverDir, 'XsBigData.Api.staticwebassets.endpoints.json')
  if (!existsSync(manifest)) return { count: 0, manifest, reason: 'missing' }
  const json = JSON.parse(readFileSync(manifest, 'utf8'))
  const endpoints = Array.isArray(json.Endpoints) ? json.Endpoints : []
  return { count: endpoints.length, manifest, reason: endpoints.length === 0 ? 'empty' : 'ok' }
}

/**
 * index.html 引用的资源必须齐全。
 * 少一个 hash 资源就是「白屏 + 一堆 404」，而发布包的判据只看路径与凭据，看不出这种残缺。
 * publish.ps1 当年就靠这一步发现拷贝中断并回滚，这里保留同一条断言的语义。
 */
export function missingIndexAssets(dir) {
  const indexPath = join(dir, 'index.html')
  if (!existsSync(indexPath)) return [`${relative(ROOT, dir) || dir}/index.html 缺失`]
  const html = readFileSync(indexPath, 'utf8')
  const missing = []
  const re = /(?:src|href)="(\/?[^"?#]+\.(?:js|css|woff2?))"/g
  for (const match of html.matchAll(re)) {
    const ref = match[1].replace(/^\//, '')
    if (ref.startsWith('http') || ref.startsWith('data:')) continue
    if (!existsSync(join(dir, ref))) missing.push(ref)
  }
  return missing
}

/**
 * 暂存树里可能混进来的本机配置，入包前剔除（不是「扫描失败」，是「这些文件本来就不属于包」）。
 * 来源是 `dotnet publish` 的默认行为：`appsettings.*.json` 会被当作 Content 拷进发布面。
 * 部署机上的生产配置按 `docs/部署指南.md` §3.1 在现场准备，包内只带 `.example` 模板。
 */
export const STRIP_NAMES = ['appsettings.Production.json', 'dbsecret.bin', 'setup-token.txt']

export function stripMachineConfig(stageDir) {
  const removed = []
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name)
      const st = statSync(abs)
      if (st.isDirectory()) {
        walk(abs)
        continue
      }
      if (STRIP_NAMES.includes(name) || /^appsettings\.(?:.*\.)?local\.json$/i.test(name)) {
        rmSync(abs, { force: true })
        removed.push(normalizeRel(relative(stageDir, abs)))
      }
    }
  }
  if (existsSync(stageDir)) walk(stageDir)
  return removed
}

/**
 * 权限归一：权限是打包器的职责、不是开发机的 umask。
 * 工作树常见 `664/775`（umask 002），原样入包会让 root 解压后全机可写、连解压目录本身都被改成 777。
 * 规则：目录 755；文件 644；需要被直接执行的（`*.sh` 与 `deploy/{bin,scripts}/*`）755。
 * 归档复核会再验一遍，归一漏了哪条就在归档阶段红。
 */
export function normalizeModes(stageDir) {
  for (const file of walkFiles(stageDir)) {
    chmodSync(file.abs, isExecutableRel(file.rel) ? 0o755 : 0o644)
  }
  // 目录单独一遍：walkFiles 只回文件
  const walkDirs = (dir) => {
    chmodSync(dir, 0o755)
    for (const name of readdirSync(dir)) {
      const abs = join(dir, name)
      if (statSync(abs).isDirectory()) walkDirs(abs)
    }
  }
  walkDirs(stageDir)
}

/** 交付面里需要可执行位的路径：部署脚本与运维包装器，其余一律 644。 */
export function isExecutableRel(rel) {
  const normalized = normalizeRel(rel)
  return (
    normalized.endsWith('.sh') ||
    normalized.startsWith('deploy/bin/') ||
    normalized.startsWith('deploy/scripts/')
  )
}

/** 递归列文件，返回按相对路径排序的 { rel, abs, size }。 */
export function walkFiles(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name)
    const st = statSync(abs)
    if (st.isDirectory()) walkFiles(abs, base, out)
    else out.push({ rel: normalizeRel(relative(base, abs)), abs, size: st.size })
  }
  return out
}

function isTextFile(rel) {
  const at = rel.lastIndexOf('.')
  return at >= 0 && TEXT_EXTENSIONS.has(rel.slice(at).toLowerCase())
}

const CJK = /[\u3000-\u303F\u3400-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/
const SECRETISH_VALUE = /^(?!\/)(?!https?:\/\/)[^\s"';,]{6,}$/

/** 值形态判定：凭据值无空格、非路径非 URL、含数字或符号、不带中日韩字符（文案不是凭据）。 */
function isSecretish(value) {
  const v = String(value).trim()
  if (!SECRETISH_VALUE.test(v)) return false
  if (CJK.test(v)) return false
  return /[\d!#$%^&*+/=.@~]/.test(v) && /[A-Za-z]/.test(v)
}

const PLACEHOLDER = [
  /^__[\s\S]*__$/,
  /^\$\{[\s\S]*\}$/,
  /^%[\s\S]*%$/,
  /^<[\s\S]*>$/,
  /^<redacted>$/i,
]
const isPlaceholder = (value) => PLACEHOLDER.some((re) => re.test(String(value).trim()))

/**
 * 形态尺子。每条都带「上下文 + 值形态」两道限定，避免把 UI 文案与比较运算判成凭据：
 * 本仓改密页有 `oldPassword = "请输入旧密码"`，压缩产物里有 `ChangePassword===!0`。
 */
export const FORMS = [
  {
    id: '连接串口令段',
    re: /(?:^|["';,]\s*)(?:password|pwd)\s*=\s*([^"';\s]{4,})/gim,
    accept: (value) => !isPlaceholder(value) && isSecretish(value),
  },
  {
    id: '配置键行内字面量',
    re: /["'`]([a-z0-9_$]*(?:password|passwd|secret|api[-_]?key|access[-_]?key|access[-_]?token|refresh[-_]?token|private[-_]?key|credential)[a-z0-9_$]*)["'`]\s*[:=]\s*["'`]([^"'`]{4,})["'`]/gi,
    accept: (_key, value) => !isPlaceholder(value) && isSecretish(value),
  },
  { id: '私钥块', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g, accept: () => true },
  {
    id: 'Authorization 字面量',
    re: /\bauthorization\b["'`]?\s*[:=]\s*["'`]?\s*bearer\s+([A-Za-z0-9+/_-]{20,}={0,2})/gi,
    accept: (value) => !isPlaceholder(value),
  },
]

/** 形态扫描：命中只报文件与形态名，绝不回显值本身（门禁日志会被贴进终端历史与台账）。 */
export function findCredentialForms(text, file) {
  const hits = []
  for (const form of FORMS) {
    form.re.lastIndex = 0
    for (const match of text.matchAll(form.re)) {
      const groups = match.slice(1)
      if (form.accept(...groups)) {
        hits.push({ file, form: form.id })
        break
      }
    }
  }
  return hits
}

const LOCAL_SECRET_KEY = /(?:PASS|PWD|SECRET|TOKEN|KEY|COOKIE|AUTH|CREDENTIAL)/i
const MIN_SECRET_LENGTH = 8

/**
 * 本机凭据真值清单——扫描用的 needle，本身绝不入包。
 * 三个来源：
 *   · 仓根 `.env.local`（本机联调地址与口令，`.gitignore` 已忽略）；
 *   · `server/XsBigData.Api/appsettings.Production.json`（生产配置真身，含连接串与超管口令）；
 *   · `scripts/.sessions.local`（冒烟账号会话票据，若存在）。
 * 缺席不是红——CI 与干净检出上就没有，但读数里要说破「真值扫描这一层没跑」。
 */
export function collectLocalSecrets(root = ROOT) {
  const secrets = []
  const push = (source, key, value) => {
    const v = String(value).trim()
    if (!v || v.length < MIN_SECRET_LENGTH) return
    if (/^(?:__.*__|\$\{.*\}|%.*%|<.*>)$/.test(v)) return
    if (v.startsWith('/') || v.includes('://')) return // 路径与 URL 不是凭据，且会大面积误命中
    secrets.push({ source, key, value: v })
  }

  const envPath = join(root, '.env.local')
  if (existsSync(envPath)) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
      if (!m) continue
      const [, key, raw] = m
      if (!LOCAL_SECRET_KEY.test(key)) continue
      push('.env.local', key, raw.replace(/^["']|["']$/g, ''))
    }
  }

  // 生产配置是 JSONC（允许注释），按行取「凭据键 + 长字面量」，不引 JSON.parse
  const prodPath = join(root, 'server', 'XsBigData.Api', 'appsettings.Production.json')
  if (existsSync(prodPath)) {
    const text = readFileSync(prodPath, 'utf8')
    const lineRe =
      /["']?([A-Za-z0-9_$.[\]]*(?:Password|Pwd|Secret|Token|ApiKey|HmacKey|Connection[A-Za-z]*)[A-Za-z0-9_$.[\]]*)["']?\s*:\s*["']([^"']{8,})["']/gi
    for (const m of text.matchAll(lineRe)) push('appsettings.Production.json', m[1], m[2])
    const connRe = /(?:^|[;\s])(?:Password|Pwd)=([^;"'\s]{8,})/gi
    for (const m of text.matchAll(connRe))
      push('appsettings.Production.json:连接串', 'Password', m[1])
  }

  const sessionPath = join(root, 'scripts', '.sessions.local')
  if (existsSync(sessionPath)) {
    try {
      const tree = JSON.parse(readFileSync(sessionPath, 'utf8'))
      for (const [identity, node] of Object.entries(tree?.identities ?? {})) {
        for (const [key, value] of Object.entries(node ?? {})) {
          if (typeof value !== 'string' || !LOCAL_SECRET_KEY.test(key)) continue
          push('scripts/.sessions.local', `${identity}.${key}`, value)
        }
      }
    } catch {
      // 半截的会话文件照样是凭据面；这里不红，形态扫描照扫
    }
  }

  return secrets
}

/** 真值扫描：needle 出现在任意 haystack 里即命中。值的出现本身就是事实，不做豁免。 */
export function findLocalSecretLeaks(secrets, haystacks) {
  const hits = []
  for (const { source, key, value } of secrets) {
    for (const { file, text } of haystacks) {
      if (!text.includes(value)) continue
      hits.push({ file, secret: `${source} 的 ${key}`, form: '本机凭据真值出现' })
    }
  }
  return hits
}

/**
 * 暂存树总判定：路径黑名单 + 本机凭据真值 + 凭据形态 + DataProtection 密文前缀。
 * 只返回「文件 + 形态名」，绝不返回值本身。
 */
export function scanReleaseTree(stageDir, { root = ROOT } = {}) {
  const failures = []
  const files = walkFiles(stageDir)
  const haystacks = []

  for (const file of files) {
    const reason = classifyReleasePath(file.rel)
    if (reason) {
      failures.push(`${file.rel}：${reason}`)
      continue
    }
    if (!isTextFile(file.rel)) continue
    if (file.size > MAX_TEXT_BYTES) {
      failures.push(`${file.rel}：文本文件超过 ${MAX_TEXT_BYTES} 字节，无法完成凭据扫描`)
      continue
    }
    const text = readFileSync(file.abs, 'utf8')
    haystacks.push({ file: file.rel, text })
    for (const hit of findCredentialForms(text, file.rel)) {
      failures.push(`${hit.file}：${hit.form}`)
    }
    // DataProtection 密文头（会话 Cookie / 密钥环 XML 都以此开头）：发布包里不该出现
    if (text.includes('CfDJ8')) failures.push(`${file.rel}：出现 DataProtection 密文前缀（CfDJ8）`)
  }

  const secrets = collectLocalSecrets(root)
  for (const hit of findLocalSecretLeaks(secrets, haystacks)) {
    failures.push(`${hit.file} 出现 ${hit.secret} 的真值——${hit.form}`)
  }

  return { failures, files, secrets: secrets.length }
}

/** 逐文件 sha256（流式读，避免把大 DLL 整份读进内存）。 */
async function hashFile(abs) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(abs)) hash.update(chunk)
  return hash.digest('hex')
}

/** 生成清单：文件哈希 + 提交号。清单自身不纳入 files（自引用无意义）。 */
export async function buildManifest(stageDir, meta) {
  const files = {}
  let totalBytes = 0
  for (const file of walkFiles(stageDir)) {
    if (file.rel === MANIFEST_NAME) continue
    files[file.rel] = await hashFile(file.abs)
    totalBytes += file.size
  }
  return {
    schemaVersion: 1,
    name: meta.name,
    version: meta.version,
    commit: meta.commit,
    dirty: meta.dirty,
    runtime: meta.runtime,
    builtAt: new Date().toISOString(),
    ...(meta.stripped?.length ? { stripped: meta.stripped } : {}),
    counts: { files: Object.keys(files).length, bytes: totalBytes },
    files,
  }
}

/** 归档条目归一：`./server/x.dll` → `server/x.dll`；目录条目的尾斜杠去掉。 */
export function normalizeArchiveEntry(entry) {
  return normalizeRel(entry).replace(/\/$/, '')
}

// ─────────────────────────── CLI ───────────────────────────

function parseArgs(argv) {
  const args = {
    skipBuild: false,
    skipPublish: false,
    allowDirty: false,
    noArchive: false,
    keepStage: false,
    runtime: null,
    out: 'release',
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--skip-build') args.skipBuild = true
    else if (a === '--skip-publish') args.skipPublish = true
    else if (a === '--allow-dirty') args.allowDirty = true
    else if (a === '--no-archive') args.noArchive = true
    else if (a === '--keep-stage') args.keepStage = true
    else if (a === '--runtime') {
      const value = argv[++i]
      if (!value || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
        throw new Error('--runtime 形如 linux-x64 / win-x64，只允许小写字母、数字与连字符')
      }
      args.runtime = value
    } else if (a === '--out') {
      const value = argv[++i]
      if (!value) throw new Error('--out 需要一个目录')
      args.out = value
    } else if (a === '--help' || a === '-h') {
      console.log(
        '用法：node scripts/release-pack.mjs [--skip-build] [--skip-publish] [--runtime <rid>] ' +
          '[--out <dir>] [--allow-dirty] [--no-archive] [--keep-stage]',
      )
      process.exit(0)
    } else {
      throw new Error(`未知参数：${a}`)
    }
  }
  args.outDir = resolve(ROOT, args.out)
  if (!args.outDir.startsWith(ROOT + sep)) {
    throw new Error('--out 必须落在本仓工作区内（发布包不应写到仓外）')
  }
  return args
}

function run(cmd, cmdArgs, { allowFailure = false, cwd = ROOT, env = process.env } = {}) {
  const isNpm = cmd === 'npm' || cmd === 'npx'
  // Windows 上 npm/npx 是 .cmd，不经 shell 直接 spawn 会 EINVAL；shell:true 下再传 args 数组
  // 会触发 Node 的 DEP0190，所以命令与参数拼成一个字符串。本脚本的参数全是内部常量，不含外部输入。
  const res =
    process.platform === 'win32' && isNpm
      ? spawnSync([cmd, ...cmdArgs].join(' '), { cwd, env, stdio: 'inherit', shell: true })
      : spawnSync(cmd, cmdArgs, { cwd, env, stdio: 'inherit' })
  if (res.error) throw new Error(`${cmd} 起进程失败：${res.error.message}`)
  if (res.status !== 0 && !allowFailure) {
    throw new Error(`${cmd} ${cmdArgs.join(' ')} 退出码 ${res.status ?? 'null'}`)
  }
  return res.status ?? 1
}

function capture(cmd, cmdArgs, { cwd = ROOT, env = process.env } = {}) {
  const res = spawnSync(cmd, cmdArgs, { cwd, env, encoding: 'utf8', windowsHide: true })
  if (res.error) throw new Error(`${cmd} 起进程失败：${res.error.message}`)
  if (res.status !== 0) throw new Error(`${cmd} ${cmdArgs.join(' ')} 退出码 ${res.status}`)
  return res.stdout.trim()
}

/**
 * 归档器必须是 GNU tar：Windows 自带的 C:\Windows\System32\tar.exe 是 bsdtar，建归档时不看源
 * 文件模式，一律写 0666/0777。先用 git --exec-path 推导 Git for Windows 附带的 tar，
 * 再退回 PATH 上的 tar/gtar。
 */
function resolveTar() {
  const candidates = []
  if (process.platform === 'win32') {
    try {
      const execPath = capture('git', ['--exec-path'])
      candidates.push(resolve(execPath, '..', '..', '..', 'usr', 'bin', 'tar.exe'))
    } catch {
      // git 缺失会在 preflight 更早报错；这里继续试 PATH
    }
  }
  candidates.push('tar', 'gtar')
  for (const candidate of new Set(candidates)) {
    const res = spawnSync(candidate, ['--version'], { encoding: 'utf8', windowsHide: true })
    if (!res.error && res.status === 0 && `${res.stdout}${res.stderr}`.includes('GNU tar')) {
      return candidate
    }
  }
  throw new Error(
    '找不到 GNU tar：Windows 自带的 tar.exe 是 bsdtar，会把归档权限写成 0666/0777。' +
      '请安装 Git for Windows（自带 usr/bin/tar.exe）后重跑，或改在 Linux 上打包',
  )
}

/** GNU tar 的 -z/-tzf 会另起 gzip：PowerShell 下 Git 的 usr/bin 不在 PATH，要把 tar 同目录补进去。 */
function tarEnvironment(tar) {
  if (!isAbsolute(tar)) return process.env
  return { ...process.env, PATH: `${dirname(tar)}${delimiter}${process.env.PATH ?? ''}` }
}

function preflight(args) {
  if (!existsSync(SERVER_PROJECT)) throw new Error(`后端工程不存在：${SERVER_PROJECT}`)
  // 发布包目录必须已被忽略：否则一次 git add -A 就把 bundle 与 tar 入库。
  // 必须带尾斜杠：.gitignore 里写的是 `release/`，而 git check-ignore 对「不带斜杠的目录名」
  // 只在目录已存在时才命中；首次发布会话里 release/ 还不存在，裸 `release` 会返回 1 而误判。
  const outRel = relative(ROOT, args.outDir) || 'release'
  const ignored = spawnSync(
    'git',
    ['check-ignore', '-q', outRel.endsWith('/') ? outRel : `${outRel}/`],
    {
      cwd: ROOT,
      windowsHide: true,
    },
  )
  if (ignored.status !== 0) {
    throw new Error(`${outRel}/ 未被 .gitignore 覆盖——先补忽略规则，避免发布产物入库`)
  }
  const dirty = capture('git', ['status', '--porcelain']) !== ''
  if (dirty && !args.allowDirty) {
    throw new Error(
      '工作树有未提交改动：发布包必须对应一个可复现的提交（确需打包用 --allow-dirty）',
    )
  }
  return { dirty, commit: capture('git', ['rev-parse', '--short', 'HEAD']) }
}

function writeReleaseReadme(stageDir, { includeDeploy }) {
  const lines = [
    '# 发布包说明',
    '',
    '本包由 `npm run release:pack` 生成，只含三类来源：',
    '',
    '- `server/`：`dotnet publish -c Release` 输出；`server/wwwroot/` 已被替换为本轮 `web/dist`，',
    '  后端同源直服管理端 SPA，开箱即可用；',
    '- `portal/`：本轮 `portal/dist`，门户独立域名静态托管用（站点必须挂域名根，静态资源走 `/assets/**`）；',
    '- `deploy/`：仅在仓内存在该目录时随包（单元文件、反代模板、恢复说明）。',
    '',
    '## 刻意不入包',
    '',
    '生产配置真身 `appsettings.Production.json`（只带 `.example` 模板，真值在现场按',
    '`docs/部署指南.md` §3.1 填写）、本机凭据（`.env*`、`*.local.json`、`setup-token.txt`）、',
    '门户上传的两个运行时根（`portal-files/`、`portal-files-staging/`，属用户数据，单独备份）、',
    '证书私钥（`*.pfx/.p12/.pem/.key`）、源码映射（`*.map`）、调试符号（`*.pdb`）、',
    '前后端源码（`.cs/.ts/.tsx`）、e2e 与覆盖率产物。',
    '',
    includeDeploy
      ? '`deploy/` 来自仓内同名目录，按 `docs/部署指南.md` 核对后使用。'
      : '本包未含 `deploy/`：反代与 systemd 单元按 `docs/部署指南.md` §3.7 / §5 自建。',
    '',
    '## 上机顺序（详见 docs/部署指南.md §5）',
    '',
    '1. `systemctl stop xsbigdata-api`（排空业务写入）；',
    '2. 维护账号执行 `--database-maintenance=prepare`（迁移必须先于新版启动）；',
    '3. `rsync -a --update server/ /opt/xsbigdata/`——`--update` 保护运维替换过的 `farmland-images/`；',
    '4. `rsync -a --delete portal/ /var/www/portal/`（门户站点单独发放）；',
    '5. `systemctl start xsbigdata-api`，按 §4 的 11 项启动校验过一遍。',
    '',
    '`portal-files/` 与 DataProtection 密钥目录在版本目录之外，替换 `server/` 不会动它们。',
    '',
    '## 校验',
    '',
    '- `sha256sum -c <archive>.sha256` 校验归档；',
    '- `RELEASE-MANIFEST.json` 给出逐文件 sha256、提交号与运行时；',
    '- 归档内属主固定为 `0/0`，目录 755、文件 644/755：root 解压也不会把目标目录改成 777。',
    '',
  ]
  writeFileSync(join(stageDir, README_NAME), lines.join('\n'), 'utf8')
}

/** GNU tar -tv 的条目头（配合 --numeric-owner）：`drwxr-xr-x 0/0 0 2026-11-15 16:02 ./`。 */
export function archiveEntryProblem(line) {
  const match = /^([-dlh])([rwxStTs-]{9})\s+(\S+)\s/.exec(line)
  if (!match) return '无法识别的条目头（类型或权限位格式不符）'
  const [, type, perms, owner] = match
  if (owner !== '0/0') return `属主应为 0/0，实际 ${owner}`
  if (type === 'l') return null
  if (perms[4] === 'w' || perms[7] === 'w') return '不得 group/other 可写'
  if (type === 'd') return perms === 'rwxr-xr-x' ? null : '目录权限应为 755'
  return perms === 'rw-r--r--' || perms === 'rwxr-xr-x' ? null : '文件权限应为 644 或 755'
}

function verifyArchive(stageDir, archiveRel, tar, env) {
  // cwd 在暂存树内、归档路径用相对形式：Windows 盘符的 `C:` 会被 GNU tar 当成远程主机名
  const entries = capture(tar, ['-tzf', archiveRel], { cwd: stageDir, env })
    .split(/\r?\n/)
    .map(normalizeArchiveEntry)
    .filter((e) => e && e !== '.')
  const failures = []
  for (const entry of entries) {
    const reason = classifyReleasePath(entry)
    if (reason) failures.push(`${entry}：${reason}`)
  }
  const headers = capture(tar, ['--numeric-owner', '-tvzf', archiveRel], { cwd: stageDir, env })
    .split(/\r?\n/)
    .filter(Boolean)
  for (const line of headers) {
    const reason = archiveEntryProblem(line)
    if (reason) failures.push(`${line}：${reason}`)
  }
  return { entries, failures }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  const { dirty, commit } = preflight(args)

  const outDir = args.outDir
  const stageDir = join(outDir, BUNDLE_NAME)
  // --skip-publish 的语义是「复用上一轮 dotnet publish」，所以不能把整个暂存树先删掉；
  // 只清掉本轮会重建的部分，server/ 原样保留
  const preserveServer = args.skipPublish && existsSync(join(stageDir, 'server'))
  if (preserveServer) {
    for (const name of ['portal', 'deploy', MANIFEST_NAME, README_NAME]) {
      rmSync(join(stageDir, name), { recursive: true, force: true })
    }
  } else {
    rmSync(stageDir, { recursive: true, force: true })
  }
  mkdirSync(stageDir, { recursive: true })

  try {
    if (!args.skipBuild) {
      console.log('── ① 前端构建（npm run build：web + portal + 三方声明）')
      run('npm', ['run', 'build'])
    }
    for (const [label, dir] of [
      ['web/dist', WEB_DIST],
      ['portal/dist', PORTAL_DIST],
    ]) {
      if (!existsSync(join(dir, 'index.html'))) {
        throw new Error(`${label}/index.html 不存在：先跑 npm run build，或去掉 --skip-build`)
      }
    }

    if (!args.skipPublish) {
      // 前端产物必须先落进源树 wwwroot，再 publish：`MapStaticAssets` 的端点清单
      // （`XsBigData.Api.staticwebassets.endpoints.json`）是 publish 时按 wwwroot 内容生成的。
      // 那份目录被 .gitignore 忽略，若此时为空（本机没跑过 publish.ps1），清单就是
      // `{"Endpoints":[]}`，运行时一个资产端点都不注册 —— 包内文件齐全、部署后 HTML 200，
      // 但 /assets/*、/favicon.svg 全部落到兜底鉴权端点返回 401（前端白屏）。
      // 2026-12-12 的本机部署即此故障；下方 ③ 之后再断言一次清单非空，防回归。
      const sourceWwwroot = join(dirname(SERVER_PROJECT), 'wwwroot')
      rmSync(sourceWwwroot, { recursive: true, force: true })
      copyTree(WEB_DIST, sourceWwwroot, (src) => !basename(src).startsWith('.'))
      console.log('── ② 后端发布（dotnet publish -c Release）')
      const publishArgs = [
        'publish',
        SERVER_PROJECT,
        '-c',
        'Release',
        '-o',
        join(stageDir, 'server'),
        '--nologo',
        '-v',
        'q',
        // 发布面不带调试符号：PDB 含源文件路径，对生产排障的价值低于泄露面
        '-p:DebugType=None',
        '-p:DebugSymbols=false',
      ]
      if (args.runtime) publishArgs.push('-r', args.runtime)
      run('dotnet', publishArgs)
    }
    if (!existsSync(join(stageDir, 'server'))) {
      throw new Error('server/ 暂存目录不存在：先发布后端，或去掉 --skip-publish')
    }

    console.log('── ③ 合成交付面（web/dist → server/wwwroot，portal/dist → portal/）')
    stageStaticAssets(stageDir)
    for (const [label, dir] of [
      ['server/wwwroot', join(stageDir, 'server', 'wwwroot')],
      ['portal', join(stageDir, 'portal')],
    ]) {
      const missing = missingIndexAssets(dir)
      if (missing.length > 0)
        throw new Error(`${label} 缺 index.html 引用的资源：${missing.join(', ')}`)
    }

    // 静态资产端点清单必须非空：清单为空表示「文件在包里、但运行时没注册成端点」，
    // 部署后 /assets/* 一律 401（HTML 200、前端白屏），文件齐全性检查看不出来。
    const assetEndpoints = staticAssetEndpointCount(join(stageDir, 'server'))
    if (assetEndpoints.count === 0) {
      throw new Error(
        `静态资产端点清单为空（${relative(ROOT, assetEndpoints.manifest) || assetEndpoints.manifest}，` +
          `${assetEndpoints.reason === 'missing' ? '文件缺失' : 'Endpoints 为 []'}）：` +
          'dotnet publish 时 server/XsBigData.Api/wwwroot 必须是本轮 web/dist，' +
          '否则 MapStaticAssets 不注册资产端点，部署后 /assets/* 全是 401',
      )
    }
    const stripped = stripMachineConfig(stageDir)
    if (stripped.length > 0) {
      console.warn(`   · 已剔除本机配置（不随包）：${stripped.join(', ')}`)
    }

    // deploy/ 在场则一并收入（单元文件、反代模板、恢复说明），本仓目前未提供该目录
    const deployDir = join(ROOT, 'deploy')
    const includeDeploy = existsSync(deployDir) && statSync(deployDir).isDirectory()
    if (includeDeploy) copyTree(deployDir, join(stageDir, 'deploy'))

    console.log('── ④ 暂存树判据（路径黑名单 + 凭据真值/形态）')
    const scan = scanReleaseTree(stageDir)
    if (scan.failures.length > 0) {
      for (const failure of scan.failures) console.error(`::error::${failure}`)
      throw new Error(`暂存树有 ${scan.failures.length} 条判据未通过，拒绝出包`)
    }
    console.log(
      `   通过：${scan.files.length} 个文件；本机凭据 needle ${scan.secrets} 条（只用于比对，不入包）`,
    )
    if (scan.secrets === 0) {
      console.warn(
        '   · 本机凭据文件缺席（.env.local / appsettings.Production.json）——真值扫描这一层没跑，' +
          '「包内无凭据」只由路径黑名单与形态扫描担保',
      )
    }

    writeReleaseReadme(stageDir, { includeDeploy })
    const manifest = await buildManifest(stageDir, {
      name: pkg.name,
      version: pkg.version,
      commit,
      dirty,
      runtime: args.runtime ?? 'current',
      stripped,
    })
    writeFileSync(join(stageDir, MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

    if (args.noArchive) {
      console.log(`\n✓ 发布包已就绪：${relative(ROOT, stageDir)}/（未归档）`)
      return
    }

    console.log('── ⑤ 权限归一、归档与归档条目复核')
    normalizeModes(stageDir)
    const tar = resolveTar()
    const tarEnv = tarEnvironment(tar)
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '')
    const archivePath = join(outDir, `xsbigdata-react-${commit}-${stamp}.tar.gz`)
    // 相对路径 + cwd=暂存树：避开 Windows 盘符冒号（GNU tar 会把它当 host:path）。
    // 属主钉 0/0：否则 GNU tar 会把本机账号名/uid 写进归档，root 解压后文件归一个服务器上不存在的 uid；
    // 权限位由源文件带入（目录 755、文件 644），下面的复核拒绝 666/777
    const archiveRel = relative(stageDir, archivePath).replaceAll('\\', '/')
    run(tar, ['-czf', archiveRel, '--owner=0', '--group=0', '--numeric-owner', '.'], {
      cwd: stageDir,
      env: tarEnv,
    })
    const archive = verifyArchive(stageDir, archiveRel, tar, tarEnv)
    if (archive.failures.length > 0) {
      for (const failure of archive.failures) console.error(`::error::归档条目 ${failure}`)
      rmSync(archivePath, { force: true })
      throw new Error('归档条目复核未通过，已删除归档')
    }
    const archiveHash = await hashFile(archivePath)
    writeFileSync(`${archivePath}.sha256`, `${archiveHash}  ${basename(archivePath)}\n`, 'utf8')
    console.log(
      `   归档 ${archive.entries.length} 个条目全部通过；sha256 ${archiveHash.slice(0, 12)}…`,
    )
    console.log(`\n✓ 发布包：${relative(ROOT, archivePath)}`)
    console.log(`✓ 校验和：${relative(ROOT, `${archivePath}.sha256`)}`)
  } catch (err) {
    if (!args.keepStage) rmSync(stageDir, { recursive: true, force: true })
    console.error(`\n::error::发布包未生成：${err.message}`)
    if (args.keepStage) console.error(`暂存树保留在 ${relative(ROOT, stageDir)}/ 供排查`)
    process.exitCode = 1
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main()
}
