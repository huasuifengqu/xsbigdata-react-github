import { toNavItems, type MeInfo, type NavItem, type ReadonlyMenuNode } from '@shared/api/types'
import { create } from 'zustand'

/**
 * 登录态唯一来源(纯状态,R4-1):me 只存内存(不落 localStorage,安全取舍),整页刷新后经
 * probe 重拉。登录/登出/初始化/切基地的 IO 编排归 web/src/hooks/useAuthActions——store 内
 * 零 api import、零 window.location,分层由守卫脚本钉死。
 * 静态路由模式下菜单不再驱动路由注册,只负责侧栏渲染与默认落地页。
 */

/** 系统管理类页面组件标识前缀:无基地归属用户(businessBlocked)仅保留此类页面。 */
const SYSTEM_MENU_COMPONENT_PREFIX = 'system/'

/** 菜单收缩:非全域且无基地关联时,仅保留组件标识以 system/ 开头的页面(系统管理不依赖基地归属)。 */
function shrinkForScope(menus: readonly ReadonlyMenuNode[]): readonly ReadonlyMenuNode[] {
  return menus
    .filter((m) => m.state && m.visible && m.menuType !== 'Button')
    .map((m): ReadonlyMenuNode | null => {
      const children = shrinkForScope(m.children)
      if (m.menuType === 'Page') {
        return m.component?.startsWith(SYSTEM_MENU_COMPONENT_PREFIX) ? { ...m, children } : null
      }
      return m.menuType === 'Directory' && children.length > 0 ? { ...m, children } : null
    })
    .filter((m) => m !== null)
}

type SessionSnapshot = {
  readonly user: Readonly<Omit<MeInfo['user'], 'roles'>> & {
    readonly roles: Readonly<MeInfo['user']['roles']>
  }
  readonly permissions: Readonly<MeInfo['permissions']>
  readonly menus: readonly ReadonlyMenuNode[]
  readonly scope: Readonly<Omit<MeInfo['scope'], 'bases'>> & {
    readonly bases: readonly Readonly<MeInfo['scope']['bases'][number]>[]
  }
}

function derive(me: SessionSnapshot | null) {
  const businessBlocked = !!me && !me.scope.scopeAll && me.scope.bases.length === 0
  const menus = businessBlocked ? shrinkForScope(me.menus) : (me?.menus ?? [])
  return { businessBlocked, navItems: toNavItems(menus) }
}

interface AuthState {
  readonly me: SessionSnapshot | null
  /** 启动探测是否完成(false = 探测中,守卫渲染空白等待)。 */
  readonly loaded: boolean
  /** 非全域且无任何基地关联:业务菜单收缩(改造计划决策 2)。 */
  readonly businessBlocked: boolean
  /** 侧栏导航树(菜单收缩后折算;未登录为空数组)。 */
  readonly navItems: readonly NavItem[]
  /** 会话写入口(useAuthActions 的 IO 编排落点):me=null 即未登录态且探测完成。 */
  setSession: (me: MeInfo | null) => void
  hasPermission: (code: string) => boolean
}

export const useAuthStore = create<AuthState>((set, get) => ({
  me: null,
  loaded: false,
  businessBlocked: false,
  navItems: [],

  setSession: (me) => {
    // 会话响应由调用方持有，提交时复制一次，使派生菜单与同一份快照一致。
    const snapshot = me === null ? null : structuredClone(me)
    set({ me: snapshot, loaded: true, ...derive(snapshot) })
  },

  hasPermission: (code) => get().me?.permissions.includes(code) ?? false,
}))
