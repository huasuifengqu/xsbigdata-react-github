/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// 门户公网前端独立工程:与管理端同栈同模式,但刻意收窄依赖面(不引 echarts/signalr/hls,
// 沿袭源项目"攻击面隔离"设计);开发期 API 反代到同一 .NET 后端(5210)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiBase = env.VITE_API_BASE_URL ?? 'http://127.0.0.1:5210'
  return {
    test: {
      environment: 'jsdom',
      // jsdom 桩与 web 共用 shared/src/test/setup.ts 单份(防两处漂移)
      setupFiles: ['../shared/src/test/setup.ts'],
      passWithNoTests: true,
      coverage: {
        all: true,
        include: ['src/**'],
        exclude: ['src/test/**'],
        reporter: ['text', 'json-summary'],
      },
    },
    plugins: [
      react({
        compiler: true,
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
      },
    },
    server: {
      port: 5174,
      host: '::',
      proxy: {
        '/api': { target: apiBase, changeOrigin: true },
      },
    },
    build: {
      outDir: 'dist',
      // 产物语法统一 ES2024(与各 tsconfig target/lib 同档;tsconfig 漂移时 tsc 先红)
      target: 'es2024',
      chunkSizeWarningLimit: 650,
      // 开源组件声明的前端数据源(2026-11-02):按真实 bundle 模块图收集依赖与许可证全文,
      // scripts/gen-notices.mjs 读 dist/licenses.json 后合并后端 NuGet 清单,产出声明页数据
      license: { fileName: 'licenses.json' },
      rollupOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                // react 运行时 + @tanstack 全家(react-query 数据层 + react-router 接替者)
                // ——同组缓存稳定,版本演进节奏一致
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|@tanstack)[\\/]/,
              },
              // antd + @rc-component + @ant-design + dayjs 同组(rc 组件体量大,单独切组反而碎)
              {
                name: 'vendor-antd',
                test: /node_modules[\\/](antd|@rc-component|@ant-design|dayjs)[\\/]/,
              },
            ],
          },
        },
      },
    },
  }
})
