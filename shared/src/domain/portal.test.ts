import { describe, expect, it } from 'vitest'

import {
  PortalProjectItemStatusValues,
  PortalSupplyCategoryValues,
  PortalSupplyStatusValues,
} from '../api/contracts/enums'
import { APPLY_STATUS_META, SUPPLY_CATEGORY_LABELS, SUPPLY_STATUS_META } from './portal'

/**
 * 门户枚举展示映射单点(R1-3)双端同源:键穷尽由 Record 类型保证,这里钉住
 * 值本身(文案/语义色)——改文案是显式 diff,枚举加档漏译在键数对拍处先红。
 */
describe('SUPPLY_CATEGORY_LABELS', () => {
  it('与生成枚举键数对拍且键完全一致', () => {
    expect(Object.keys(SUPPLY_CATEGORY_LABELS).sort()).toEqual(
      [...PortalSupplyCategoryValues].sort(),
    )
  })

  it('每档都有非空文案', () => {
    for (const label of Object.values(SUPPLY_CATEGORY_LABELS)) {
      expect(label.trim()).not.toBe('')
    }
  })
})

describe('SUPPLY_STATUS_META', () => {
  it('与生成枚举键数对拍且键完全一致', () => {
    expect(Object.keys(SUPPLY_STATUS_META).sort()).toEqual([...PortalSupplyStatusValues].sort())
  })

  it('关键档位文案与语义色钉死', () => {
    expect(SUPPLY_STATUS_META.PendingReview).toEqual({ label: '待审核', color: 'warning' })
    expect(SUPPLY_STATUS_META.Published).toEqual({ label: '已发布', color: 'success' })
    expect(SUPPLY_STATUS_META.Rejected).toEqual({ label: '未通过', color: 'error' })
    expect(SUPPLY_STATUS_META.Withdrawn).toEqual({ label: '已撤回', color: 'info' })
  })
})

describe('APPLY_STATUS_META', () => {
  it('与生成枚举键数对拍且键完全一致', () => {
    expect(Object.keys(APPLY_STATUS_META).sort()).toEqual([...PortalProjectItemStatusValues].sort())
  })

  it('关键档位文案与语义色钉死', () => {
    expect(APPLY_STATUS_META.Pending).toEqual({ label: '待审核', color: 'warning' })
    expect(APPLY_STATUS_META.Approved).toEqual({ label: '已通过', color: 'success' })
    expect(APPLY_STATUS_META.Withdrawn).toEqual({ label: '已撤回', color: 'info' })
    expect(APPLY_STATUS_META.Rejected).toEqual({ label: '未通过', color: 'error' })
  })
})

it('双端共享的展示映射及嵌套徽标条目均不可写', () => {
  expect(Object.isFrozen(SUPPLY_CATEGORY_LABELS)).toBe(true)
  expect(Object.keys(SUPPLY_CATEGORY_LABELS)).toEqual(PortalSupplyCategoryValues)
  for (const table of [SUPPLY_STATUS_META, APPLY_STATUS_META]) {
    expect(Object.isFrozen(table)).toBe(true)
    for (const badge of Object.values(table)) {
      expect(Object.isFrozen(badge)).toBe(true)
    }
  }
})
