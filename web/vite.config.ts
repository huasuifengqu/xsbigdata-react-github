/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// 开发期 API/WebSocket 反代到 xsbigdata 后端(5210):浏览器视角始终同源,
// Cookie(XS.Auth)语义不跨站,无需 CORS;VITE_API_BASE_URL 可按机器覆盖
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const apiBase = env.VITE_API_BASE_URL ?? 'http://127.0.0.1:5210'
  return {
    test: {
      environment: 'jsdom',
      // shared 用例归 shared 独立口径(shared/vitest.config.ts),此处不再双执行
      include: ['src/**/*.test.{ts,tsx}'],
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
        // React Compiler 自动 memo 化(plugin-react 6 原生 compiler 选项,走 oxc 管道)
        compiler: true,
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        // shared 为纯 TS 源码内部包(非 npm 发布),bundler 直接消费源文件
        '@shared': fileURLToPath(new URL('../shared/src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      // 双栈监听:127.0.0.1 与 ::1 均可达,避免 localhost 解析回退阻塞首屏
      host: '::',
      proxy: {
        '/api': { target: apiBase, changeOrigin: true },
        // SignalR:WebSocket 升级必须 ws:true,否则客户端降级 SSE/长轮询
        '/alert-hub': { target: apiBase, changeOrigin: true, ws: true },
      },
    },
    build: {
      outDir: 'dist',
      // 产物语法统一 ES2024(与各 tsconfig target/lib 同档;tsconfig 漂移时 tsc 先红)
      target: 'es2024',
      // vendor-antd 单块(antd+rc+icons+dayjs 同组)gzip 约 310KB,上限随之放宽
      chunkSizeWarningLimit: 1000,
      // 开源组件声明的前端数据源(2026-11-02):同 portal,产物 dist/licenses.json 供
      // scripts/gen-notices.mjs 合并成声明数据(前端+后端一份口径)
      license: { fileName: 'licenses.json' },
      rollupOptions: {
        output: {
          // 拆稳定 vendor(Vite 8 键名为 codeSplitting,旧名 advancedChunks 已弃用):
          // 业务代码改动不再使三方库缓存整体失效;echarts/zrender 独立成块对齐源项目口径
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
              { name: 'vendor-echarts', test: /node_modules[\\/](echarts|zrender)[\\/]/ },
            ],
          },
        },
      },
    },
  }
})
