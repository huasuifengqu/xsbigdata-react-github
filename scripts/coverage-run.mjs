// 一条命令复现四个覆盖率口径并汇总(2026-09-30 覆盖率第二轮基建):
//   web/portal/shared 三个 vitest 口径(coverage 配置在各工程 vite/vitest 配置内,
//   产出 <app>/coverage/coverage-summary.json)+ 服务端 dotnet Cobertura,
//   最后交 coverage-summary.mjs 汇总输出;--check 透传做阈值拦截。
//   键归一在 coverage-summary.mjs 内完成,主仓与镜像仓结果一致。
//
// 用法:
//   npm run coverage                     # 四口径全跑
//   npm run coverage -- --check          # 全跑 + 阈值拦截
//   npm run coverage -- --skip-server    # 仅三前端(服务端迭代由 dotnet 侧自行跑)
//   npm run coverage:server              # 仅服务端
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'

const args = process.argv.slice(2)
const check = args.includes('--check')
const serverOnly = args.includes('--server-only')
const skipServer = args.includes('--skip-server')

// Windows 下 npm 是 npm.cmd:Node 对批处理直接 spawn 拒为 EINVAL,走 shell 又有参数拼接
// 弃用告警——优先直调 node 旁的 npm-cli.js;找不到时退回裸 npm
function npmCommand() {
  if (process.platform !== 'win32') return { cmd: 'npm', prefix: [] }
  const cli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  return existsSync(cli) ? { cmd: process.execPath, prefix: [cli] } : { cmd: 'npm', prefix: [] }
}

const npmCmd = npmCommand()
// dotnet/node 为 .exe,spawn 无需 shell;npm 经 npmCommand() 解析后同样直调
function runNpm(cmdArgs) {
  const r = spawnSync(npmCmd.cmd, [...npmCmd.prefix, ...cmdArgs], { stdio: 'inherit' })
  if (r.error) fail(r.error)
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function run(cmd, cmdArgs) {
  const r = spawnSync(cmd, cmdArgs, { stdio: 'inherit' })
  if (r.error) fail(r.error)
  if (r.status !== 0) process.exit(r.status ?? 1)
}

function fail(err) {
  console.error(`子进程启动失败:${err}`)
  process.exit(1)
}

if (!serverOnly) {
  runNpm(['run', 'test:coverage', '--workspace', 'web'])
  runNpm(['run', 'test:coverage', '--workspace', 'portal'])
  runNpm(['run', 'test:coverage:shared'])
}

let cobertura = null
if (!skipServer) {
  const resultsDir = join('server', 'TestResults')
  // --collect 与值必须两个独立参数:合并写法(`--collect:"…;Format=…"` )会被 MSBuild 拒为未知开关
  run('dotnet', [
    'test',
    join('server', 'XsBigData.slnx'),
    '--collect',
    'XPlat Code Coverage',
    '--results-directory',
    resultsDir,
    '--nologo',
  ])
  cobertura = newestFile(resultsDir, 'coverage.cobertura.xml')
  if (!cobertura) {
    console.error('dotnet test 未产出 coverage.cobertura.xml,检查 XPlat Code Coverage 采集器')
    process.exit(1)
  }
}

const sumArgs = ['scripts/coverage-summary.mjs']
if (cobertura) sumArgs.push('--cobertura', cobertura)
if (!serverOnly) {
  sumArgs.push(
    '--web',
    join('web', 'coverage', 'coverage-summary.json'),
    '--shared',
    join('shared', 'coverage', 'coverage-summary.json'),
    '--portal',
    join('portal', 'coverage', 'coverage-summary.json'),
  )
}
if (check) sumArgs.push('--check')
run(process.execPath, sumArgs)

function newestFile(root, name) {
  if (!existsSync(root)) return null
  // 递归 readdir(Node 20+)替代手写 walk:entry 自带 parentPath,拼上 name 即全路径
  let best = null
  for (const e of readdirSync(root, { withFileTypes: true, recursive: true })) {
    if (!e.isFile() || e.name !== name) continue
    const p = join(e.parentPath, e.name)
    if (best === null || statSync(p).mtimeMs > statSync(best).mtimeMs) best = p
  }
  return best
}
