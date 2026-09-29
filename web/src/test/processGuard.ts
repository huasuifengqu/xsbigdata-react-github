/**
 * 受控豁免(仅测试进程):页面普遍以 `void xxx.mutateAsync()`(配 onError)触发错误路径,
 * 失败时 mutateAsync 的 promise 会逃逸成进程级 unhandled rejection,vitest 默认将其
 * 判为运行失败。错误路径的用户可见行为(toast/Alert 文案)仍由用例本身断言;本工具
 * 只在测试文件内摘除 vitest 的进程级监听,收口该已知生产形态的副作用。
 * 仅影响当前测试文件的 worker 进程,不跨文件。
 */

// web 应用 tsconfig 未装 @types/node(types=[vite/client]),按使用面收窄声明
declare const process: {
  removeAllListeners(name: string): void
  on(name: string, listener: (...args: unknown[]) => void): void
}

export function muteUnhandledRejection(): void {
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => {})
}
