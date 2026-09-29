import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PortalApplyAuditPage } from './index'

import { renderPage } from '../../../test/ui'

/**
 * 项目申报审核页(CrudListPage 配置驱动消费页)冒烟:
 * 默认命中待审核、申报人回退展示、详情弹窗附件链接防伪协议过滤、
 * 审核通过与驳回(驳回必填原因)两态载荷。
 */

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  review: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/portalAdmin', async (importOriginal) => {
  // safeAttachmentHref 用真实实现(附件防伪协议判据测的就是它),只替 applies 的网络面
  const actual = await importOriginal<typeof import('@/api/portalAdmin')>()
  return {
    ...actual,
    portalAdminApi: {
      ...actual.portalAdminApi,
      applies: { list: mocks.list, review: mocks.review },
    },
  }
})

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

function row(overrides: Record<string, unknown>) {
  return {
    id: 11,
    title: '滴灌改造申报',
    publicityTitle: '2026 春耕公示',
    loginName: 'farmer-a',
    customerName: '张三种田',
    status: 'Pending',
    digest: '改造三十亩',
    rejectReason: null,
    attachments: '',
    createTime: '2026-09-30 08:00:00',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({ items: [row({})], total: 1 })
  mocks.review.mockResolvedValue(null)
})

describe('项目申报审核页', () => {
  it('默认按"审核中"取数,状态列呈现审核中标签', async () => {
    renderPage(<PortalApplyAuditPage />, { permissions: ['portalApply:audit'] })

    await waitFor(() => expect(screen.getByText('滴灌改造申报')).toBeTruthy())
    expect(mocks.list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'Pending' }),
      expect.anything(),
    )
    // 状态列的"审核中"标签(筛选项回显的同名值不参与此判据)
    const table = screen.getByRole('table')
    expect(within(table).getByText('审核中')).toBeTruthy()
  })

  it('申报人列:客户名优先,无客户名回退登录名', async () => {
    mocks.list.mockResolvedValue({
      items: [row({}), row({ id: 12, customerName: null, title: '第二份申报' })],
      total: 2,
    })
    renderPage(<PortalApplyAuditPage />, { permissions: ['portalApply:audit'] })

    await waitFor(() => expect(screen.getByText('张三种田')).toBeTruthy())
    expect(screen.getByText('farmer-a')).toBeTruthy()
  })

  it('详情弹窗:附件站内路径渲染为链接,伪协议降级为禁用文案', async () => {
    mocks.list.mockResolvedValue({
      items: [
        row({ attachments: '/portal-files/a.pdf , javascript:alert(1), https://ex.com/b.pdf' }),
      ],
      total: 1,
    })
    renderPage(<PortalApplyAuditPage />, { permissions: ['portalApply:audit'] })
    await waitFor(() => expect(screen.getByText('滴灌改造申报')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /详\s*情/ }))
    expect(await screen.findByText('申报详情')).toBeTruthy()
    expect(screen.getByText('改造三十亩')).toBeTruthy()

    const safeLinks = screen.getAllByRole('link')
    expect(safeLinks.map((a) => a.getAttribute('href'))).toEqual([
      '/portal-files/a.pdf',
      'https://ex.com/b.pdf',
    ])
    expect(screen.getByText(/javascript:alert\(1\)\(链接不安全,已禁用\)/)).toBeTruthy()
  })

  it('审核通过:提交体携带 approve=true 且无原因', async () => {
    renderPage(<PortalApplyAuditPage />, { permissions: ['portalApply:audit'] })
    await waitFor(() => expect(screen.getByText('滴灌改造申报')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /审\s*核/ }))
    expect(await screen.findByText('项目申报审核')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }))

    await waitFor(() =>
      expect(mocks.review).toHaveBeenCalledWith(11, { approve: true, reason: undefined }),
    )
    expect(mocks.success).toHaveBeenCalledWith('已审核')
  })

  it('驳回:不填原因被就地拦截,填原因后提交带 approve=false', async () => {
    renderPage(<PortalApplyAuditPage />, { permissions: ['portalApply:audit'] })
    await waitFor(() => expect(screen.getByText('滴灌改造申报')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /审\s*核/ }))
    await screen.findByText('项目申报审核')

    await userEvent.click(screen.getByText('驳回'))
    await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }))
    expect(await screen.findByText('驳回必须填写原因')).toBeTruthy()
    expect(mocks.review).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByRole('textbox'), '附件不齐全')
    await userEvent.click(within(dialog).getByRole('button', { name: /提\s*交/ }))

    await waitFor(() =>
      expect(mocks.review).toHaveBeenCalledWith(11, { approve: false, reason: '附件不齐全' }),
    )
  })
})
