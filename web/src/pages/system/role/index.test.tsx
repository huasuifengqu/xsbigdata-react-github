import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '../../../test/ui'

import { RoleListPage } from './index'

/**
 * 角色管理页直测:内置角色(超级管理员)编辑/删除入口禁用、新增/删除载荷、
 * 菜单授权树的"叶子∩已授权"回显与"全勾∪半勾祖先"提交契约。
 */

const mocks = vi.hoisted(() => ({
  rolesList: vi.fn(),
  rolesAdd: vi.fn(),
  rolesEdit: vi.fn(),
  rolesRemove: vi.fn(),
  menusTree: vi.fn(),
  menuIds: vi.fn(),
  assignMenus: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminApi: {
    roles: {
      list: mocks.rolesList,
      add: mocks.rolesAdd,
      edit: mocks.rolesEdit,
      remove: mocks.rolesRemove,
      menuIds: mocks.menuIds,
      assignMenus: mocks.assignMenus,
    },
    menus: { tree: mocks.menusTree },
  },
}))

const PERMS = ['role:add', 'role:edit', 'role:delete', 'role:auth']

const MENUS = [
  {
    id: 1,
    parentId: null,
    name: '系统管理',
    path: '/console',
    component: null,
    menuType: 'Directory',
    perms: null,
    icon: null,
    visible: true,
    state: true,
    orderBit: 1,
    keepAlive: false,
    children: [
      {
        id: 2,
        parentId: 1,
        name: '用户管理',
        path: 'users',
        component: 'system/user',
        menuType: 'Page',
        perms: null,
        icon: null,
        visible: true,
        state: true,
        orderBit: 1,
        keepAlive: false,
        children: [],
      },
      {
        id: 5,
        parentId: 1,
        name: '角色管理',
        path: 'roles',
        component: 'system/role',
        menuType: 'Page',
        perms: null,
        icon: null,
        visible: true,
        state: true,
        orderBit: 2,
        keepAlive: false,
        children: [],
      },
    ],
  },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rolesList.mockResolvedValue([
    {
      id: 1,
      name: '超级管理员',
      remark: null,
      state: true,
      dataScopeAll: true,
      userCount: 1,
      menuCount: 9,
      createTime: '2026-09-30T08:00:00',
    },
    {
      id: 2,
      name: '操作员',
      remark: '日常巡检',
      state: true,
      dataScopeAll: false,
      userCount: 3,
      menuCount: 4,
      createTime: '2026-09-30T08:00:00',
    },
  ])
  mocks.menusTree.mockResolvedValue(MENUS)
  mocks.menuIds.mockResolvedValue([2])
})

describe('角色管理页:列表', () => {
  it('内置超级管理员行的编辑/删除入口禁用,普通角色可操作', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    const builtinRow = screen.getByText('超级管理员').closest('tr') as HTMLElement
    expect(
      (within(builtinRow).getByRole('button', { name: /编\s*辑/ }) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect(
      (within(builtinRow).getByRole('button', { name: /删\s*除/ }) as HTMLButtonElement).disabled,
    ).toBe(true)

    const normalRow = screen.getByText('操作员').closest('tr') as HTMLElement
    expect(
      (within(normalRow).getByRole('button', { name: /编\s*辑/ }) as HTMLButtonElement).disabled,
    ).toBe(false)
  })

  it('数据范围列区分全域与按基地', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())
    expect(screen.getByText('全域')).toBeTruthy()
    expect(screen.getByText('按基地')).toBeTruthy()
  })
})

describe('角色管理页:新增与删除', () => {
  it('角色名必填:留空拦截不发请求', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增角色/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    expect(await screen.findByText('角色名不能为空')).toBeTruthy()
    expect(mocks.rolesAdd).not.toHaveBeenCalled()
  })

  it('新增载荷带名称/备注/状态/全域开关', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增角色/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.type(within(dialog).getAllByRole('textbox')[0]!, '访客')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.rolesAdd).toHaveBeenCalled())
    expect(mocks.rolesAdd).toHaveBeenCalledWith({
      name: '访客',
      remark: '',
      state: true,
      dataScopeAll: false,
    })
  })

  it('删除需确认,确认后按 id 提交', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    const normalRow = screen.getByText('操作员').closest('tr') as HTMLElement
    await userEvent.click(within(normalRow).getByRole('button', { name: /删\s*除/ }))
    expect(await screen.findByText('确认删除角色「操作员」?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /删\s*除/ }),
    )
    await waitFor(() => expect(mocks.rolesRemove).toHaveBeenCalledWith(2))
  })
})

describe('角色管理页:菜单授权', () => {
  it('已授叶子回显勾选,目录未全勾呈半勾;保存提交全勾∪半勾祖先', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /授\s*权/ })[1]!)
    expect(await screen.findByText('菜单授权:操作员')).toBeTruthy()

    // 叶子"用户管理"(id 2)已授 → 勾选;目录下另一个叶子未授 → 目录半勾
    const leaf = screen.getByText('用户管理').previousElementSibling as HTMLElement
    const leafBox = within(leaf).getByRole('checkbox') as HTMLInputElement
    await waitFor(() => expect(leafBox.checked).toBe(true))

    const dir = screen.getByText('系统管理').previousElementSibling as HTMLElement
    const dirBox = within(dir).getByRole('checkbox') as HTMLInputElement
    expect(dirBox.checked).toBe(false)
    expect(dirBox.indeterminate).toBe(true)

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.assignMenus).toHaveBeenCalledWith(2, expect.arrayContaining([1, 2])),
    )
  })

  it('勾选目录级联整棵子树,提交含目录与叶子 id', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /授\s*权/ })[1]!)
    await screen.findByText('菜单授权:操作员')

    await userEvent.click(screen.getByText('系统管理'))
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.assignMenus).toHaveBeenCalled())
    const ids = mocks.assignMenus.mock.calls[0]?.[1] as number[]
    expect(ids).toEqual(expect.arrayContaining([1, 2]))
  })

  it('授权数据加载失败:弹窗内降级为错误提示', async () => {
    mocks.menusTree.mockRejectedValueOnce(new Error('boom'))
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /授\s*权/ })[1]!)
    expect(await screen.findByText('菜单授权数据加载失败')).toBeTruthy()
  })

  it('弹窗内提示权限刷新生效时机;保存成功后失效角色域缓存,列表自动重拉', async () => {
    renderPage(<RoleListPage />, { permissions: PERMS })
    await waitFor(() => expect(screen.getByText('操作员')).toBeTruthy())
    expect(mocks.rolesList).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getAllByRole('button', { name: /授\s*权/ })[1]!)
    expect(await screen.findByText('菜单授权:操作员')).toBeTruthy()
    // me.permissions 仅整页刷新后更新,弹窗须先行说明生效时机
    expect(screen.getByText(/刷新页面/)).toBeTruthy()

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /保\s*存/ }),
    )
    await waitFor(() => expect(mocks.assignMenus).toHaveBeenCalled())

    // invalidateQueries(roleKeys.all) 前缀命中角色清单 → 自动 refetch
    await waitFor(() => expect(mocks.rolesList).toHaveBeenCalledTimes(2))
  })
})
