import { describe, expect, it } from 'vitest'

import { PortalLayout } from '../layouts/PortalLayout'
import { RequirePortalAuth } from './guards'
import { router as legacyRouter } from './index'
import { NotFound } from './lazy-pages'
import { routeTree } from './route-tree'

/**
 * 新旧路由树路径集合等价性对账(批次 1a:树已转写、尚未接线):
 * 左侧是现役的 react-router 树(routes/index.tsx,含 param-routes 装配的全部路径),
 * 右侧是同构转写的 TanStack 树(route-tree.tsx)。两侧清单拉平、动态段归一化后比
 * 集合——漏装/多装/双装配/参数改名都当场红。本测试在两树并存的过渡期内常驻,
 * 接线批次切换后旧树退役,届时随 routes/index.tsx 一并拆除。
 * 现树末尾的 '*' 404 不参与集合对比(新树按 rootRoute.notFoundComponent 承载,
 * 不落 splat 路径),由专项断言钉住组件引用与"全树无 splat 段"。
 */

/** react-router 侧节点形态(router.routes:相对 path 段 + index 标记) */
interface LegacyRouteNode {
  path?: string
  index?: boolean
  children?: LegacyRouteNode[]
}

/** TanStack 侧节点形态(路由实例:fullPath 为绝对路径) */
interface TanStackNode {
  path?: string | null
  fullPath?: string
  children?: TanStackNode[]
  id?: string
  options?: Record<string, unknown>
}

/** react-router 的父子路径拼接:父去尾斜杠 + '/' + 子段去头斜杠(根 '/' 视作空) */
function joinPath(parent: string, segment: string): string {
  const left = parent === '/' ? '' : parent.replace(/\/+$/, '')
  return `${left}/${segment.replace(/^\/+/, '')}`
}

/** 拉平旧树:收集全部"可终止匹配"的落点(index 路由与无 children 的带 path 路由);
 * 无 path 无 index 的包装层(布局组)不贡献 URL 段,带 children 的 path 节点(现树的
 * '/' 守卫层)不作独立落点——'/' 由组内 index 路由承载,收它会与 index 撞成假重复 */
function legacyPaths(routes: LegacyRouteNode[], parent = ''): string[] {
  return routes.flatMap((route) => {
    const full = route.index ? parent : route.path != null ? joinPath(parent, route.path) : parent
    const own = route.index || (route.path != null && !route.children?.length) ? [full] : []
    return [...own, ...legacyPaths(route.children ?? [], full)]
  })
}

/** 拉平新树:pathless 节点(id-only)的 fullPath 是父链值、不是路由落点,跳过;
 * 根节点同理不参与——'/' 的落点是守卫组内的 index 形态路由 */
function treePaths(node: TanStackNode): string[] {
  return (node.children ?? []).flatMap((c) => [
    ...(c.path != null && c.fullPath ? [c.fullPath] : []),
    ...treePaths(c),
  ])
}

/** 深度遍历取全部路由实例(含 pathless),供按 id 定位包装层 */
function allRoutes(node: TanStackNode): TanStackNode[] {
  return (node.children ?? []).flatMap((c) => [c, ...allRoutes(c)])
}

/** 动态段归一化:react-router ':id' 与 TanStack '$id' 统一折算成 '$id' 后再比对 */
const normalizeParams = (p: string) =>
  p
    .split('/')
    .map((seg) => (seg.startsWith(':') ? `$${seg.slice(1)}` : seg))
    .join('/')

const allLegacy = legacyPaths(legacyRouter.routes as LegacyRouteNode[])
// '*' splat 不进集合:splat 在新树没有路径落点(见下方 404 专项断言)
const legacyFlat = allLegacy.filter((p) => !p.split('/').includes('*')).map(normalizeParams)
const legacySet = new Set(legacyFlat)

const modernFlat = treePaths(routeTree as unknown as TanStackNode)
const modernSet = new Set(modernFlat)

describe('新旧路由树路径集合等价', () => {
  it('两侧清单各自无重复:同一路径装配两次会被集合吞掉,先在这里拦下', () => {
    expect(legacyFlat.length).toBe(legacySet.size)
    expect(modernFlat.length).toBe(modernSet.size)
  })

  it('路径清单等价(18 条,动态段已归一化):漏装/多装/参数改名当场红', () => {
    expect(legacySet.size).toBe(18)
    expect([...modernSet].sort()).toEqual([...legacySet].sort())
  })

  it("现树 '*' 404:新树全树无 splat 段,由 rootRoute.notFoundComponent 渲染同一 NotFound 页面", () => {
    expect(allLegacy, "现树应有 '*' splat 落点(剔除对比的前提是它确实存在)").toContain('/*')
    expect(modernFlat.some((p) => p === '$' || p.endsWith('/$'))).toBe(false)
    expect(
      (routeTree as unknown as { options?: { notFoundComponent?: unknown } }).options
        ?.notFoundComponent,
    ).toBe(NotFound)
  })

  it('两个无 path 包装层的组件引用不挂错层级:守卫组=RequirePortalAuth、布局组=PortalLayout', () => {
    const routes = allRoutes(routeTree as unknown as TanStackNode)
    const byId = (id: string) => routes.find((r) => (r.id ?? '').endsWith(id))
    expect(byId('portal-guarded')?.options?.component, '守卫组应挂 RequirePortalAuth').toBe(
      RequirePortalAuth,
    )
    expect(byId('portal-layout')?.options?.component, '布局组应挂 PortalLayout').toBe(PortalLayout)
  })
})
