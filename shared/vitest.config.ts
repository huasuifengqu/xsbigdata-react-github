import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vitest/config'

// shared 独立口径:shared 用例此前只挂在 web vitest 的 include 下,同一套用例双执行、
// shared 代码反而不采集。node 环境打底,需要 DOM 的文件用 `// @vitest-environment jsdom`
// 文件级声明按需开;coverage 全量口径(含未触达文件),剔除生成物 contracts/guards
// (黄金基线逐字节对账,不可测也不该测)。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    setupFiles: ['src/test/setup.ts'],
    coverage: {
      all: true,
      include: ['src/**'],
      exclude: ['src/api/contracts/guards/**', 'src/test/**'],
      reporter: ['text', 'json-summary'],
    },
  },
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
