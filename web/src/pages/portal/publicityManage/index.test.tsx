import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { toast } from '@/stores/toast'

import { PortalPublicityPage } from './index'

import { muteUnhandledRejection } from '../../../test/processGuard'
import { renderPage } from '../../../test/ui'

// toggle 失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 项目公示管理页直测:列表状态列(进行中/已结束)、结束/恢复的状态机确认、
 * 发布公示的空标题守卫与发布载荷、编辑公示的正文还原(contentHtml → 纯文本)。
 */

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  edit: vi.fn(),
  toggle: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/portalAdmin', () => ({
  portalAdminApi: {
    publicities: {
      list: mocks.list,
      detail: mocks.detail,
      create: mocks.create,
      edit: mocks.edit,
      toggle: mocks.toggle,
    },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

function pRow(overrides: Record<string, unknown>) {
  return {
    id: 41,
    title: '2026 春耕申报',
    author: '县农办',
    digest: '摘要文本',
    contentHtml: '<p>第一段</p><br/><p>第二段</p>',
    sourceUrl: null,
    startDate: '2026-03-01 00:00:00',
    endDate: '2026-04-30 00:00:00',
    active: true,
    createTime: '2026-09-30 08:00:00',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    items: [
      pRow({}),
      pRow({ id: 42, title: '已截止的公示', active: false, startDate: null, endDate: null }),
    ],
    total: 2,
  })
  mocks.detail.mockResolvedValue({ ...pRow({}), contentHtml: '<p>第一段</p><br/><p>第二段</p>' })
  mocks.create.mockResolvedValue(null)
  mocks.edit.mockResolvedValue(null)
  mocks.toggle.mockResolvedValue(null)
})

describe('项目公示管理页:列表与状态机', () => {
  it('状态列区分进行中/已结束,申报期按日期呈现', async () => {
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })

    await waitFor(() => expect(screen.getByText('2026 春耕申报')).toBeTruthy())
    expect(screen.getByText('进行中')).toBeTruthy()
    expect(screen.getByText('已结束')).toBeTruthy()
    expect(screen.getByText('2026-03-01 ~ 2026-04-30')).toBeTruthy()
    // 起止缺省回退"不限"
    expect(screen.getByText('不限 ~ 不限')).toBeTruthy()
  })

  it('进行中的公示走"结束"确认,toggle 原子取反', async () => {
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })
    await waitFor(() => expect(screen.getByText('2026 春耕申报')).toBeTruthy())

    const activeRow = screen.getByText('2026 春耕申报').closest('tr') as HTMLElement
    await userEvent.click(within(activeRow).getByRole('button', { name: /结\s*束/ }))
    expect(await screen.findByText('确认结束「2026 春耕申报」的申报?')).toBeTruthy()

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*定/ }),
    )
    await waitFor(() => expect(mocks.toggle).toHaveBeenCalledWith(41))
  })

  it('已结束的公示走"恢复"确认', async () => {
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })
    await waitFor(() => expect(screen.getByText('已截止的公示')).toBeTruthy())

    const endedRow = screen.getByText('已截止的公示').closest('tr') as HTMLElement
    await userEvent.click(within(endedRow).getByRole('button', { name: /恢\s*复/ }))
    expect(await screen.findByText('确认恢复「已截止的公示」为进行中?')).toBeTruthy()

    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /确\s*定/ }),
    )
    await waitFor(() => expect(mocks.toggle).toHaveBeenCalledWith(42))
  })

  it('toggle 失败:toast 呈现后端错误且确认框关闭', async () => {
    mocks.toggle.mockRejectedValueOnce(new Error('boom'))
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })
    await waitFor(() => expect(screen.getByText('2026 春耕申报')).toBeTruthy())

    const activeRow = screen.getByText('2026 春耕申报').closest('tr') as HTMLElement
    await userEvent.click(within(activeRow).getByRole('button', { name: /结\s*束/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))

    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })
})

describe('项目公示管理页:发布与编辑', () => {
  it('发布:空标题被提交口拦截,补齐标题正文后按创建载荷提交', async () => {
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })
    await waitFor(() => expect(screen.getByText('2026 春耕申报')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /发\s*布\s*公\s*示/ }))
    const dialog = await screen.findByRole('dialog')

    // 只填正文不填标题:守卫拦截不发请求
    await userEvent.type(within(dialog).getByPlaceholderText(/纯文本,空行分段/), '正文内容')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    expect(mocks.create).not.toHaveBeenCalled()

    const boxes = within(dialog).getAllByRole('textbox')
    await userEvent.type(boxes[0]!, '新公示标题')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.create).toHaveBeenCalled())
    expect(mocks.create).toHaveBeenCalledWith({
      title: '新公示标题',
      content: '正文内容',
      author: undefined,
      digest: undefined,
      sourceUrl: undefined,
      startDate: undefined,
      endDate: undefined,
    })
    expect(mocks.success).toHaveBeenCalledWith('公示已发布')
  })

  it('编辑:详情拉取后正文还原为纯文本,保存按行 id 提交', async () => {
    renderPage(<PortalPublicityPage />, { permissions: ['portalPublicity:manage'] })
    await waitFor(() => expect(screen.getByText('2026 春耕申报')).toBeTruthy())

    const activeRow = screen.getByText('2026 春耕申报').closest('tr') as HTMLElement
    await userEvent.click(within(activeRow).getByRole('button', { name: /编\s*辑/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByDisplayValue('2026 春耕申报')).toBeTruthy()

    // contentHtml → 纯文本:</p> 折两换行、<br> 折一换行、剔除其余标签(段间共三个换行)
    const content = within(dialog).getByPlaceholderText(/纯文本,空行分段/) as HTMLTextAreaElement
    await waitFor(() => expect(content.value).toBe('第一段\n\n\n第二段'))

    const boxes = within(dialog).getAllByRole('textbox')
    await userEvent.type(boxes[0]!, '(修订)')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.edit).toHaveBeenCalled())
    expect(mocks.edit).toHaveBeenCalledWith(
      41,
      expect.objectContaining({ title: '2026 春耕申报(修订)', content: '第一段\n\n\n第二段' }),
    )
    expect(mocks.success).toHaveBeenCalledWith('已保存')
  })
})
