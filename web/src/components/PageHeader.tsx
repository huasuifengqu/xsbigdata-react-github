import type { NavItem } from '@shared/api/types'
import { useLocation } from '@tanstack/react-router'
import { Breadcrumb, Flex, Typography } from 'antd'
import { useMemo } from 'react'
import { useAuthStore } from '../stores/auth'

/**
 * 页面标题区:面包屑(菜单树父目录链)+ 当前页标题。
 * 标题链由 navItems 按 pathname 折算,与侧栏选中态同源;未命中菜单的路由(详情/大屏等)不渲染,
 * 免得出现与菜单不一致的标题。
 */

/** 沿菜单树找当前 pathname 的标题链(父目录 → 页面);未命中返回 null。 */
function findTrail(
  items: readonly NavItem[],
  pathname: string,
  parents: readonly NavItem[] = [],
): readonly NavItem[] | null {
  for (const item of items) {
    if (item.path) {
      if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
        return [...parents, item]
      }
    } else {
      const found = findTrail(item.children, pathname, [...parents, item])
      if (found) return found
    }
  }
  return null
}

export function PageHeader() {
  const navItems = useAuthStore((s) => s.navItems)
  const { pathname } = useLocation()
  const trail = useMemo(() => findTrail(navItems, pathname), [navItems, pathname])
  if (!trail) return null

  const current = trail[trail.length - 1]!
  return (
    <Flex vertical gap={4} style={{ marginBottom: 12 }}>
      {trail.length > 1 && <Breadcrumb items={trail.map((t) => ({ title: t.title }))} />}
      <Typography.Title level={4} style={{ margin: 0 }}>
        {current.title}
      </Typography.Title>
    </Flex>
  )
}
