import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// vitest globals=false:手动挂 after-each 清理,避免 Modal/portal 多用例互相污染
afterEach(() => cleanup())

/**
 * 组件测试集中 jsdom 桩(F1):antd 控件在 jsdom 下依赖的浏览器 API 缺失会直接抛错,
 * 集中在此一处装配,vitest 经 setupFiles 引入;新增桩先看这里是否已有。
 */

// antd 弹层/表格测量依赖 ResizeObserver(jsdom 未实现)
if (typeof globalThis.ResizeObserver === 'undefined') {
  class SlimResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  ;(globalThis as Record<string, unknown>).ResizeObserver = SlimResizeObserver
}

// matchMedia:antd Grid.useBreakpoint / theme 算法在 jsdom 下需要
if (typeof window !== 'undefined' && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

// scrollIntoView:表单校验失败聚焦/消息列表滚动在 jsdom 无实现
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {}
}
