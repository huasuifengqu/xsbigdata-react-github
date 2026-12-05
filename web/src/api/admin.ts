import type {
  DeviceInfoCollectArea,
  DeviceInfoConfig,
  MachineryConfig,
  MachineryViewUrl,
} from '@shared/api/contracts/guards/devices.guards'
import type {
  FarmlandConfigSaveResult,
  FarmlandConfigView,
  MapNodeRow,
  MapPointRow,
} from '@shared/api/contracts/guards/screen.guards'
import type { BaseItemRow } from '@shared/api/contracts/guards/archives.guards'
import type {
  AuditRow,
  ExternalSettings,
  MapSettings,
  NoticeItem,
  PasswordPolicySettings,
  ProxyProbeResult,
  RoleRow,
  UserRow,
} from '@shared/api/contracts/guards/system.guards'
import { withSignal } from '@shared/api/http'
import { idempotencyKeyHeaders as withIdempotencyKey } from '@shared/api/idempotencyKey'
import { withGuard } from '@shared/api/schemas-loader'
import type { MenuNode, PagedResult } from '@shared/api/types'
import { http } from '../app/http'

/**
 * 系统管理域 API(用户/角色/菜单授权/审计日志/系统设置/贴图标定)。
 * 行类型全部来自生成契约(R1-4 行类型退役),别名保历史名;
 * FarmlandConfig 由生成契约 FarmlandConfigView 派生:bounds 收窄为四元组(页面/贴图换算按元组消费)。
 * GET 读路径载荷经 withGuard 过对应域生成守卫(跨域端点各归其域,装载见 @shared/api/schemas-loader);
 * 写路径生成器只发读闭包守卫,直通豁免。
 */

export type {
  AuditRow,
  ExternalSettings,
  MapSettings,
  NoticeItem,
  RoleRow,
  UserRow,
} from '@shared/api/contracts/guards/system.guards'

/** 第三方平台凭据(machinery/device-info 共用)= 生成契约 MachineryConfig,别名保历史名。 */
export type PlatformConfig = MachineryConfig

/** 贴图标定配置(GET /api/industry-screen/farmland-config)= 生成契约 FarmlandConfigView;
 * bounds 在契约里是可变长数值数组,消费侧按四元组语义派生为元组(长度校验在 toFarmlandConfig)。 */
export type FarmlandConfig = Omit<FarmlandConfigView, 'bounds'> & {
  bounds: [number, number, number, number] | null
}

/** 生成契约 → 页面口径:仅长度恰为 4 的 bounds 视为有效四元组,其余按未配置(null)。 */
export function toFarmlandConfig(view: FarmlandConfigView | null): FarmlandConfig | null {
  if (!view) return null
  const b = view.bounds
  return {
    ...view,
    bounds: b && b.length === 4 ? [b[0]!, b[1]!, b[2]!, b[3]!] : null,
  }
}

/** 贴图标定锚点:通讯节点(GET /api/industry-screen/map-nodes)= 生成契约 MapNodeRow。 */
export type MapNode = MapNodeRow

/** 贴图标定锚点:地图打点(GET /api/industry-screen/map-points)= 生成契约 MapPointRow。 */
export type MapPoint = MapPointRow

/** 用户新增/编辑请求视图(对账见 ./request-align;EOPT 下可选项显式 | undefined)。 */
export interface UserAddBody {
  username: string
  displayName: string
  password: string
  remark: string
}

export interface UserEditBody {
  displayName: string
  state: boolean
  remark: string
}

/** 平台代理配置保存(农机/农联网两处同形,分别对账 SaveMachineryConfig/NonglianwangConfigRequest)。 */
export interface MachinerySaveBody {
  baseUrl: string | null
  username: string | null
  password?: string | undefined
}

export const adminApi = {
  users: {
    list: (q: { page: number; pageSize: number; keyword?: string }, signal?: AbortSignal) => {
      // §2.7 审查修复:查询串 URLSearchParams 构造,keyword 维持"始终出现(可为空)"原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      return withGuard(
        http.get<never, PagedResult<UserRow>>(`/api/users?${sp}`, withSignal(signal)),
        'system',
        '/api/users',
        'PagedResultOfUserRow',
        (g) => g.isUsersData,
      )
    },
    add: (body: UserAddBody, idempotencyKey?: string) =>
      http.post<never, number | null>('/api/users', body, withIdempotencyKey(idempotencyKey)),
    edit: (id: number, body: UserEditBody) => http.put<never, null>(`/api/users/${id}`, body),
    remove: (id: number) => http.delete<never, null>(`/api/users/${id}`),
    resetPassword: (id: number, password: string) =>
      http.put<never, null>(`/api/users/${id}/password`, { password }),
    assignRoles: (id: number, roleIds: number[]) =>
      http.put<never, null>(`/api/users/${id}/roles`, { roleIds }),
    baseIds: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, number[] | null>(`/api/users/${id}/bases`, withSignal(signal)),
        'system',
        '/api/users/{id}/bases',
        'number[]',
        (g) => g.isUsersByIdBasesData,
      ),
    assignBases: (id: number, baseIds: number[]) =>
      http.put<never, null>(`/api/users/${id}/bases`, { baseIds }),
  },
  roles: {
    list: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, RoleRow[] | null>('/api/roles', withSignal(signal)),
        'system',
        '/api/roles',
        'RoleRow[]',
        (g) => g.isRolesData,
      ),
    add: (body: { name: string; remark: string; state: boolean; dataScopeAll: boolean }) =>
      http.post<never, number | null>('/api/roles', body),
    edit: (
      id: number,
      body: { name: string; remark: string; state: boolean; dataScopeAll: boolean },
    ) => http.put<never, null>(`/api/roles/${id}`, body),
    remove: (id: number) => http.delete<never, null>(`/api/roles/${id}`),
    menuIds: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, number[] | null>(`/api/roles/${id}/menus`, withSignal(signal)),
        'system',
        '/api/roles/{id}/menus',
        'number[]',
        (g) => g.isRolesByIdMenusData,
      ),
    assignMenus: (id: number, menuIds: number[]) =>
      http.put<never, null>(`/api/roles/${id}/menus`, { menuIds }),
  },
  menus: {
    tree: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, MenuNode[] | null>('/api/menus', withSignal(signal)),
        'system',
        '/api/menus',
        'MenuNode[]',
        (g) => g.isMenusData,
      ),
  },
  bases: {
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, BaseItemRow[] | null>('/api/bases/items', withSignal(signal)),
        'archives',
        '/api/bases/items',
        'BaseItemRow[]',
        (g) => g.isBasesItemsData,
      ),
  },
  auditLogs: {
    list: (
      q: {
        page: number
        pageSize: number
        eventType?: string
        keyword?: string
        start?: string
        end?: string
      },
      signal?: AbortSignal,
    ) => {
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        eventType: q.eventType ?? '',
        keyword: q.keyword ?? '',
      })
      if (q.start) sp.set('start', q.start)
      if (q.end) sp.set('end', q.end)
      return withGuard(
        http.get<never, PagedResult<AuditRow>>(`/api/audit-logs?${sp}`, withSignal(signal)),
        'system',
        '/api/audit-logs',
        'PagedResultOfAuditRow',
        (g) => g.isAuditLogsData,
      )
    },
  },
  settings: {
    map: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, MapSettings | null>('/api/settings/map', withSignal(signal)),
          'system',
          '/api/settings/map',
          'MapSettings',
          (g) => g.isSettingsMapData,
        ),
    },
    external: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, Partial<ExternalSettings> | null>(
            '/api/settings/external',
            withSignal(signal),
          ),
          'system',
          '/api/settings/external',
          'ExternalSettings',
          (g) => g.isSettingsExternalData,
        ),
      save: (body: ExternalSettings) => http.put<never, null>('/api/settings/external', body),
      probe: (service: string, signal?: AbortSignal) =>
        withGuard(
          http.get<never, ProxyProbeResult | null>(
            `/api/settings/proxy/${service}/probe`,
            withSignal(signal),
          ),
          'system',
          '/api/settings/proxy/{service}/probe',
          'ProxyProbeResult',
          (g) => g.isSettingsProxyByServiceProbeData,
        ),
    },
    /** 口令策略配置(密码方案批次 4):自定义违禁词原文回显/全量保存,systemSetting:manage。 */
    passwordPolicy: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, PasswordPolicySettings | null>(
            '/api/settings/password-policy',
            withSignal(signal),
          ),
          'system',
          '/api/settings/password-policy',
          'PasswordPolicySettings',
          (g) => g.isSettingsPasswordPolicyData,
        ),
      // 空串归一为 null = 清空恢复默认词表(服务端空值删行语义)
      save: (body: PasswordPolicySettings) =>
        http.put<never, null>('/api/settings/password-policy', body),
    },
    /** 园区公告(轻量版):读对全体登录用户开放,写需 systemSetting:manage;整表覆盖保存。 */
    notices: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, NoticeItem[] | null>('/api/settings/notices', withSignal(signal)),
          'system',
          '/api/settings/notices',
          'NoticeItem',
          (g) => g.isSettingsNoticesData,
        ),
      save: (items: NoticeItem[]) => http.put<never, null>('/api/settings/notices', { items }),
    },
  },
  machinery: {
    config: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, PlatformConfig | null>('/api/machinery/config', withSignal(signal)),
          'devices',
          '/api/machinery/config',
          'MachineryConfig',
          (g) => g.isMachineryConfigData,
        ),
      save: (body: MachinerySaveBody) => http.put<never, null>('/api/machinery/config', body),
      viewUrl: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, MachineryViewUrl | null>('/api/machinery/view-url', withSignal(signal)),
          'devices',
          '/api/machinery/view-url',
          'MachineryViewUrl',
          (g) => g.isMachineryViewUrlData,
        ),
    },
  },
  deviceInfo: {
    config: {
      get: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, DeviceInfoConfig | null>('/api/device-info/config', withSignal(signal)),
          'devices',
          '/api/device-info/config',
          'DeviceInfoConfig',
          (g) => g.isDeviceInfoConfigData,
        ),
      save: (body: MachinerySaveBody) => http.put<never, null>('/api/device-info/config', body),
      collectPoints: (signal?: AbortSignal) =>
        withGuard(
          http.get<never, DeviceInfoCollectArea[] | null>(
            '/api/device-info/collect-points',
            withSignal(signal),
          ),
          'devices',
          '/api/device-info/collect-points',
          'DeviceInfoCollectArea[]',
          (g) => g.isDeviceInfoCollectPointsData,
        ),
    },
  },
  industryScreen: {
    farmlandConfig: {
      get: (industry: string, signal?: AbortSignal) =>
        withGuard(
          http.get<never, FarmlandConfigView | null>(
            `/api/industry-screen/farmland-config?industry=${encodeURIComponent(industry)}`,
            withSignal(signal),
          ),
          'screen',
          '/api/industry-screen/farmland-config',
          'FarmlandConfigView',
          (g) => g.isIndustryScreenFarmlandConfigData,
        ).then(toFarmlandConfig),
      save: (body: { industry: string; bounds: [number, number, number, number] }) =>
        http.put<never, FarmlandConfigSaveResult | null>(
          '/api/industry-screen/farmland-config',
          body,
        ),
    },
    mapNodes: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, MapNode[] | null>(
          `/api/industry-screen/map-nodes?industry=${encodeURIComponent(industry)}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/map-nodes',
        'MapNodeRow[]',
        (g) => g.isIndustryScreenMapNodesData,
      ),
    mapPoints: (industry: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, MapPoint[] | null>(
          `/api/industry-screen/map-points?industry=${encodeURIComponent(industry)}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/map-points',
        'MapPointRow[]',
        (g) => g.isIndustryScreenMapPointsData,
      ),
  },
}

/** 审计事件类型选项(与后端 AuditService 写入的字面量一致)。 */
export const AUDIT_EVENT_TYPES = [
  '系统登录',
  '用户管理',
  '角色管理',
  '菜单管理',
  '权限管理',
] as const

/** 贴图标定产业白名单(单点在 @shared/domain/industries)。 */
export { INDUSTRY_NAMES as FARMLAND_INDUSTRIES } from '@shared/domain/industries'
