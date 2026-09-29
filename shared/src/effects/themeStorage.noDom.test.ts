import { describe, expect, it } from 'vitest'

import { readThemeFromDom } from './themeStorage'

/**
 * 无 DOM 环境(vitest node 口径/SSR 预渲染)的缺省臂:themeStorage 其余判据在
 * themeStorage.test.ts(jsdom 口径)——缺 document 时 readThemeFromDom 缺省亮色,
 * 环境本身就是该臂的判据,故独立成文件不开 DOM。
 */
describe('readThemeFromDom(无 DOM 环境)', () => {
  it('缺 document 时缺省亮色,不抛错', () => {
    expect(typeof document).toBe('undefined')
    expect(readThemeFromDom()).toBe('light')
  })
})
