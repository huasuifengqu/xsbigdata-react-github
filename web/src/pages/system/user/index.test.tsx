import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '../../../test/ui'

import { UserListPage } from './index'

/**
 * 用户管理页直测:新增/编辑载荷与校验、删除确认、重置密码弹窗(密码规则)、
 * 分配角色/基地归属两弹窗的回显与提交体、清单错误降级。
 */

const mocks = vi.hoisted(() => ({
  userList: vi.fn(),
  userAdd: vi.fn(),
  userEdit: vi.fn(),
  userRemove: vi.fn(),
  resetPassword: vi.fn(),
  rolesList: vi.fn(),
  assignRoles: vi.fn(),
  basesItems: vi.fn(),
  baseIds: vi.fn(),
  assignBases: vi.fn(),
  passwordPolicy: vi.fn(),
  randomPassword: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminApi: {
    users: {
      list: mocks.userList,
      add: mocks.userAdd,
      edit: mocks.userEdit,
      remove: mocks.userRemove,
      resetPassword: mocks.resetPassword,
      assignRoles: mocks.assignRoles,
      baseIds: mocks.baseIds,
      assignBases: mocks.assignBases,
    },
    roles: { list: mocks.rolesList },
    bases: { items: mocks.basesItems },
  },
}))

// 页面挂 PasswordPolicyHint(auth 域,匿名策略文案)与重置弹窗「生成建议」(randomPassword)
vi.mock('@/api/auth', () => ({
  authApi: { passwordPolicy: mocks.passwordPolicy, randomPassword: mocks.randomPassword },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

const ROW = {
  id: 7,
  username: 'op01',
  displayName: '操作员一号',
  roles: ['操作员'],
  baseNames: ['东园'],
  state: true,
  remark: '老账号',
  createTime: '2026-09-30T08:00:00',
}

const ALL_PERMS = ['user:add', 'user:edit', 'user:delete', 'user:resetPwd', 'user:assignRole']

beforeEach(() => {
  vi.clearAllMocks()
  mocks.userList.mockResolvedValue({ items: [ROW], total: 1 })
  mocks.rolesList.mockResolvedValue([
    { id: 1, name: '超级管理员' },
    { id: 2, name: '操作员' },
  ])
  mocks.basesItems.mockResolvedValue([
    { id: 10, name: '东园' },
    { id: 11, name: '西园' },
  ])
  mocks.baseIds.mockResolvedValue([10])
  mocks.passwordPolicy.mockResolvedValue({ description: '服务端策略文案' })
  mocks.randomPassword.mockResolvedValue({ password: 'Suggest#Random2026x' })
})

async function openCreateDialog() {
  await userEvent.click(screen.getByRole('button', { name: /新增用户/ }))
  await screen.findByRole('dialog')
}

describe('用户管理页:列表与编辑', () => {
  it('列表渲染角色/基地标签与备注,未关联时给出提示', async () => {
    mocks.userList.mockResolvedValue({
      items: [
        ROW,
        {
          ...ROW,
          id: 8,
          username: 'op02',
          displayName: '操作员二号',
          roles: [],
          baseNames: [],
          remark: null,
        },
      ],
      total: 2,
    })
    renderPage(<UserListPage />, { permissions: ALL_PERMS })

    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())
    expect(screen.getByText('操作员')).toBeTruthy()
    expect(screen.getByText('东园')).toBeTruthy()
    expect(screen.getByText('未关联(看不到业务数据)')).toBeTruthy()
  })

  it('编辑用户:addOnly 初始密码隐藏,载荷只带可改字段', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /编\s*辑/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText('初始密码')).toBeNull()
    expect(within(dialog).getByDisplayValue('操作员一号')).toBeTruthy()

    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.userEdit).toHaveBeenCalledWith(7, {
        displayName: '操作员一号',
        state: true,
        remark: '老账号',
      }),
    )
    expect(mocks.userAdd).not.toHaveBeenCalled()
  })

  it('删除用户需确认,确认后按 id 提交', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /删\s*除/ }))
    expect(await screen.findByText('确认删除用户「op01」?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /删\s*除/ }),
    )
    await waitFor(() => expect(mocks.userRemove).toHaveBeenCalledWith(7))
  })

  it('删除失败:确认弹窗内呈现错误且不关闭,可重试', async () => {
    mocks.userRemove.mockRejectedValueOnce(new Error('boom'))
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /删\s*除/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /删\s*除/ }))

    // 非 ApiError 走兜底文案(不裸抛 Error.message)
    expect(await screen.findByText('操作失败,请重试')).toBeTruthy()
    // 弹窗保持打开:确认文案仍在,确认按钮恢复可用可重试
    const dlg = screen.getByRole('dialog')
    expect(within(dlg).getByText('确认删除用户「op01」?')).toBeTruthy()
    expect(
      (within(dlg).getByRole('button', { name: /删\s*除/ }) as HTMLButtonElement).disabled,
    ).toBe(false)
  })
})

describe('用户管理页:新增与密码规则', () => {
  it('初始密码留空就地报错且不发请求(强度不再前置拦,弱口令直达服务端权威)', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await openCreateDialog()

    const dialog = screen.getByRole('dialog')
    const boxes = within(dialog).getAllByRole('textbox')
    await userEvent.type(boxes[0]!, 'newop')
    await userEvent.type(boxes[1]!, '新操作员')
    // 初始密码留空直接保存:EntityFormDialog 占位必填闸拦截
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    expect(await screen.findByText('初始密码不能为空')).toBeTruthy()
    expect(mocks.userAdd).not.toHaveBeenCalled()
  })

  it('合法提交:载荷带用户名/姓名/初始密码/备注并挂幂等键', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await openCreateDialog()

    const dialog = screen.getByRole('dialog')
    const boxes = within(dialog).getAllByRole('textbox')
    await userEvent.type(boxes[0]!, 'newop')
    await userEvent.type(boxes[1]!, '新操作员')
    await userEvent.type(
      dialog.querySelector('input[type="password"]') as HTMLElement,
      'Harvest#Xishan2026',
    )
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.userAdd).toHaveBeenCalled())
    expect(mocks.userAdd).toHaveBeenCalledWith(
      { username: 'newop', displayName: '新操作员', password: 'Harvest#Xishan2026', remark: '' },
      expect.any(String),
    )
  })
})

describe('用户管理页:重置密码弹窗', () => {
  it('空密码拦截,合法密码按行 id 提交', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /重\s*置\s*密\s*码/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('重置密码:op01')).toBeTruthy()

    // 空密码:前端结构闸拦下,不发请求
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))
    expect(await screen.findByText('请输入密码')).toBeTruthy()
    expect(mocks.resetPassword).not.toHaveBeenCalled()

    const pwd = dialog.querySelector('input[type="password"]') as HTMLInputElement
    await userEvent.type(pwd, 'NewPass12345')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))
    await waitFor(() => expect(mocks.resetPassword).toHaveBeenCalledWith(7, 'NewPass12345'))
  })

  it('生成建议:服务端随机口令经受控回填进输入框,可再手改后提交', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /重\s*置\s*密\s*码/ }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(within(dialog).getByRole('button', { name: /生\s*成\s*建\s*议/ }))
    const pwd = dialog.querySelector('input[type="password"]') as HTMLInputElement
    await waitFor(() => expect(pwd.value).toBe('Suggest#Random2026x'))

    // 回填后仍可手改,提交吃手改值(服务端全量校验兜底)
    await userEvent.type(pwd, '!')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))
    await waitFor(() => expect(mocks.resetPassword).toHaveBeenCalledWith(7, 'Suggest#Random2026x!'))
  })
})

describe('用户管理页:分配角色与基地归属', () => {
  it('分配角色:按角色名回显已授,追加后整体提交角色 id', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /分\s*配\s*角\s*色/ }))
    expect(await screen.findByText('分配角色:op01')).toBeTruthy()

    // 回显已授"操作员"(id 2),再勾入"超级管理员"后整体提交
    await pickInDialogSelect('超级管理员')
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.assignRoles).toHaveBeenCalledWith(7, expect.arrayContaining([1, 2])),
    )
  })

  it('基地归属:按基地 id 接口回显,保存提交勾选 id', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /基\s*地\s*归\s*属/ }))
    expect(await screen.findByText('基地归属:op01')).toBeTruthy()

    await pickInDialogSelect('西园')
    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.assignBases).toHaveBeenCalledWith(7, expect.arrayContaining([10, 11])),
    )
  })

  it('分配角色保存成功后失效用户域缓存,列表自动重拉', async () => {
    renderPage(<UserListPage />, { permissions: ALL_PERMS })
    await waitFor(() => expect(screen.getByText('操作员一号')).toBeTruthy())
    expect(mocks.userList).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: /分\s*配\s*角\s*色/ }))
    expect(await screen.findByText('分配角色:op01')).toBeTruthy()

    await pickInDialogSelect('超级管理员')
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /保\s*存/ }),
    )
    await waitFor(() => expect(mocks.assignRoles).toHaveBeenCalled())

    // invalidateQueries(userKeys.all) 前缀命中分页列表 → 自动 refetch
    await waitFor(() => expect(mocks.userList).toHaveBeenCalledTimes(2))
  })
})

/** 打开弹窗里的角色/基地多选下拉并点选一项(下拉即弹窗文档序第一个 combobox)。 */
async function pickInDialogSelect(label: string) {
  const dialog = screen.getByRole('dialog')
  fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[0]!)
  await userEvent.click(await screen.findByTitle(label))
}
