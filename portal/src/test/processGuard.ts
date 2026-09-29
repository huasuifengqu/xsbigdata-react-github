/**
 * 受控豁免(仅测试进程,思路照搬 web/src/test/processGuard.ts):页面普遍以
 * `void xxx.mutateAsync()`(配 onSuccess/页面级 Alert)触发提交,失败时 mutateAsync
 * 的 promise 会逃逸成进程级 unhandled rejection,vitest 默认将其判为运行失败。
 * 失败路径的用户可见行为(Alert 文案/验证码刷新)仍由用例本身断言;本工具只在
 * 测试文件内摘除 vitest 的进程级监听,收口该已知生产形态的副作用。仅影响当前
 * 测试文件的 worker 进程,不跨文件。
 */

// portal 应用 tsconfig 未装 @types/node(types=[vite/client]),按使用面收窄声明
declare const process: {
  removeAllListeners(name: string): void
  on(name: string, listener: (...args: unknown[]) => void): void
}

export function muteUnhandledRejection(): void {
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => {})
}
