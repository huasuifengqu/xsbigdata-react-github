import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { usePortalAuth } from '../stores/auth'
import { clearXsrfCookie, envelopeOk, jsonResponse, stubFetch } from '../test/http-stub'
import {
  MESSAGE_FROM_STAFF,
  MY_SUPPLY_DETAIL,
  paged,
  PROFILE,
  PUBLICITY_DETAIL,
  SUPPLY_ITEM,
  THREAD_ITEM,
} from '../test/payloads'
import { routeTree } from './route-tree'

/**
 * 守卫跳转收敛性冒烟(生产路由树直挂内存历史的端到端,范式同 web/src/routes/guards.test.tsx):
 * - 未登录直链受保护页 → 跳 /login 带 redirect 回跳参数;
 * - 已登录直链受保护页 → 守卫放行,地址恒定、内容落地;
 * - 已登录访问登录页 → 直接回首页;未登录 → 登录表单正常渲染;
 * - state 探测中整屏等待,探测失败给兜底文案与重试出路。
 * 跳转一律是 effect 式(useGuardRedirect 同 web 1b 落地形态),用例等转场落定后读
 * 路由器地址——顺带钉住"跳转必然收敛、不无限重启"的机制底线。
 * fetch 全程桩掉,探测走 /auth/state 真管线;AltchaField 以受控 stub 替代(登录页
 * 常驻挂载,真实 web component 依赖 crypto.subtle 的 secure context,jsdom 不可用,
 * 同 Login.test)。
 */

vi.mock('@shared/components/AltchaField', () => ({
  // 受控 stub:点击即视为 PoW 解出,onPayload 上抛 payload
  AltchaField: ({ onPayload }: { onPayload: (payload: string | null) => void }) => (
    <button type="button" onClick={() => onPayload('pow-payload-1')}>
      模拟验证完成
    </button>
  ),
}))

const SESSION_USER = { id: 7, loginName: 'portal-user', customerName: null, level: 'Personal' }
const AUTHED_STATE = { authenticated: true, user: SESSION_USER, unreadMessages: 1 }
const ANON_STATE = { authenticated: false, user: null, unreadMessages: 0 }

/** 用生产 routeTree 在指定地址起一台内存路由器(Register 类型注册同源)。 */
function mountAt(...entries: string[]) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: entries, initialIndex: entries.length - 1 }),
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

/** 等路由器地址落定(TanStack 转场异步完成,轮询读 router 状态)。 */
async function waitForLocation(router: ReturnType<typeof mountAt>, expected: string) {
  await waitFor(() => {
    const { pathname, searchStr } = router.state.location
    expect(pathname + searchStr).toBe(expected)
  })
}

beforeEach(() => {
  clearXsrfCookie()
  // zustand store 是模块级单例:每个用例从未就绪匿名态起步,防前例残影
  usePortalAuth.setState({ user: null, ready: false, unreadMessages: 0 })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('RequirePortalAuth(生产路由树)', () => {
  it('未登录直链受保护页:跳 /login,redirect 携带原地址与查询串', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(ANON_STATE) },
    ])
    const router = mountAt('/my-supply?page=2')
    await waitForLocation(router, '/login?redirect=%2Fmy-supply%3Fpage%3D2')
  })

  it('已登录直链受保护页:守卫放行,地址原样不动(跳转收敛),内容落地', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands?page=1&pageSize=10',
        respond: () => envelopeOk(paged([], 0)),
      },
    ])
    const router = mountAt('/my-supply')
    // 等一拍确认没有守卫把它拉走(地址恒定即收敛);列表页标题即"内容落地"的判据
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/my-supply')
    })
    expect(await screen.findByText('我的供需')).toBeTruthy()
    expect(await screen.findByText('暂无供需信息')).toBeTruthy()
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/my-supply')
  })

  it('state 探测中:整屏等待,不跳登录也不渲染受保护内容', async () => {
    // 探测应答延迟落地:渲染后同一拍内仍是探测中态;短延迟让探测自然收尾,
    // 不留悬挂的单飞 promise 污染后续用例
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/auth/state',
        respond: async () => {
          await new Promise((resolve) => setTimeout(resolve, 30))
          return envelopeOk(ANON_STATE)
        },
      },
    ])
    const router = mountAt('/my-supply')
    // 探测应答落地前,守卫不得把地址拉走
    await new Promise((r) => setTimeout(r, 5))
    expect(router.state.location.pathname).toBe('/my-supply')
    expect(screen.queryByText(/登录页/)).toBeNull()
    await waitForLocation(router, '/login?redirect=%2Fmy-supply')
  })

  it('state 探测失败:整屏兜底文案与重试出路,重试成功后恢复渲染', async () => {
    // 前两拍失败:探测流程是 ensureCsrfToken(失败被吞)→ state 本体,两拍都断才有
    // 真实的"探测失败";重试后再来两拍,应答成功恢复渲染
    let stateCalls = 0
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/auth/state',
        respond: () => {
          stateCalls += 1
          if (stateCalls <= 2) throw new TypeError('网络断开')
          return envelopeOk(AUTHED_STATE)
        },
      },
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands?page=1&pageSize=10',
        respond: () => envelopeOk(paged([], 0)),
      },
    ])
    mountAt('/my-supply')
    expect(await screen.findByText('页面状态加载失败,请检查网络后重试')).toBeTruthy()

    // antd 对两字按钮文案自动插空格("重 试"),按可容忍空格的名称匹配
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }))
    expect(await screen.findByText('我的供需')).toBeTruthy()
  })
})

describe('IfPortalAuthedToHome(生产路由树)', () => {
  it('已登录访问登录页:直接回首页(地址收敛,不无限重启)', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
    ])
    const router = mountAt('/login')
    await waitForLocation(router, '/')
  })

  it('未登录访问登录页:正常渲染登录表单', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(ANON_STATE) },
    ])
    mountAt('/login')
    expect(await screen.findByText('登录后可使用供需对接、项目申报等服务')).toBeTruthy()
    expect(screen.getByRole('button', { name: /登\s*录/ })).toBeTruthy()
  })
})

describe('生产路由树的独立页面入口', () => {
  it('直接访问供需详情时把路径 id 接到详情请求', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      {
        method: 'GET',
        url: '/api/portal/supply-demands/3',
        respond: () => envelopeOk(SUPPLY_ITEM),
      },
    ])
    const router = mountAt('/supply/3')
    expect(await screen.findByText(SUPPLY_ITEM.title)).toBeTruthy()
    await waitForLocation(router, '/supply/3')
  })

  it('从供需编辑地址重新进入时回填该条记录', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      {
        method: 'GET',
        url: '/api/portal/my/supply-demands/4',
        respond: () => envelopeOk(MY_SUPPLY_DETAIL),
      },
    ])
    const router = mountAt('/supply/4/edit')
    expect(await screen.findByDisplayValue(MY_SUPPLY_DETAIL.title)).toBeTruthy()
    await waitForLocation(router, '/supply/4/edit')
  })

  it('直链进入项目申报后可按历史记录回到同一项目详情', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      {
        method: 'GET',
        url: '/api/portal/projects/9',
        respond: () => envelopeOk(PUBLICITY_DETAIL),
      },
    ])
    const router = mountAt('/projects/9', '/projects/9/apply')
    expect(await screen.findByDisplayValue(`「${PUBLICITY_DETAIL.title}」申报`)).toBeTruthy()
    await waitForLocation(router, '/projects/9/apply')

    act(() => {
      router.history.back()
    })
    await waitForLocation(router, '/projects/9')
    expect(await screen.findByText(PUBLICITY_DETAIL.title)).toBeTruthy()
  })

  it.each([
    ['Expert', THREAD_ITEM.lastContent],
    ['Personal', '咨询列表加载失败,请稍后重试'],
  ])('咨询回复直链遵循 %s 账号的服务端权限判定', async (level, text) => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/auth/state',
        respond: () => envelopeOk({ ...AUTHED_STATE, user: { ...SESSION_USER, level } }),
      },
      {
        method: 'GET',
        url: '/api/portal/expert/messages/threads',
        respond: () =>
          level === 'Expert'
            ? envelopeOk([THREAD_ITEM])
            : jsonResponse(403, { success: false, data: null, message: '仅专家账号可用' }),
      },
    ])
    const router = mountAt('/expert-messages')
    expect(await screen.findByText(text)).toBeTruthy()
    await waitForLocation(router, '/expert-messages')
  })

  it('个人资料直链渲染档案与改密策略', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      { method: 'GET', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
      {
        method: 'GET',
        url: '/api/portal/auth/password-policy',
        respond: () => envelopeOk({ description: '服务端口令策略文案' }),
      },
    ])
    const router = mountAt('/me')
    expect(await screen.findByDisplayValue(PROFILE.customerName)).toBeTruthy()
    expect(await screen.findByText('服务端口令策略文案')).toBeTruthy()
    await waitForLocation(router, '/me')
  })

  it('咨询留言直链加载用户自己的会话', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
      {
        method: 'GET',
        url: '/api/portal/my/messages',
        respond: () => envelopeOk([MESSAGE_FROM_STAFF]),
      },
    ])
    const router = mountAt('/my-messages')
    expect(await screen.findByText(MESSAGE_FROM_STAFF.content)).toBeTruthy()
    await waitForLocation(router, '/my-messages')
  })

  it('未知地址渲染根 404 页面并保留当前地址', async () => {
    stubFetch([])
    const router = mountAt('/no-such-portal-page')
    expect(await screen.findByText('页面不存在')).toBeTruthy()
    expect(screen.getByRole('button', { name: /返\s*回\s*首\s*页/ })).toBeTruthy()
    await waitForLocation(router, '/no-such-portal-page')
  })
})
