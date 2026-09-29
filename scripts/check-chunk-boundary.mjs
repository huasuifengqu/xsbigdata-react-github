// 首屏闭包守卫(R8-2 验收的机器化):构建产物里,契约守卫 chunk(guards)不得出现在
// 入口 HTML 的静态引用面(modulepreload / script)——守卫只能经 schemas-loader 按需装载。
// 用法:node scripts/check-chunk-boundary.mjs <dist 目录>...(web 与 portal 各跑一次)。
// 同时把全部 chunk 文件清单列出来,供 .size-limit.json 预算核对。
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const dists = process.argv.slice(2)
if (!dists.length) {
  console.error('用法:node scripts/check-chunk-boundary.mjs <dist 目录>...')
  process.exit(1)
}

let failures = 0
for (const dist of dists) {
  let html
  try {
    html = await readFile(join(dist, 'index.html'), 'utf8')
  } catch {
    console.error(`✗ ${dist}: index.html 不存在(先 npm run build)`)
    failures++
    continue
  }
  const staticRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  const leaked = staticRefs.filter((ref) => /guards|contracts/i.test(ref))
  if (leaked.length) {
    console.error(`✗ ${dist}: 首屏 HTML 静态引用了契约守卫 chunk:${leaked.join(', ')}`)
    failures++
  }
  const files = await readdir(join(dist, 'assets'))
  const guardChunks = files.filter((f) => /guards/i.test(f))
  console.log(
    `✓ ${dist}: 入口静态引用无守卫 chunk;按需守卫块 ${guardChunks.length} 个;chunk 总数 ${files.length}`,
  )
}
process.exit(failures ? 1 : 0)
