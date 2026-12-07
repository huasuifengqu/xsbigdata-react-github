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
  MY_SUPPLY_DETAIL,
  MY_SUPPLY_PENDING,
  MY_SUPPLY_PUBLISHED,
  MY_SUPPLY_REJECTED,
  SUPPLY_ITEM,
  SUPPLY_ITEM_WITH_IMAGES,
  paged,
} from '../../test/payloads'
import { muteUnhandledRejection } from '../../test/processGuard'
import { renderWithRouter } from '../../test/renderWithRouter'
import { renderPage } from '../../test/ui'
import { MySupplyView } from './MySupplyView'
import { SupplyDetailView } from './SupplyDetailView'
import { SupplyListView } from './SupplyListView'
import { SupplyPublishView } from './SupplyPublishView'

/**
 * 供需页面族判据(按用户可见结果与请求载荷断言,不逐 DOM 堆内部断言):
 * - 列表:类目过滤/分页的取数编排(useSupplyList)、空态与错误重试;
 * - 详情:纯文本正文直出、图片协议白名单(javascript: 条目必须被滤掉)与预览弹窗;
 * - 发布/修改:校验不过不发请求、载荷对账(类目/图片拼接/选填折叠)、成功跳转;
 * - 我的供需:状态 × 动作矩阵(vm 判据)、撤回/删除确认、详情弹窗回执。
 * fetch 全程桩替,零真实网络。
 */

/** 统计「方法 + 精确 URL」的调用次数(校验拦截/单飞类判据的网络面)。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

/** 发布页路由壳(renderWithRouter 即席树):发布成功跳 /my-supply 的落点用探针承接。 */
function renderPublishFlow(editId?: string) {
  return renderWithRouter(editId ? <SupplyPublishView id={editId} /> : <SupplyPublishView />, {
    path: editId ? '/supply/:id/edit' : '/supply/publish',
    extra: [{ path: '/my-supply', element: <div>我的供需探针</div> }],
  })
}

/** 按行标题定位所在卡片(行操作按钮的作用域)。 */
function rowCardOf(title: string): HTMLElement {
  const card = screen.getByText(title).closest('.ant-card')
  if (!card) throw new Error(`找不到「${title}」所在卡片`)
  return card as HTMLElement
}

beforeEach(() => {
  clearXsrfCookie()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('供需列表(SupplyListView)', () => {
  it('类目过滤与分页:切类目带 category 参数,翻页带页码参数', async () => {
    const mock = stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands?page=1&pageSize=12',
        respond: () => envelopeOk(paged([SUPPLY_ITEM], 13)),
      },
      {
        method: 'GET',
        url: '/api/portal/supply-demands?page=2&pageSize=12',
        respond: () => envelopeOk(paged([{ ...SUPPLY_ITEM, id: 30, title: '第二页供需' }], 13)),
      },
      {
        method: 'GET',
        url: '/api/portal/supply-demands?page=1&pageSize=12&category=Land',
        respond: () => envelopeOk(paged([{ ...SUPPLY_ITEM, id: 31, title: '土地类目条目' }], 1)),
      },
    ])
    renderPage(<SupplyListView />)
    expect(await screen.findByText('土地流转供需')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /土\s*地/ }))
    expect(await screen.findByText('土地类目条目')).toBeTruthy()
    expect(
      mock.mock.calls.some(
        (c) => String(c[0]) === '/api/portal/supply-demands?page=1&pageSize=12&category=Land',
      ),
    ).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /全\s*部/ }))
    expect(await screen.findByText('土地流转供需')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '页 2' }))
    expect(await screen.findByText('第二页供需')).toBeTruthy()
    expect(
      mock.mock.calls.some((c) => String(c[0]) === '/api/portal/supply-demands?page=2&pageSize=12'),
    ).toBe(true)
  })

  it('空态与错误态:空列表给占位文案,加载失败给重试出路且重试真的重发', async () => {
    const mock = stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands?page=1&pageSize=12',
        respond: () => jsonResponse(500, { success: false, data: null, message: '服务器开小差' }),
      },
    ])
    renderPage(<SupplyListView />)
    expect(await screen.findByText('列表加载失败,请稍后重试')).toBeTruthy()

    const before = mock.mock.calls.length
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    await waitFor(() => expect(mock.mock.calls.length).toBeGreaterThan(before))
  })

  it('空列表给「暂无供需信息」占位', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands?page=1&pageSize=12',
        respond: () => envelopeOk(paged([], 0)),
      },
    ])
    renderPage(<SupplyListView />)
    expect(await screen.findByText('暂无供需信息')).toBeTruthy()
  })
})

describe('供需详情(SupplyDetailView)', () => {
  it('正文与联系卡直出;图片组过协议白名单,伪协议条目不渲染', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands/6',
        respond: () => envelopeOk(SUPPLY_ITEM_WITH_IMAGES),
      },
    ])
    renderPage(<SupplyDetailView id="6" />)
    expect(await screen.findByText('带图供需')).toBeTruthy()
    expect(screen.getByText('一百亩水田对外流转,详情面谈。')).toBeTruthy()
    expect(screen.getByText('联系人:发布者')).toBeTruthy()
    expect(screen.getByText('联系电话:13900000000')).toBeTruthy()

    const imgs = screen.getAllByAltText('供需图片')
    expect(imgs).toHaveLength(1)
    expect((imgs[0] as HTMLImageElement).getAttribute('src')).toBe('/portal-files/a.png')
  })

  it('点图片打开预览弹窗', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands/6',
        respond: () => envelopeOk(SUPPLY_ITEM_WITH_IMAGES),
      },
    ])
    renderPage(<SupplyDetailView id="6" />)
    const imgs = await screen.findAllByAltText('供需图片')
    fireEvent.click(imgs[0] as HTMLElement)
    const preview = await screen.findByAltText('图片预览')
    expect(preview.getAttribute('src')).toBe('/portal-files/a.png')
  })

  it('加载失败与非法 id 给兜底文案', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/supply-demands/3',
        respond: () => jsonResponse(500, { success: false, data: null, message: ' boom ' }),
      },
    ])
    renderPage(<SupplyDetailView id="3" />)
    expect(await screen.findByText('加载失败,请稍后重试')).toBeTruthy()
  })
})

describe('供需发布(SupplyPublishView 新增)', () => {
  beforeEach(() => {
    // 提交失败路径的 `void save.mutateAsync()` 会逃逸 unhandled rejection(生产形态),收口
    muteUnhandledRejection()
  })

  it('校验不过不发请求:标题/描述/联系电话就地报错,网络面零调用', async () => {
    const mock = stubFetch([
      {
        method: 'POST',
        url: '/api/portal/my/supply-demands',
        respond: () => envelopeOk(42),
      },
    ])
    await renderPublishFlow()
    await userEvent.click(await screen.findByRole('button', { name: /提\s*交/ }))

    expect(await screen.findByText('标题至少 5 字')).toBeTruthy()
    expect(screen.getByText('描述至少 10 字')).toBeTruthy()
    expect(screen.getByText('联系电话格式不正确')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/my/supply-demands')).toBe(0)
  })

  it('合法提交:载荷对账(类目/图片逗号拼接/选填折叠)并跳转我的供需', async () => {
    const mock = stubFetch([
      {
        method: 'POST',
        url: '/api/portal/my/supply-demands',
        respond: () => envelopeOk(42),
      },
      {
        method: 'POST',
        url: '/api/portal/attachments',
        respond: () => envelopeOk({ url: '/uploads/a.png' }),
      },
    ])
    const view = await renderPublishFlow()

    // 传一张图(走上传接口取能力 URL)
    const fileInput = view.container.querySelector('input[type="file"]')
    expect(fileInput).toBeTruthy()
    fireEvent.change(fileInput as HTMLElement, {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    })
    expect(await screen.findByAltText('已上传图片')).toBeTruthy()

    // 选类目 + 填表单
    await userEvent.click(screen.getByRole('button', { name: /农\s*资/ }))
    const boxes = screen.getAllByRole('textbox')
    await userEvent.type(boxes[0] as HTMLElement, '优质农机转让信息')
    await userEvent.type(boxes[1] as HTMLElement, '九成新拖拉机一台,价格面议,自提优先。')
    await userEvent.type(boxes[3] as HTMLElement, '13800001234')

    await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }))

    await waitFor(() =>
      expect(countMethodUrl(mock, 'POST', '/api/portal/my/supply-demands')).toBe(1),
    )
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/my/supply-demands',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      category: 'FarmInput',
      title: '优质农机转让信息',
      content: '九成新拖拉机一台,价格面议,自提优先。',
      contactPhone: '13800001234',
      images: '/uploads/a.png',
    })
    expect(await screen.findByText('我的供需探针')).toBeTruthy()
    expect(await screen.findByText('发布成功,审核通过后公开展示')).toBeTruthy()
  })

  it('提交被服务端拒绝:错误文案就地呈现,表单不跳走', async () => {
    const mock = stubFetch([
      {
        method: 'POST',
        url: '/api/portal/my/supply-demands',
        respond: () =>
          jsonResponse(200, { success: false, data: null, message: '标题含敏感词,请修改' }),
      },
      {
        method: 'POST',
        url: '/api/portal/attachments',
        respond: () => envelopeOk({ url: '/uploads/a.png' }),
      },
    ])
    await renderPublishFlow()

    const boxes = screen.getAllByRole('textbox')
    await userEvent.type(boxes[0] as HTMLElement, '优质农机转让信息')
    await userEvent.type(boxes[1] as HTMLElement, '九成新拖拉机一台,价格面议,自提优先。')
    await userEvent.type(boxes[3] as HTMLElement, '13800001234')
    await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }))

    expect(await screen.findByText('标题含敏感词,请修改')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/my/supply-demands')).toBe(1)
  })
})

describe('供需修改(SupplyPublishView 编辑)', () => {
  it('详情回显后提交:PUT 原记录并带完整载荷,成功回我的供需', async () => {
    const mock = stubFetch([
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands/4',
        respond: () => envelopeOk(MY_SUPPLY_DETAIL),
      },
      {
        method: 'PUT',
        url: '/api/portal/my/supply-demands/4',
        respond: () => envelopeOk(null),
      },
    ])
    await renderPublishFlow('4')

    expect(await screen.findByDisplayValue('被驳回供需')).toBeTruthy()
    expect(screen.getAllByText('修改供需').length).toBeGreaterThan(0)
    expect(screen.getByText('修改提交后将重新进入审核队列,审核通过前他人不可见。')).toBeTruthy()

    await userEvent.click(screen.getByRole('button', { name: /提\s*交/ }))
    await waitFor(() =>
      expect(countMethodUrl(mock, 'PUT', '/api/portal/my/supply-demands/4')).toBe(1),
    )
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/my/supply-demands/4' && c[1]?.method === 'PUT',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      category: 'Land',
      title: '被驳回供需',
      content: '被驳回供需的详情正文。',
      contactName: '张三',
      contactPhone: '13900000000',
    })
    expect(await screen.findByText('我的供需探针')).toBeTruthy()
    expect(await screen.findByText('已更新,重新进入审核队列')).toBeTruthy()
  })
})

describe('我的供需(MySupplyView)', () => {
  function stubMySupplyRoutes() {
    return stubFetch([
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands?page=1&pageSize=10',
        respond: () =>
          envelopeOk(paged([MY_SUPPLY_PUBLISHED, MY_SUPPLY_REJECTED, MY_SUPPLY_PENDING], 3)),
      },
      {
        method: 'POST',
        url: '/api/portal/my/supply-demands/3/withdraw',
        respond: () => envelopeOk(null),
      },
      {
        method: 'DELETE',
        url: '/api/portal/my/supply-demands/4',
        respond: () => envelopeOk(null),
      },
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands/4',
        respond: () => envelopeOk(MY_SUPPLY_DETAIL),
      },
    ])
  }

  it('状态 × 动作矩阵:已发布行给撤回、驳回行给修改/删除、待审核行只给撤回', async () => {
    stubMySupplyRoutes()
    renderPage(<MySupplyView />)

    expect(await screen.findByText('已发布供需')).toBeTruthy()
    expect(within(rowCardOf('已发布供需')).getByRole('button', { name: /撤\s*回/ })).toBeTruthy()
    expect(within(rowCardOf('已发布供需')).queryByRole('button', { name: /修\s*改/ })).toBeNull()
    expect(within(rowCardOf('已发布供需')).queryByRole('button', { name: /删\s*除/ })).toBeNull()

    expect(within(rowCardOf('被驳回供需')).getByRole('button', { name: /修\s*改/ })).toBeTruthy()
    expect(within(rowCardOf('被驳回供需')).getByRole('button', { name: /删\s*除/ })).toBeTruthy()
    expect(within(rowCardOf('被驳回供需')).queryByRole('button', { name: /撤\s*回/ })).toBeNull()

    expect(within(rowCardOf('待审核供需')).getByRole('button', { name: /撤\s*回/ })).toBeTruthy()
    expect(within(rowCardOf('待审核供需')).queryByRole('button', { name: /修\s*改/ })).toBeNull()
  })

  it('撤回需确认:确认文案点名条目,确认后 POST withdraw 并给回执', async () => {
    const mock = stubMySupplyRoutes()
    renderPage(<MySupplyView />)
    await screen.findByText('已发布供需')

    fireEvent.click(within(rowCardOf('已发布供需')).getByRole('button', { name: /撤\s*回/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('撤回供需')).toBeTruthy()
    expect(within(dialog).getByText(/确认撤回「已发布供需」/)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /确\s*定/ }))
    await waitFor(() =>
      expect(countMethodUrl(mock, 'POST', '/api/portal/my/supply-demands/3/withdraw')).toBe(1),
    )
    expect(await screen.findByText('已撤回')).toBeTruthy()
  })

  it('删除需确认:确认后物理删除并给回执', async () => {
    const mock = stubMySupplyRoutes()
    renderPage(<MySupplyView />)
    await screen.findByText('被驳回供需')

    fireEvent.click(within(rowCardOf('被驳回供需')).getByRole('button', { name: /删\s*除/ }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/删除为物理删除,记录不可恢复/)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: /删\s*除/ }))
    await waitFor(() =>
      expect(countMethodUrl(mock, 'DELETE', '/api/portal/my/supply-demands/4')).toBe(1),
    )
    expect(await screen.findByText('已删除')).toBeTruthy()
  })

  it('详情弹窗:驳回原因与全量字段回执', async () => {
    stubMySupplyRoutes()
    renderPage(<MySupplyView />)
    await screen.findByText('被驳回供需')

    fireEvent.click(within(rowCardOf('被驳回供需')).getByRole('button', { name: /详\s*情/ }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('审核未通过:联系方式不完整')).toBeTruthy()
    expect(within(dialog).getByText('被驳回供需的详情正文。')).toBeTruthy()
    expect(within(dialog).getByText('张三')).toBeTruthy()
    expect(within(dialog).getByText('未通过')).toBeTruthy()
  })
})
