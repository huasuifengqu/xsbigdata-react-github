import { describe, expect, it } from 'vitest'

import {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  formatShortDateTime,
} from './format'

/** 展示格式化:空值占位、非法串占位、合法串按档输出(原生 Date/Intl 解析口径)。 */
describe('展示格式化', () => {
  it.each([
    [formatDate, '2026-09-29'],
    [formatDateTime, '2026-09-29 08:30'],
    [formatShortDateTime, '09-29 08:30'],
  ])('%p 输出对应档位', (fn, expected) => {
    expect(fn('2026-09-29 08:30:00')).toBe(expected)
  })

  it.each([[null], [undefined], [''], ['不是日期']])('空值/非法串(%p)显示占位符', (value) => {
    expect(formatDate(value)).toBe('-')
    expect(formatDateTime(value)).toBe('-')
    expect(formatShortDateTime(value)).toBe('-')
  })

  it('占位符可覆盖', () => {
    expect(formatDate(null, '—')).toBe('—')
  })
})

/**
 * 相对时间:分钟/小时/天逐档(zh-CN + numeric:'auto',-1/-2 天折叠「昨天/前天」),
 * ≥7 天回落 YYYY-MM-DD;偏移量现场基于 Date.now() 构造,远离分档边界防抖动。
 * 输出形态已对 Node 26(full-icu)实测:zh-CN 无空格,"前天" 为 auto 档特殊形。
 */
describe('相对时间格式化', () => {
  it('1 分钟内显示「刚刚」', () => {
    expect(formatRelativeTime(new Date())).toBe('刚刚')
  })

  it('5 分钟前(分钟档)', () => {
    expect(formatRelativeTime(new Date(Date.now() - 5 * 60_000))).toBe('5分钟前')
  })

  it('3 小时前(小时档)', () => {
    expect(formatRelativeTime(new Date(Date.now() - 3 * 3_600_000))).toBe('3小时前')
  })

  it('2 天前折叠为「前天」,3 天前为常规形态(zh-CN auto 档特殊形)', () => {
    expect(formatRelativeTime(new Date(Date.now() - 2 * 86_400_000))).toBe('前天')
    expect(formatRelativeTime(new Date(Date.now() - 3 * 86_400_000))).toBe('3天前')
  })

  it('未来时刻带符号直出「N 后」', () => {
    expect(formatRelativeTime(new Date(Date.now() + 2 * 60_000))).toBe('2分钟后')
  })

  it('7 天以上回落 YYYY-MM-DD;字符串/毫秒时间戳与 Date 同口径', () => {
    const distant = Date.now() - 30 * 86_400_000
    expect(formatRelativeTime(new Date(distant))).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(formatRelativeTime(distant)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(formatRelativeTime(new Date(distant).toISOString())).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it.each([[''], ['不是日期']])('空串/非法串(%p)回落占位符', (value) => {
    expect(formatRelativeTime(value)).toBe('-')
  })
})
