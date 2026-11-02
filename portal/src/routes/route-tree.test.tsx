import { describe, expect, it } from 'vitest'

import { PortalLayout } from '../layouts/PortalLayout'
import { RequirePortalAuth } from './guards'
import { NotFound } from './lazy-pages'
import { routeTree } from './route-tree'

/**
 * 路由树路径清单常驻快照(批次 1c 起旧 createBrowserRouter 树退役,1a 的两树对账职责由
 * 本快照接棒):19 条落点路径硬编码钉住,漏装/多装/参数改名当场红。
 * 404 不占路径条目(rootRoute.notFoundComponent 承载,不落 splat 路径),由专项断言
 * 钉住组件引用与"全树无 splat 段"。
 */

/** TanStack 侧节点形态(路由实例:fullPath 为绝对路径) */
interface TanStackNode {
  path?: string | null
  fullPath?: string
  children?: TanStackNode[]
  id?: string
  options?: Record<string, unknown>
}

/** 拉平树:pathless 节点(id-only)的 fullPath 是父链值、不是路由落点,跳过;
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

/** 期望清单(与旧 createBrowserRouter 树退役前逐条对齐,动态段 $id 记法)。 */
const EXPECTED_PATHS = [
  '/',
  '/news',
  '/policy',
  '/article/$id',
  '/supply',
  '/supply/$id',
  '/supply/publish',
  '/supply/$id/edit',
  '/my-supply',
  '/projects',
  '/projects/$id',
  '/projects/$id/apply',
  '/my-projects',
  '/my-messages',
  '/expert-messages',
  '/me',
  '/open-source-licenses',
  '/login',
  '/register',
]

const flat = treePaths(routeTree as unknown as TanStackNode)
const pathSet = new Set(flat)

describe('路由树路径清单快照', () => {
  it('清单无重复:同一路径装配两次会被集合吞掉,先在这里拦下', () => {
    expect(flat.length).toBe(pathSet.size)
  })

  it('路径清单快照(19 条):漏装/多装/参数改名当场红', () => {
    expect(pathSet).toEqual(new Set(EXPECTED_PATHS))
  })

  it('全树无 splat 段,404 由 rootRoute.notFoundComponent 渲染 NotFound 页面', () => {
    expect(flat.some((p) => p === '$' || p.endsWith('/$'))).toBe(false)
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
