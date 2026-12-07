import { describe, expect, it } from 'vitest'

import { INDUSTRY_CODE_BY_NAME, INDUSTRY_META, INDUSTRY_NAMES } from './industries'

/**
 * 产业字典单测(R3-5):钉住三张表的同源一致性与穷尽性——
 * 名称清单、路径码表、反查表互为镜像;后端/运营侧增删产业时这里先红。
 */

describe('七大产业字典', () => {
  it('名称清单恰为七产业且无重复', () => {
    expect(INDUSTRY_NAMES).toHaveLength(7)
    expect(new Set(INDUSTRY_NAMES).size).toBe(7)
  })

  it('路径码表每个 code 都映射到合法产业名', () => {
    for (const name of Object.values(INDUSTRY_META)) {
      expect(INDUSTRY_NAMES).toContain(name as (typeof INDUSTRY_NAMES)[number])
    }
  })

  it('反查表覆盖全部七产业且与码表互为镜像', () => {
    expect(Object.keys(INDUSTRY_CODE_BY_NAME)).toHaveLength(7)
    for (const [code, name] of Object.entries(INDUSTRY_META)) {
      expect(INDUSTRY_CODE_BY_NAME[name as (typeof INDUSTRY_NAMES)[number]]).toBe(code)
    }
  })

  it('共享字典不可写，产业与路径码按现有顺序枚举', () => {
    expect(Object.isFrozen(INDUSTRY_NAMES)).toBe(true)
    expect(Object.isFrozen(INDUSTRY_META)).toBe(true)
    expect(Object.isFrozen(INDUSTRY_CODE_BY_NAME)).toBe(true)
    expect(Object.values(INDUSTRY_META)).toEqual(INDUSTRY_NAMES)
    expect(Object.keys(INDUSTRY_META)).toEqual([
      'liangyou',
      'shucai',
      'chaguo',
      'huahui',
      'shuichan',
      'zhongye',
      'zhongcaoyao',
    ])
  })
})
