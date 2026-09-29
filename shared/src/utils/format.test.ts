import { describe, expect, it } from 'vitest'

import { formatDate, formatDateTime, formatShortDateTime } from './format'

/** 展示格式化:空值占位、非法串占位、合法串按档输出(dayjs 解析口径)。 */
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
