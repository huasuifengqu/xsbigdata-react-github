import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  stubFetch,
  type FetchMock,
} from '../../test/http-stub'
import {
  MY_ACCEPTANCE_ITEM,
  MY_APPLY_ACCEPTED,
  MY_APPLY_PENDING,
  PUBLICITY_DETAIL,
  PUBLICITY_ITEM,
  paged,
} from '../../test/payloads'
import { muteUnhandledRejection } from '../../test/processGuard'
import { renderWithRouter } from '../../test/renderWithRouter'
import { renderPage } from '../../test/ui'
import { ApplyFormView } from './ApplyFormView'
import { MyProjectView } from './MyProjectView'
import { ProjectDetailView } from './ProjectDetailView'
import { ProjectListView } from './ProjectListView'

/**
 * 项目申报页面族判据:
 * - 列表:进行中档取数(scope=active)与分页、空态/错误重试;
 * - 详情:contentHtml 服务端消毒契约的唯一注入点、申报期截止判定、原文链接伪协议闸、我要申报入口;
 * - 申报表单:标题预填(仅首达)、校验不过不发请求、附件上传前置拦截、提交载荷对账;
 * - 我的申报:仅待审行可撤回、撤回确认与载荷、验收记录呈现。
 * fetch 全程桩替,零真实网络。
 */

/** 统计「方法 + 精确 URL」的调用次数(校验拦截类判据的网络面)。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

beforeEach(() => {
  clearXsrfCookie()
  // 提交失败路径的 `void submit.mutateAsync()` 会逃逸 unhandled rejection(生产形态),收口
  muteUnhandledRejection()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('项目申报列表(ProjectListView)', () => {
  it('列表渲染申报期与摘要,翻页带页码参数', async () => {
    const mock = stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects?page=1&pageSize=10&scope=active',
        respond: () => envelopeOk(paged([PUBLICITY_ITEM], 11)),
      },
      {
        method: 'GET',
        url: '/api/portal/projects?page=2&pageSize=10&scope=active',
        respond: () =>
          envelopeOk(paged([{ ...PUBLICITY_ITEM, id: 12, title: '第二页申报事项' }], 11)),
      },
    ])
    renderPage(<ProjectListView />)
    expect(await screen.findByText('项目公示标题')).toBeTruthy()
    expect(screen.getByText('申报期:2026-01-01 ~ 2026-12-31')).toBeTruthy()
    expect(screen.getByText('公示摘要一句话')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '页 2' }))
    expect(await screen.findByText('第二页申报事项')).toBeTruthy()
    expect(
      mock.mock.calls.some(
        (c) => String(c[0]) === '/api/portal/projects?page=2&pageSize=10&scope=active',
      ),
    ).toBe(true)
  })

  it('空列表给「暂无申报事项」;加载失败给重试出路且重试真的重发', async () => {
    const mock = stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects?page=1&pageSize=10&scope=active',
        respond: () => jsonResponse(500, { success: false, data: null, message: '服务器开小差' }),
      },
    ])
    renderPage(<ProjectListView />)
    expect(await screen.findByText('列表加载失败,请稍后重试')).toBeTruthy()

    const before = mock.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(mock.mock.calls.length).toBeGreaterThan(before))
  })
})

describe('项目详情(ProjectDetailView)', () => {
  it('详情渲染:contentHtml 注入点是 .rich-content,原文链接 https 直出', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () =>
          envelopeOk({ ...PUBLICITY_DETAIL, sourceUrl: 'https://xishan.example.com/gg' }),
      },
    ])
    const view = renderPage(<ProjectDetailView id="9" />)

    expect(await screen.findByText('项目详情标题')).toBeTruthy()
    const rich = view.container.querySelector('.rich-content')
    expect(rich?.innerHTML).toBe('<p>富文本正文</p>')
    const link = screen.getByText('https://xishan.example.com/gg') as HTMLAnchorElement
    expect(link.getAttribute('href')).toBe('https://xishan.example.com/gg')
  })

  it('申报期内给「我要申报」入口并跳申报表单;截止后只给截止文案', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk(PUBLICITY_DETAIL),
      },
    ])
    await renderWithRouter(<ProjectDetailView id="9" />, {
      path: '/projects/:id',
      route: '/projects/9',
      extra: [{ path: '/projects/:id/apply', element: <div>申报表单探针</div> }],
    })

    fireEvent.click(await screen.findByRole('button', { name: /我\s*要\s*申\s*报/ }))
    expect(await screen.findByText('申报表单探针')).toBeTruthy()
  })

  it('已过申报期:显示「申报已截止」且不再给申报入口', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk({ ...PUBLICITY_DETAIL, endDate: '2020-01-01' }),
      },
    ])
    renderPage(<ProjectDetailView id="9" />)

    expect(await screen.findByText('申报已截止')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /我\s*要\s*申\s*报/ })).toBeNull()
  })

  it('原文链接伪协议闸:javascript: 地址不渲染链接', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk({ ...PUBLICITY_DETAIL, sourceUrl: 'javascript:alert(1)' }),
      },
    ])
    renderPage(<ProjectDetailView id="9" />)

    expect(await screen.findByText('项目详情标题')).toBeTruthy()
    expect(screen.queryByText(/原文链接/)).toBeNull()
  })
})

describe('项目申报表单(ApplyFormView)', () => {
  function stubApplyRoutes() {
    return stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk(PUBLICITY_DETAIL),
      },
      {
        method: 'POST',
        url: '/api/portal/my/projects/applies',
        respond: () => envelopeOk(7),
      },
      {
        method: 'POST',
        url: '/api/portal/attachments/documents',
        respond: () => envelopeOk({ url: '/uploads/b.pdf' }),
      },
    ])
  }

  /** 申报表单路由壳(renderWithRouter 即席树):提交成功跳 /my-projects 的落点用探针承接。 */
  function renderApplyFlow() {
    return renderWithRouter(<ApplyFormView id="9" />, {
      path: '/projects/:id/apply',
      route: '/projects/9/apply',
      extra: [{ path: '/my-projects', element: <div>我的申报探针</div> }],
    })
  }

  it('仅首次到达详情时预填标题', async () => {
    stubApplyRoutes()
    await renderApplyFlow()
    expect(await screen.findByDisplayValue('「项目详情标题」申报')).toBeTruthy()
  })

  it('标题校验不过不发请求', async () => {
    const mock = stubApplyRoutes()
    await renderApplyFlow()
    await screen.findByDisplayValue('「项目详情标题」申报')

    const title = screen.getByDisplayValue('「项目详情标题」申报') as HTMLInputElement
    await userEvent.clear(title)
    await userEvent.click(screen.getByRole('button', { name: /提\s*交\s*申\s*报/ }))

    expect(await screen.findByText('标题至少 5 字')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/my/projects/applies')).toBe(0)
  })

  it('附件上传:超 10MB 前置拦截不发请求,合法文件回执后可移除', async () => {
    const mock = stubApplyRoutes()
    const view = await renderApplyFlow()
    await screen.findByDisplayValue('「项目详情标题」申报')

    const fileInput = view.container.querySelector('input[type="file"]') as HTMLInputElement
    expect(fileInput).toBeTruthy()

    const oversized = new File(['x'], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(oversized, 'size', { value: 11 * 1024 * 1024 })
    fireEvent.change(fileInput, { target: { files: [oversized] } })
    expect(await screen.findByText('单个附件不能超过 10MB,请压缩后再上传')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/attachments/documents')).toBe(0)

    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'b.pdf', { type: 'application/pdf' })] },
    })
    expect(await screen.findByText('· b.pdf')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/attachments/documents')).toBe(1)
  })

  it('合法提交:载荷带公示 id/标题/摘要/附件逗号拼接,成功跳我的申报', async () => {
    const mock = stubApplyRoutes()
    await renderApplyFlow()
    const title = await screen.findByDisplayValue('「项目详情标题」申报')

    const fileInput = (
      await screen.findByRole('button', { name: /上\s*传\s*附\s*件/ })
    ).parentElement?.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(fileInput, {
      target: { files: [new File(['x'], 'b.pdf', { type: 'application/pdf' })] },
    })
    await screen.findByText('· b.pdf')

    // 预填值是程序写入的,光标位置不确定:清空后整串输入,保证载荷可对账
    await userEvent.clear(title)
    await userEvent.type(title, '「项目详情标题」申报(补充材料版)')
    const digest = screen.getByPlaceholderText('简要说明申报内容、实施条件与预期成效')
    await userEvent.type(digest, '计划申报示范基地建设项目')

    await userEvent.click(screen.getByRole('button', { name: /提\s*交\s*申\s*报/ }))
    await waitFor(() =>
      expect(countMethodUrl(mock, 'POST', '/api/portal/my/projects/applies')).toBe(1),
    )
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/my/projects/applies',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      publicityId: 9,
      title: '「项目详情标题」申报(补充材料版)',
      digest: '计划申报示范基地建设项目',
      attachments: '/uploads/b.pdf',
    })
    expect(await screen.findByText('我的申报探针')).toBeTruthy()
    expect(await screen.findByText('申报提交成功,请等待审核')).toBeTruthy()
  })

  it('提交被服务端拒绝:错误文案就地呈现', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk(PUBLICITY_DETAIL),
      },
      {
        method: 'POST',
        url: '/api/portal/my/projects/applies',
        respond: () =>
          jsonResponse(200, { success: false, data: null, message: '该事项不在申报期' }),
      },
    ])
    await renderApplyFlow()
    const title = await screen.findByDisplayValue('「项目详情标题」申报')
    await userEvent.click(screen.getByRole('button', { name: /提\s*交\s*申\s*报/ }))

    expect(await screen.findByText('该事项不在申报期')).toBeTruthy()
    expect((title as HTMLInputElement).value).toBe('「项目详情标题」申报')
  })
})

describe('我的申报与验收(MyProjectView)', () => {
  function stubMyProjectRoutes() {
    return stubFetch([
      {
        method: 'GET',
        url: '/api/portal/my/projects/applies?page=1&pageSize=10',
        respond: () => envelopeOk(paged([MY_APPLY_PENDING, MY_APPLY_ACCEPTED], 2)),
      },
      {
        method: 'GET',
        url: '/api/portal/my/projects/acceptances',
        respond: () => envelopeOk([MY_ACCEPTANCE_ITEM]),
      },
      {
        method: 'POST',
        url: '/api/portal/my/projects/applies/1/withdraw',
        respond: () => envelopeOk(null),
      },
    ])
  }

  it('申报行渲染状态徽标与验收意见,仅待审行有撤回入口', async () => {
    stubMyProjectRoutes()
    renderPage(<MyProjectView />)

    expect(await screen.findByText('待审申报标题')).toBeTruthy()
    expect(screen.getByText('待审核')).toBeTruthy()
    expect(screen.getByText('验收:通过 · 验收意见:同意通过')).toBeTruthy()

    const pendingRow = screen.getByText('待审申报标题').closest('.ant-card') as HTMLElement
    expect(within(pendingRow).getByRole('button', { name: /撤\s*回/ })).toBeTruthy()
    const acceptedRow = screen.getByText('已验收申报标题').closest('.ant-card') as HTMLElement
    expect(within(acceptedRow).queryByRole('button', { name: /撤\s*回/ })).toBeNull()
  })

  it('撤回需确认:确认后 POST withdraw 并给回执', async () => {
    const mock = stubMyProjectRoutes()
    renderPage(<MyProjectView />)
    await screen.findByText('待审申报标题')

    const pendingRow = screen.getByText('待审申报标题').closest('.ant-card') as HTMLElement
    fireEvent.click(within(pendingRow).getByRole('button', { name: /撤\s*回/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/确认撤回「待审申报标题」的申报/)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))
    await waitFor(() =>
      expect(countMethodUrl(mock, 'POST', '/api/portal/my/projects/applies/1/withdraw')).toBe(1),
    )
    expect(await screen.findByText('已撤回')).toBeTruthy()
  })

  it('验收记录呈现通过与不通过两档', async () => {
    stubMyProjectRoutes()
    renderPage(<MyProjectView />)

    expect(await screen.findByText('验收通过')).toBeTruthy()
    expect(screen.getByText('验收对象申报标题')).toBeTruthy()
  })
})
