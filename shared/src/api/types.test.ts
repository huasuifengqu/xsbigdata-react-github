import { describe, expect, it } from 'vitest'

import { firstNavPath, toNavItems, type MenuNode } from './types'

/**
 * 菜单树 → 侧栏导航树(R2 契约):过滤判据(Button/隐藏/停用不进树)、
 * 相对路径拼接父前缀、空目录收拢;首个可见 Page 即登录落地页。
 */

const menu = (overrides: Partial<MenuNode> & Pick<MenuNode, 'id' | 'name'>): MenuNode => ({
  parentId: null,
  path: null,
  component: null,
  menuType: 'Page',
  perms: null,
  icon: null,
  visible: true,
  state: true,
  orderBit: 0,
  keepAlive: false,
  children: [],
  ...overrides,
})

describe('toNavItems', () => {
  it('Button/隐藏/停用三类菜单不进树', () => {
    const items = toNavItems([
      menu({ id: 1, name: '按钮', menuType: 'Button' }),
      menu({ id: 2, name: '隐藏页', visible: false }),
      menu({ id: 3, name: '停用页', state: false }),
    ])
    expect(items).toEqual([])
  })

  it('可见 Page:相对路径拼接父前缀,绝对路径原样', () => {
    const items = toNavItems([
      menu({ id: 1, name: '工作台', path: 'workbench', icon: 'appstore' }),
      menu({ id: 2, name: '台账', path: '/ledgers' }),
    ])
    expect(items).toEqual([
      { key: 1, title: '工作台', icon: 'appstore', path: '/workbench', children: [] },
      { key: 2, title: '台账', icon: null, path: '/ledgers', children: [] },
    ])
  })

  it('无 path 的 Page 不进树(不可达即不渲染)', () => {
    expect(toNavItems([menu({ id: 1, name: '幽灵页' })])).toEqual([])
  })

  it('Directory 递归展开:子路径拼父 path,父自身不落 path', () => {
    const items = toNavItems([
      menu({
        id: 10,
        name: '系统管理',
        menuType: 'Directory',
        path: '/console',
        children: [
          menu({ id: 11, name: '用户', path: 'users' }),
          menu({ id: 12, name: '角色', path: '/console/roles' }),
        ],
      }),
    ])
    expect(items).toEqual([
      {
        key: 10,
        title: '系统管理',
        icon: null,
        path: null,
        children: [
          { key: 11, title: '用户', icon: null, path: '/console/users', children: [] },
          { key: 12, title: '角色', icon: null, path: '/console/roles', children: [] },
        ],
      },
    ])
  })

  it('目录下无可视 Page(子全被过滤)则整个目录丢弃', () => {
    const items = toNavItems([
      menu({
        id: 10,
        name: '空目录',
        menuType: 'Directory',
        path: '/console',
        children: [menu({ id: 11, name: '隐藏页', visible: false })],
      }),
    ])
    expect(items).toEqual([])
  })

  it('目录无 path 时子项沿用上层前缀', () => {
    const items = toNavItems([
      menu({
        id: 10,
        name: '根目录',
        menuType: 'Directory',
        children: [menu({ id: 11, name: '子页', path: 'leaf' })],
      }),
      menu({ id: 12, name: '兄弟页', path: 'sibling' }),
    ])
    expect(items).toEqual([
      {
        key: 10,
        title: '根目录',
        icon: null,
        path: null,
        children: [{ key: 11, title: '子页', icon: null, path: '/leaf', children: [] }],
      },
      { key: 12, title: '兄弟页', icon: null, path: '/sibling', children: [] },
    ])
  })
})

describe('firstNavPath', () => {
  it('首个可见 Page 的完整路径即落地页', () => {
    const items = toNavItems([
      menu({ id: 1, name: '工作台', path: 'workbench' }),
      menu({ id: 2, name: '台账', path: '/ledgers' }),
    ])
    expect(firstNavPath(items)).toBe('/workbench')
  })

  it('顶层只有目录时深入子级找 Page', () => {
    const items = toNavItems([
      menu({
        id: 10,
        name: '系统管理',
        menuType: 'Directory',
        path: '/console',
        children: [menu({ id: 11, name: '用户', path: 'users' })],
      }),
    ])
    expect(firstNavPath(items)).toBe('/console/users')
  })

  it('无可视菜单返回 null(引导调用方兜底落地页)', () => {
    expect(firstNavPath([])).toBeNull()
    expect(
      firstNavPath([{ key: 1, title: '目录', icon: null, path: null, children: [] }]),
    ).toBeNull()
  })
})
