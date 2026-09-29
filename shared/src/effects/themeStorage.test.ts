// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  THEME_KEY,
  applyThemeToDom,
  persistTheme,
  readThemeFromDom,
  readThemeFromStorage,
} from './themeStorage'

/**
 * 主题持久化副作用(R2-4)判据:cookie+localStorage 双写与清理、DOM 属性应用、
 * 跨标签读取、存储异常(隐私模式/损坏)静默兜底亮色。
 */

beforeEach(() => {
  // jsdom 不随用例串状态:cookie 与 localStorage 先清
  document.cookie = `${THEME_KEY}=; expires=Thu, 01 Jan 1970 00:00:00 GMT`
  localStorage.removeItem(THEME_KEY)
  applyThemeToDom('light')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('persistTheme / readThemeFromStorage(读写往返)', () => {
  it('dark:cookie 与 localStorage 双写,跨标签读取判暗色', () => {
    persistTheme('dark')
    expect(document.cookie).toContain(`${THEME_KEY}=1`)
    expect(localStorage.getItem(THEME_KEY)).toBe('1')
    expect(readThemeFromStorage()).toBe('dark')
  })

  it('light:localStorage 条目清除(而非残留空串)', () => {
    localStorage.setItem(THEME_KEY, '1')
    persistTheme('light')
    expect(localStorage.getItem(THEME_KEY)).toBeNull()
    expect(readThemeFromStorage()).toBe('light')
  })

  it('cookie 有旗标而 localStorage 为空 → 以 localStorage 口径判亮色', () => {
    document.cookie = `${THEME_KEY}=1; path=/`
    expect(readThemeFromStorage()).toBe('light')
  })
})

describe('applyThemeToDom / readThemeFromDom(DOM 应用)', () => {
  it('dark:html 落 data-theme、colorScheme 与底色', () => {
    applyThemeToDom('dark')
    const root = document.documentElement
    expect(root.getAttribute('data-theme')).toBe('dark')
    expect(root.style.colorScheme).toBe('dark')
    expect(root.style.backgroundColor).toBe('rgb(20, 26, 22)')
  })

  it('light:移除 data-theme 并还原亮色底', () => {
    applyThemeToDom('dark')
    applyThemeToDom('light')
    const root = document.documentElement
    expect(root.hasAttribute('data-theme')).toBe(false)
    expect(root.style.colorScheme).toBe('light')
    expect(root.style.backgroundColor).toBe('')
  })

  it('readThemeFromDom 读 DOM 属性而非存储(防闪脚本已先落属性)', () => {
    localStorage.setItem(THEME_KEY, '1')
    applyThemeToDom('light')
    expect(readThemeFromDom()).toBe('light')
    applyThemeToDom('dark')
    expect(readThemeFromDom()).toBe('dark')
  })
})

describe('存储异常兜底(隐私模式/不可用)', () => {
  it('localStorage 写入抛错 → persistTheme 不外抛(cookie 侧仍已写)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota')
      },
      removeItem: () => {},
    })
    expect(() => persistTheme('dark')).not.toThrow()
  })

  it('localStorage 读取抛错 → readThemeFromStorage 兜底亮色', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
    })
    expect(readThemeFromStorage()).toBe('light')
  })

  it('localStorage 不可用(非安全上下文旧浏览器形态)→ 兜底亮色', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(readThemeFromStorage()).toBe('light')
  })
})
