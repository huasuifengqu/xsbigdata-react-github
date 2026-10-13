import { describe, expect, it } from 'vitest'

import { readThemeFromStorage } from './themeStorage'

/**
 * 无 DOM 环境(vitest node 口径/SSR 预渲染)的缺省臂:themeStorage 其余判据在
 * themeStorage.test.ts(jsdom 口径)——store 初值走 readThemeFromStorage(防闪脚本
 * 2026-10-13 移除),缺 localStorage 时缺省亮色不抛错,环境本身就是该臂的判据,
 * 故独立成文件不开 DOM。
 */
describe('readThemeFromStorage(无 DOM 环境)', () => {
  it('缺 localStorage 时缺省亮色,不抛错', () => {
    expect(typeof localStorage).toBe('undefined')
    expect(readThemeFromStorage()).toBe('light')
  })
})
