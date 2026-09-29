import { describe, expect, it } from 'vitest'
import { collectMenuIds, echoCheckedLeaves, toCheckNodes } from './menuTree'

/** 后端菜单树形(名称字段 name;与 MenuNode 同构的最小面)。 */
const TREE = [
  {
    id: 1,
    name: '目录1',
    children: [
      {
        id: 11,
        name: '页面1',
        children: [
          { id: 111, name: '按钮1', children: [] },
          { id: 112, name: '按钮2', children: [] },
        ],
      },
      { id: 12, name: '页面2', children: [] },
    ],
  },
]

describe('toCheckNodes', () => {
  it('仅保留 id/label/children(叶子无 children 键)', () => {
    const nodes = toCheckNodes([
      {
        id: 1,
        name: '目录',
        children: [
          { id: 2, name: '页面', children: [{ id: 3, name: '按钮', children: [] }] },
          { id: 4, name: '叶子页', children: [] },
        ],
      },
    ])
    expect(nodes).toEqual([
      {
        id: 1,
        label: '目录',
        children: [
          { id: 2, label: '页面', children: [{ id: 3, label: '按钮' }] },
          { id: 4, label: '叶子页' },
        ],
      },
    ])
  })
})

describe('echoCheckedLeaves', () => {
  it('只回显"叶子 ∩ 已授权"(父级靠级联推导,防整树强制全勾)', () => {
    // 授权了 目录1、页面1、按钮1、页面2(目录/页面 id 会被丢弃,只留叶子)
    const granted = new Set([1, 11, 111, 12])
    const checked = echoCheckedLeaves(toCheckNodes(TREE), granted)
    expect(checked).toEqual(new Set([111, 12]))
  })
  it('空授权 = 空集', () => {
    expect(echoCheckedLeaves(toCheckNodes(TREE), new Set())).toEqual(new Set())
  })
})

describe('collectMenuIds', () => {
  it('全勾子树:提交含完整祖先链(全勾节点 ∪ 半勾祖先)', () => {
    // 叶子层面:按钮1、按钮2 全勾 + 页面2 勾
    const checked = new Set([111, 112, 12])
    const ids = collectMenuIds(toCheckNodes(TREE), checked)
    // 页面1 因两个按钮全勾而全勾;目录1 因 页面1 全勾 + 页面2 全勾而全勾 → 全链提交
    expect(new Set(ids)).toEqual(new Set([111, 112, 11, 12, 1]))
  })
  it('半勾:仅勾 按钮1 时,页面1/目录1 以半选祖先身份进入提交集合', () => {
    const ids = collectMenuIds(toCheckNodes(TREE), new Set([111]))
    expect(new Set(ids)).toEqual(new Set([111, 11, 1]))
  })
  it('未勾任何项 = 空集', () => {
    expect(collectMenuIds(toCheckNodes(TREE), new Set())).toEqual([])
  })
})
