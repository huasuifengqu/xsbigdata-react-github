import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const apps = [
  { name: 'web', login: 'src/pages/login/index.tsx', limit: 350_000 },
  { name: 'portal', login: 'src/pages/auth/Login.tsx', limit: 310_000 },
]

function staticFiles(manifest, roots) {
  const seen = new Set()
  const files = new Set()
  const stack = [...roots]
  while (stack.length) {
    const key = stack.pop()
    if (seen.has(key)) continue
    seen.add(key)
    const chunk = manifest[key]
    if (!chunk) throw new Error(`构建清单缺少 ${key}`)
    if (chunk.file.endsWith('.js')) files.add(chunk.file)
    stack.push(...(chunk.imports ?? []))
  }
  return [...files]
}

for (const { name, login, limit } of apps) {
  const dist = join(name, 'dist')
  const manifest = JSON.parse(await readFile(join(dist, '.vite', 'manifest.json'), 'utf8'))
  const files = staticFiles(manifest, ['index.html', login])
  const sizes = await Promise.all(
    files.map(async (file) => gzipSync(await readFile(join(dist, file)), { level: 9 }).length),
  )
  const size = sizes.reduce((total, bytes) => total + bytes, 0)
  console.log(
    `${name} 登录静态 JS：${(size / 1000).toFixed(1)} / ${limit / 1000} kB gzip，${files.length} 个文件`,
  )
  if (size > limit) process.exitCode = 1
  if (name === 'web') {
    for (const page of ['monitor', 'workbench']) {
      const files = staticFiles(manifest, [
        'index.html',
        'src/layouts/MainLayout.tsx',
        `src/pages/${page}/index.tsx`,
      ])
      if (files.some((file) => /\/vendor-echarts-/.test(file))) {
        console.error(`${page} 路由不应静态加载 ECharts`)
        process.exitCode = 1
      }
    }
  }
}
