import { ApiError } from '@shared/api/http'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { muteUnhandledRejection } from '../../test/processGuard'
import { renderPage } from '../../test/ui'

import { CrudListPage, type CrudApiOps } from './CrudListPage'

// 删除/保存失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 配置驱动 CRUD 列表页的四臂直测(本批 W1 判据):
 * 筛选(关键词/下拉即选即查)、新增/编辑载荷、启停(含 N4 disable 权限分立)、
 * 删除确认(成功/失败两态)、空态/错误态与权限显隐。api 经 props 注入桩替,零网络。
 */

const mocks = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

interface Row {
  id: number
  name: string
  state: boolean
}

const ROWS: Row[] = [
  { id: 1, name: '泵A', state: true },
  { id: 2, name: '阀B', state: false },
]

function makeApi(overrides?: Partial<CrudApiOps<Row>>): CrudApiOps<Row> {
  return {
    list: vi.fn(async () => ({ items: ROWS, total: ROWS.length })),
    add: vi.fn(async () => null),
    edit: vi.fn(async () => null),
    toggle: vi.fn(async () => null),
    remove: vi.fn(async () => null),
    ...overrides,
  }
}

const FIELDS = [{ name: 'name', label: '名称', control: 'text', required: true }] as const

const COLUMNS = [{ title: '名称', dataIndex: 'name', key: 'name', width: 120 }]

const FULL_PERMS = {
  add: 'demo:add',
  edit: 'demo:edit',
  enable: 'demo:enable',
  disable: 'demo:disable',
  delete: 'demo:delete',
}

function renderCrud(api: CrudApiOps<Row>, perms: Record<string, string> = FULL_PERMS) {
  return renderPage(
    <CrudListPage<Row>
      queryKey={['demo']}
      api={api}
      columns={COLUMNS}
      entityLabel="设备"
      fields={FIELDS}
      toForm={(row) => ({ name: row?.name ?? '' })}
      toBody={(values) => ({ name: String(values.name ?? '') })}
      perms={perms}
      deleteLabel={(row) => `设备 ${row.name}`}
      keywordPlaceholder="名称关键词"
      filters={[
        {
          name: 'status',
          label: '状态',
          options: [
            { value: 'on', label: '启用中' },
            { value: 'off', label: '停用' },
          ],
        },
      ]}
      extraActions={(row) => <button type="button">查看{row.name}</button>}
    />,
    { permissions: Object.values(perms) },
  )
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('CrudListPage 筛选臂', () => {
  it('首屏按初始分页取数,自定义列与 extraActions 渲染行内容', async () => {
    const api = makeApi()
    renderCrud(api)

    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())
    expect(screen.getByText('查看泵A')).toBeTruthy()
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 10 }),
      expect.anything(),
    )
  })

  it('关键词输入不触发查询,点查询才携带 keyword 提交', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())
    expect(api.list).toHaveBeenCalledTimes(1)

    await userEvent.type(screen.getByPlaceholderText('名称关键词'), '泵')
    expect(api.list).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: /查\s*询/ }))
    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyword: '泵' }),
        expect.anything(),
      ),
    )
  })

  it('下拉筛选即选即查:选中项随本次提交且页码回 1', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    // 筛选栏的下拉是文档序里第一个 combobox(其后还有分页器档位下拉)
    fireEvent.mouseDown(screen.getAllByRole('combobox')[0]!)
    await userEvent.click(await screen.findByTitle('启用中'))

    await waitFor(() =>
      expect(api.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'on', page: 1 }),
        expect.anything(),
      ),
    )
  })
})

describe('CrudListPage 新增/编辑臂', () => {
  it('必填留空提交:就地报错且不发请求', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增设备/ }))
    await userEvent.click(await screen.findByRole('button', { name: /保\s*存/ }))

    expect((await screen.findAllByText('名称不能为空')).length).toBeGreaterThan(0)
    expect(api.add).not.toHaveBeenCalled()
  })

  it('新增保存:载荷经 toBody 映射并携带幂等键,成功后弹窗关闭', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增设备/ }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByDisplayValue(''), '新泵')
    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(api.add).toHaveBeenCalled())
    expect(api.add).toHaveBeenCalledWith({ name: '新泵' }, expect.any(String))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.success).toHaveBeenCalledWith('保存成功')
  })

  it('编辑回填行值,保存走 edit 且不触达 add', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /编\s*辑/ })[0]!)
    expect(await screen.findByDisplayValue('泵A')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(api.edit).toHaveBeenCalledWith(1, { name: '泵A' }))
    expect(api.add).not.toHaveBeenCalled()
  })

  it('保存失败:弹窗保持打开并以 Alert 呈现后端错误', async () => {
    const api = makeApi({
      edit: vi.fn(async () => Promise.reject(new ApiError(400, '名称已被占用'))),
    })
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /编\s*辑/ })[0]!)
    await userEvent.click(await screen.findByRole('button', { name: /保\s*存/ }))

    expect(await screen.findByText('名称已被占用')).toBeTruthy()
    expect(screen.getByText('编辑设备')).toBeTruthy()
  })
})

describe('CrudListPage 启停臂(含 N4 disable 权限分立)', () => {
  it('启用行(持 disable 权限)显示禁用,点击按 state=false 提交', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /禁\s*用/ }))
    await waitFor(() => expect(api.toggle).toHaveBeenCalledWith(1, false))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('已禁用'))
  })

  it('停用行显示启用,点击按 state=true 提交', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('阀B')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /启\s*用/ }))
    await waitFor(() => expect(api.toggle).toHaveBeenCalledWith(2, true))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('已启用'))
  })

  it('仅持 enable 的账号:启用行不再出现禁用入口(N4 审查判据)', async () => {
    const api = makeApi()
    renderCrud(api, { enable: 'demo:enable' })
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    expect(screen.queryByRole('button', { name: /禁\s*用/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /启\s*用/ }).length).toBeGreaterThan(0)
    expect(api.toggle).not.toHaveBeenCalled()
  })
})

describe('CrudListPage 删除臂', () => {
  it('删除需确认,确认文案携带 deleteLabel,确认后按行 id 提交', async () => {
    const api = makeApi()
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]!)
    expect(await screen.findByText('确认删除设备 泵A?')).toBeTruthy()

    const dialog = screen.getByRole('dialog')
    await userEvent.click(within(dialog).getAllByRole('button', { name: /删\s*除/ })[0]!)
    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(1))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('删除成功'))
  })

  it('删除失败:toast 呈现后端错误且确认框关闭', async () => {
    const api = makeApi({
      remove: vi.fn(async () => Promise.reject(new ApiError(409, '存在关联传感器'))),
    })
    renderCrud(api)
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]!)
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getAllByRole('button', { name: /删\s*除/ })[0]!)

    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('存在关联传感器'))
    await waitFor(() => expect(screen.queryByText('确认删除设备 泵A?')).toBeNull())
  })
})

describe('CrudListPage 空态/错误态与权限臂', () => {
  it('空列表:呈现空态文案', async () => {
    const api = makeApi({ list: vi.fn(async () => ({ items: [], total: 0 })) })
    renderCrud(api)
    expect((await screen.findAllByText('暂无数据')).length).toBeGreaterThan(0)
  })

  it('列表加载失败:整卡降级为错误 Alert', async () => {
    // ApiError 透传服务端中文;非 ApiError 会落"列表加载失败"兜底(见 apiErrorMessage 口径)
    const api = makeApi({
      list: vi.fn(async () => Promise.reject(new ApiError(500, '服务不可用'))),
    })
    renderCrud(api)
    expect(await screen.findByText('服务不可用')).toBeTruthy()
    expect(screen.queryByText('泵A')).toBeNull()
  })

  it('无新增权限:不渲染新增入口', async () => {
    const api = makeApi()
    renderCrud(api, { edit: 'demo:edit' })
    await waitFor(() => expect(screen.getByText('泵A')).toBeTruthy())
    expect(screen.queryByRole('button', { name: /新增设备/ })).toBeNull()
  })
})
