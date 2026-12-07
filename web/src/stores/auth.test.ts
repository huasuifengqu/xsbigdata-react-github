import type { MeInfo, MenuNode } from '@shared/api/types'

import { beforeEach, describe, expect, it } from 'vitest'

import { useAuthStore } from './auth'

/**
 * 登录态唯一来源(纯状态)直测:会话写入口的派生(navItems 折算/businessBlocked 收缩)、
 * hasPermission 的未登录语义。store 为全局单例,用例间显式复位。
 */

function menu(overrides: Partial<MenuNode> & { id: number; name: string }): MenuNode {
  return {
    parentId: null,
    path: null,
    component: null,
    menuType: 'Page',
    perms: null,
    icon: null,
    visible: true,
    state: true,
    orderBit: 1,
    keepAlive: false,
    children: [],
    ...overrides,
  }
}

const MENUS: MenuNode[] = [
  menu({
    id: 1,
    name: '控制台',
    path: '/console',
    menuType: 'Directory',
    children: [
      menu({ id: 2, parentId: 1, name: '工作台', path: 'workbench', component: 'workbench' }),
      menu({ id: 3, parentId: 1, name: '用户管理', path: 'users', component: 'system/user' }),
      menu({ id: 4, parentId: 1, name: '隐藏页', path: 'hidden', visible: false }),
      menu({ id: 5, parentId: 1, name: '停用页', path: 'disabled', state: false }),
    ],
  }),
]

beforeEach(() => {
  useAuthStore.setState({ me: null, loaded: false, businessBlocked: false, navItems: [] })
})

describe('auth store:会话状态机', () => {
  it('未登录探测完成:me=null 且 loaded 置位,导航为空', () => {
    useAuthStore.getState().setSession(null)

    const s = useAuthStore.getState()
    expect(s.me).toBeNull()
    expect(s.loaded).toBe(true)
    expect(s.businessBlocked).toBe(false)
    expect(s.navItems).toEqual([])
  })

  it('全域用户:菜单折算为侧栏树(路径拼接、隐藏/停用项过滤)', () => {
    useAuthStore.getState().setSession({
      user: { id: 1, username: 'admin', displayName: '管理员', roles: [] },
      permissions: ['user:list', 'workbench:view'],
      menus: MENUS,
      scope: { scopeAll: true, bases: [], currentBaseId: null },
    })

    const s = useAuthStore.getState()
    expect(s.loaded).toBe(true)
    expect(s.businessBlocked).toBe(false)
    expect(s.navItems).toHaveLength(1)
    const consoleDir = s.navItems[0]!
    expect(consoleDir.title).toBe('控制台')
    expect(consoleDir.path).toBeNull()
    expect(consoleDir.children.map((c) => c.path)).toEqual(['/console/workbench', '/console/users'])
  })

  it('非全域且无基地关联:业务菜单收缩到 system/ 前缀页面', () => {
    useAuthStore.getState().setSession({
      user: { id: 2, username: 'op', displayName: '操作员', roles: [] },
      permissions: ['user:list'],
      menus: MENUS,
      scope: { scopeAll: false, bases: [], currentBaseId: null },
    })

    const s = useAuthStore.getState()
    expect(s.businessBlocked).toBe(true)
    const paths = s.navItems.flatMap((n) => n.children.map((c) => c.path ?? ''))
    expect(paths).toEqual(['/console/users'])
  })

  it('非全域但有关联基地:不收缩', () => {
    useAuthStore.getState().setSession({
      user: { id: 3, username: 'op2', displayName: '操作员二', roles: [] },
      permissions: [],
      menus: MENUS,
      scope: { scopeAll: false, bases: [{ id: 7, name: '东园' }], currentBaseId: 7 },
    })

    const s = useAuthStore.getState()
    expect(s.businessBlocked).toBe(false)
    expect(s.navItems).toHaveLength(1)
  })

  it('调用方改写响应及其子对象后，既有会话快照和导航保持一致', () => {
    const input: MeInfo = {
      user: { id: 3, username: 'op2', displayName: '操作员二', roles: ['操作员'] },
      permissions: ['user:list'],
      menus: structuredClone(MENUS),
      scope: { scopeAll: false, bases: [{ id: 7, name: '东园' }], currentBaseId: 7 },
    }
    useAuthStore.getState().setSession(input)
    const old = useAuthStore.getState()
    expect(input).toEqual(old.me)

    input.user.roles.push('新角色')
    input.permissions.splice(0, 1, 'role:auth')
    const children = input.menus[0]!.children
    children[0] = { ...children[0]!, name: '新名称' }
    input.scope.bases[0] = { id: 7, name: '西园' }

    expect(old.me?.user.roles).toEqual(['操作员'])
    expect(old.me?.permissions).toEqual(['user:list'])
    expect(old.me?.menus[0]?.children[0]?.name).toBe('工作台')
    expect(old.me?.scope.bases[0]?.name).toBe('东园')
    expect(old.navItems[0]?.children[0]?.title).toBe('工作台')

    old.setSession(input)

    const current = useAuthStore.getState()
    expect(current.me).not.toBe(old.me)
    expect(current.me).toEqual(input)
    expect(current.hasPermission('role:auth')).toBe(true)
    expect(current.navItems[0]?.children[0]?.title).toBe('新名称')
    expect(old.me?.permissions).toEqual(['user:list'])
  })
})

describe('auth store:hasPermission', () => {
  it('未登录恒 false;登录后按权限码判定', () => {
    expect(useAuthStore.getState().hasPermission('user:list')).toBe(false)

    useAuthStore.getState().setSession({
      user: { id: 1, username: 'admin', displayName: '管理员', roles: [] },
      permissions: ['user:list'],
      menus: [],
      scope: { scopeAll: true, bases: [], currentBaseId: null },
    })
    expect(useAuthStore.getState().hasPermission('user:list')).toBe(true)
    expect(useAuthStore.getState().hasPermission('role:auth')).toBe(false)
  })
})
