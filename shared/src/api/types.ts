/**
 * 管理端认证契约(与后端 Features/Identity 对齐,源项目 web/src/api/types.ts 平移)。
 * 门户契约见各端 api 层(portal 走 /api/portal/*,与管理端不同域)。
 */

/** 菜单类型,与后端 MenuType 一致(枚举以字符串序列化)。 */
export type MenuType = 'Directory' | 'Page' | 'Button'

/** 菜单树节点(后端 MenuNode)。 */
export interface MenuNode {
  id: number
  parentId: number | null
  name: string
  path: string | null
  component: string | null
  menuType: MenuType
  perms: string | null
  icon: string | null
  visible: boolean
  state: boolean
  orderBit: number
  keepAlive: boolean
  children: MenuNode[]
}

/** 可选基地项(MeScope.Bases / 切换器数据源)。 */
export interface MeScopeBase {
  id: number
  name: string
}

/** 按基地数据范围(全域判定 + 可选基地 + 当前基地;null = 全部基地合并视图)。 */
export interface MeScope {
  scopeAll: boolean
  bases: MeScopeBase[]
  currentBaseId: number | null
}

/** 当前用户信息(GET /api/auth/me)。 */
export interface MeInfo {
  user: {
    id: number
    username: string
    displayName: string
    roles: string[]
  }
  permissions: string[]
  menus: MenuNode[]
  scope: MeScope
}

/** 首次运行探测(GET /api/auth/setup-state):required=true 时 bootstrap admin 尚未设置密码。 */
export interface SetupState {
  required: boolean
}

/** 分页载荷(后端 PagedResult<T>)。 */
export interface PagedResult<T> {
  items: T[]
  total: number
}

/**
 * 菜单树 → 侧栏渲染用层级结构:Directory 递归展开取其下可见 Page;
 * 拼接父 path 前缀(父为 /console、子为 workbench → /console/workbench)。
 */
export interface NavItem {
  key: number
  title: string
  icon: string | null
  path: string | null
  children: NavItem[]
}

/** 把后端菜单树折算为侧栏导航树(仅 Directory/Page,隐藏与停用项过滤;businessBlocked 由调用方控制)。 */
export function toNavItems(menus: MenuNode[], parentPath = ''): NavItem[] {
  const items: NavItem[] = []
  for (const menu of menus) {
    if (!menu.state || !menu.visible || menu.menuType === 'Button') continue
    const path = menu.path
      ? menu.path.startsWith('/')
        ? menu.path
        : `${parentPath}/${menu.path}`
      : null
    if (menu.menuType === 'Directory') {
      const children = toNavItems(menu.children, path ?? parentPath)
      if (children.length > 0) {
        items.push({ key: menu.id, title: menu.name, icon: menu.icon, path: null, children })
      }
    } else if (path) {
      items.push({ key: menu.id, title: menu.name, icon: menu.icon, path, children: [] })
    }
  }
  return items
}

/** 第一个可见 Page 的完整路径(登录后的默认落地页);无可见菜单时为 null。 */
export function firstNavPath(items: NavItem[]): string | null {
  for (const item of items) {
    if (item.path) return item.path
    const found = firstNavPath(item.children)
    if (found) return found
  }
  return null
}
