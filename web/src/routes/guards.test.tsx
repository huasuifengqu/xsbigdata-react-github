import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router'
import { render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { PERMS } from '../api/perms'
import { useAuthStore } from '../stores/auth'

import { routeTree } from './route-tree'

// probe 桩:真实探测会立刻失败并置 loaded=true,把"未就绪窗口不跳转"的断言窗收窄成
// 不确定时序——桩成永不 resolve,窗口长短完全由用例自己控制
vi.mock('../hooks/useAuthActions', () => ({
  useAuthActions: () => ({ probe: () => new Promise(() => {}) }),
}))

/**
 * 守卫跳转收敛性冒烟(生产路由树直挂内存历史的端到端):RequireAuth 未登录带
 * redirect 跳登录、RequirePermission 无权限落 /404、有权限原址放行——三条都是
 * effect 式跳转(useGuardRedirect 按稳定目标串落位),用例等转场落定后读地址,
 * 顺带钉住"跳转必然收敛、不无限重启"的机制底线。页面数据一律不放断言(无后端),
 * 只看地址与守卫判定。
 */

/** 用生产 routeTree 在指定地址起一台内存路由器(Register 类型注册同源)。 */
function mountAt(path: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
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
  await waitFor(
    () => {
      const { pathname, searchStr } = router.state.location
      expect(pathname + searchStr).toBe(expected)
    },
    // 首次访问受保护页要等待布局模块装载后，页面权限守卫才能判定。
    { timeout: 3000 },
  )
}

describe('守卫跳转收敛性(生产路由树)', () => {
  it('未登录直链受保护页:跳 /login,redirect 携带原地址与查询串', async () => {
    useAuthStore.setState({
      loaded: true,
      me: null,
    } as never)
    const router = mountAt('/nyzy/system/user?page=2')
    await waitForLocation(router, '/login?redirect=%2Fnyzy%2Fsystem%2Fuser%3Fpage%3D2')
  })

  it('探测未就绪不跳转:loaded=false 窗口地址原样,就绪后才按未登录口径落 /login', async () => {
    useAuthStore.setState({ loaded: false, me: null } as never)
    const router = mountAt('/nyzy/system/user?page=2')
    // me 空窗不得把已登录深链用户拉去 /login(否则就绪后靠 IfAuthedToHome 兜一圈回首页,redirect 参数丢失)
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname + router.state.location.searchStr).toBe(
      '/nyzy/system/user?page=2',
    )
    useAuthStore.setState({ loaded: true, me: null } as never)
    await waitForLocation(router, '/login?redirect=%2Fnyzy%2Fsystem%2Fuser%3Fpage%3D2')
  })

  it('已登录无权限码直链:落 /404,直链不暴露页面存在性', async () => {
    useAuthStore.setState({
      loaded: true,
      me: {
        user: { id: 1, username: 'u', displayName: '用户', roles: [] },
        permissions: [],
        menus: [],
        scope: { scopeAll: true, bases: [], currentBaseId: null },
      },
    } as never)
    const router = mountAt('/nyzy/system/user')
    await waitForLocation(router, '/404')
  })

  it('已登录有权限码直链:守卫放行,地址原样不动(跳转收敛)', async () => {
    useAuthStore.setState({
      loaded: true,
      me: {
        user: { id: 1, username: 'u', displayName: '用户', roles: [] },
        permissions: [PERMS.user.list],
        menus: [],
        scope: { scopeAll: true, bases: [], currentBaseId: null },
      },
    } as never)
    const router = mountAt('/nyzy/system/user')
    // 等一拍确认没有守卫把它拉走(地址恒定即收敛;页面数据态不在断言面)
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/nyzy/system/user')
    })
    await new Promise((r) => setTimeout(r, 50))
    expect(router.state.location.pathname).toBe('/nyzy/system/user')
  })
})
