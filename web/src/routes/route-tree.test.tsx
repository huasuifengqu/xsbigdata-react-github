import { describe, expect, it } from 'vitest'

import { router as legacyRouter } from './index'
import { NotFoundPage } from './lazy-pages'
import { routeTree } from './route-tree'

/**
 * 批次 1a 的等价性证明:同一份路径清单同时从旧 createBrowserRouter 树
 * (routes/index.tsx,main.tsx 此刻仍挂它)与新 TanStack 代码式路由树
 * (route-tree.tsx,未接线的死代码)拉平,把两家的参数段语法归一化后比对
 * 集合——原子切换日之前,任何一侧的路径漂移(多装/漏装/改路径)都当场红;
 * 切换完成后本文件随旧树一并退役。
 */

/** 旧树节点:react-router data router 的 RouteObject 形态子集 */
interface LegacyRouteNode {
  path?: string
  index?: boolean
  element?: unknown
  children?: LegacyRouteNode[]
}

/** 新树节点:TanStack 路由实例的可观察形态子集(fullPath 由父链拼好) */
interface TanStackNode {
  path?: string | null
  fullPath?: string
  children?: TanStackNode[]
}

/** 旧树拉平:只有叶子(无 children)是渲染落点——守卫组/Layout 这类包装层
 * 本身不产 URL;index 路由的落点就是父链 fullPath。旧树 path 绝大多数写成
 * 绝对形态(以 / 开头),兜底 '*' 是相对形态——相对拼接须避开父链 '/' 的
 * 双斜杠(根节点 fullPath 是 '/',直接串接会产出 '//*')。 */
function legacyPaths(nodes: LegacyRouteNode[], parent = '/'): string[] {
  return nodes.flatMap((node) => {
    if (node.index) return [parent]
    const fullPath = node.path
      ? node.path.startsWith('/')
        ? node.path
        : parent.endsWith('/')
          ? `${parent}${node.path}`
          : `${parent}/${node.path}`
      : parent
    const own = node.children?.length ? [] : [fullPath]
    return [...own, ...legacyPaths(node.children ?? [], fullPath)]
  })
}

/** 新树拉平:pathless 节点(守卫组/布局壳,只有 id 没有 path)不产 URL,跳过;
 * 根节点同理不参与——'/' 的落点是包装层下的首页路由。 */
function tanStackPaths(node: TanStackNode): string[] {
  return (node.children ?? []).flatMap((child) => [
    ...(child.path != null && child.fullPath ? [child.fullPath] : []),
    ...tanStackPaths(child),
  ])
}

/** 参数段归一化:react-router 的 :param 与 TanStack 的 $param 视为同一形态 */
const normalizeParam = (path: string) => path.replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '$$$1')

/** 旧树按 path 精确找节点(取 '*' 兜底叶子的落点用) */
function findLegacyNode(nodes: LegacyRouteNode[], path: string): LegacyRouteNode | undefined {
  for (const node of nodes) {
    if (node.path === path) return node
    const hit = node.children ? findLegacyNode(node.children, path) : undefined
    if (hit) return hit
  }
  return undefined
}

const legacySet = new Set(
  legacyPaths(legacyRouter.routes as unknown as LegacyRouteNode[]).map(normalizeParam),
)
// '*' 兜底在新树由根路由的 notFoundComponent 承接(不转 splat 路由),不入
// 路径集合,等价映射由专门用例钉住。它挂在根下的相对段上,拉平值为 '/*'
// (根 fullPath '/' + 相对段 '*')。
legacySet.delete('/*')
legacySet.delete('*')

const modernSet = new Set(tanStackPaths(routeTree as unknown as TanStackNode))

describe('批次 1a:TanStack 路由树 ↔ 旧 createBrowserRouter 树 等价性', () => {
  it('两树路径集合一致(参数段归一化后):新树不多装、不漏装', () => {
    const missing = [...legacySet].filter((p) => !modernSet.has(p)).sort()
    const extra = [...modernSet].filter((p) => !legacySet.has(p)).sort()
    expect(missing, `新树缺失的路径:${missing.join(', ')}`).toEqual([])
    expect(extra, `新树多出的路径:${extra.join(', ')}`).toEqual([])
    // 数量钉死:39 条渲染落点(集合去重后仍应各 39,重复装配会在此现形)
    expect(modernSet.size).toBe(39)
  })

  it('新树路径清单快照(39 条):清单排序后钉死,多装/漏装/改路径都当场红', () => {
    expect([...modernSet].sort()).toEqual([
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
      '/screen',
      '/screen/device',
      '/screen/industry',
      '/screen/industry/$type',
      '/screen/power',
      '/setup',
    ])
  })

  it("旧树 '*' 兜底与新树根 notFoundComponent 等价:同一 NotFoundPage、不转 splat", () => {
    const star = findLegacyNode(legacyRouter.routes as unknown as LegacyRouteNode[], '*')
    expect(star, "旧树应有 path '*' 的兜底叶子").toBeTruthy()
    const elementType = (star?.element as { type?: unknown } | undefined)?.type
    expect(elementType, "旧树 '*' 应渲染 NotFoundPage").toBe(NotFoundPage)
    expect(
      (routeTree as unknown as { options?: { notFoundComponent?: unknown } }).options
        ?.notFoundComponent,
      '新树根应由 notFoundComponent 承接同一 404 落点',
    ).toBe(NotFoundPage)
  })
})
