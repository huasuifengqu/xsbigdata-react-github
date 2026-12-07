import type { NavItem } from '@shared/api/types'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Menu } from 'antd'
import type { MenuProps } from 'antd'
import { useMemo } from 'react'
import { menuIcon } from '../layouts/icons'

/**
 * 侧栏菜单树:后端菜单折算的 NavItem 递归渲染为 antd Menu inline 模式:
 * 目录 = 子菜单,页面 = 可选中项,
 * 导航经 onClick navigate。选中态 = 精确 pathname;默认展开 = 挂载时
 * "子树是否包含当前路由"(不经 effect 同步,避免级联重渲染)。
 */

/** 路由段精确匹配:/env/monitor-x 不误判为 /env/monitor 的子路径。 */
function pathContainsCurrent(path: string, pathname: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`)
}

function containsCurrent(item: NavItem, pathname: string): boolean {
  return item.children.some((child) =>
    child.path ? pathContainsCurrent(child.path, pathname) : containsCurrent(child, pathname),
  )
}

function collectOpenKeys(items: readonly NavItem[], pathname: string, into: string[]): void {
  for (const item of items) {
    if (!item.path) {
      if (containsCurrent(item, pathname)) into.push(String(item.key))
      collectOpenKeys(item.children, pathname, into)
    }
  }
}

function toMenuItems(items: readonly NavItem[]): NonNullable<MenuProps['items']> {
  return items.map((item) =>
    item.path
      ? { key: String(item.path), icon: menuIcon(item.icon), label: item.title }
      : {
          key: String(item.key),
          icon: menuIcon(item.icon),
          label: item.title,
          children: toMenuItems(item.children),
        },
  )
}

export function MenuList({ items }: { items: readonly NavItem[] }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const menuItems = useMemo(() => toMenuItems(items), [items])
  // 挂载时折算生效(defaultOpenKeys 挂载后不再响应),导航进入子菜单由 antd Menu 内建展开
  const defaultOpenKeys = useMemo(() => {
    const keys: string[] = []
    collectOpenKeys(items, pathname, keys)
    return keys
  }, [items, pathname])

  return (
    <Menu
      mode="inline"
      items={menuItems}
      selectedKeys={[pathname]}
      defaultOpenKeys={defaultOpenKeys}
      onClick={({ key }) => {
        if (key !== pathname) void navigate({ to: key })
      }}
      style={{ borderInlineEnd: 'none' }}
    />
  )
}
