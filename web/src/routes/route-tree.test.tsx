import { describe, expect, it } from 'vitest'

import { NotFoundPage } from './lazy-pages'
import { routeTree } from './route-tree'

/**
 * 路由树路径清单快照:渲染落点 40 条排序后钉死,多装/漏装/改路径/重复装配都当场红。
 * 批次 1b 起 web 全量挂本树,旧 createBrowserRouter 树已随接线日退役——此前
 * "双树路径集合对账"的常驻价值由这份快照承担,它是路由空间(URL 一字不改)的
 * 对账基准。pathless 节点(守卫组/布局壳,只有 id 没有 path)不产 URL,根节点
 * 同理不参与;'/' 的落点是包装层下的首页路由;未知路由不占路径(由根的
 * notFoundComponent 承接,不经 splat 路由)。
 */

/** 新树节点:TanStack 路由实例的可观察形态子集(fullPath 由父链拼好) */
interface TanStackNode {
  path?: string | null
  fullPath?: string
  children?: TanStackNode[]
}

/** 拉平:pathless 节点不产 URL,跳过;根节点同理不参与。 */
function tanStackPaths(node: TanStackNode): string[] {
  return (node.children ?? []).flatMap((child) => [
    ...(child.path != null && child.fullPath ? [child.fullPath] : []),
    ...tanStackPaths(child),
  ])
}

const routeSet = new Set(tanStackPaths(routeTree as unknown as TanStackNode))

describe('TanStack 路由树路径清单快照', () => {
  it('渲染落点恰为 40 条(集合去重后),重复装配在此现形', () => {
    expect(routeSet.size).toBe(40)
  })

  it('清单排序后钉死:多装/漏装/改路径都当场红', () => {
    expect([...routeSet].sort()).toEqual([
      '/',
      '/404',
      '/console/workbench',
      '/env/device/alert-event',
      '/env/device/camera',
      '/env/device/comm',
      '/env/device/controller',
      '/env/device/device-class',
      '/env/device/device-model',
      '/env/device/dvr',
      '/env/device/sensor',
      '/env/monitor',
      '/etl/data-quality',
      '/etl/quarantine',
      '/etl/sync-status',
      '/login',
      '/nyzy/archive/base',
      '/nyzy/archive/plot',
      '/nyzy/portal/acceptance',
      '/nyzy/portal/apply-audit',
      '/nyzy/portal/messages',
      '/nyzy/portal/publicity',
      '/nyzy/portal/supply-audit',
      '/nyzy/portal/user-audit',
      '/nyzy/resource/entity',
      '/nyzy/resource/geography',
      '/nyzy/resource/stats',
      '/nyzy/resource/variety',
      '/nyzy/system/audit',
      '/nyzy/system/farmland-calibrate',
      '/nyzy/system/role',
      '/nyzy/system/setting',
      '/nyzy/system/user',
      '/open-source-licenses',
      '/screen',
      '/screen/device',
      '/screen/industry',
      '/screen/industry/$type',
      '/screen/power',
      '/setup',
    ])
  })

  it('未知路由由根 notFoundComponent 承接 404(同一 NotFoundPage,不转 splat)', () => {
    expect(
      (routeTree as unknown as { options?: { notFoundComponent?: unknown } }).options
        ?.notFoundComponent,
    ).toBe(NotFoundPage)
  })
})
