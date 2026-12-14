/**
 * 全仓 react-query 查询键的单一出处(R2-1):每域一组键工厂,查询与失效只能经这里出键。
 * 落在 shared 的理由:web 与 portal 是两个独立 QueryClient 池(双 SPA 形态),但**键的
 * 口径与层级必须单点维护**——门户域两端同键(portal/portal-admin),失效范围才可读、
 * 缓存语义才一致。queryFn 的接线(各自端 api 函数)由各端页面在 useQuery/usePagedQuery
 * 调用点就地挂接——shared 只单点维护键,不反向拉业务源码。
 *
 * 键的层级约定(TanStack Query 键管理范式):
 * - `xxxKeys.all` 是域根片段,整域失效用它(usePagedQuery 的 queryKey 入参也接它);
 * - `xxxKeys.lists()` 是列表族片段,前缀失效覆盖该族全部筛选/分页变体;
 * - `xxxKeys.list(q)` / `xxxKeys.detail(id)` 是完整键,查询与精确失效用它。
 * 形状与收敛前的字符串字面量逐一等同(迁移判据:缓存键零漂移),改形状 = 显式变更缓存语义。
 */

// ---------------------------------------------------------------------------
// 门户(用户侧):web 与 portal 双端同键
// ---------------------------------------------------------------------------

export const portalKeys = {
  all: ['portal'] as const,
  profile: () => [...portalKeys.all, 'profile'] as const,
  /** 门户口令策略文案(密码方案批次 5,匿名端点):portal 侧 PasswordPolicyHint 挂载即查,
   * 失败落回退常量。与 web 管理端的 authKeys.passwordPolicy 分键——两端点不同
   * (/api/portal/auth/password-policy vs /api/auth/password-policy),键语义不混用。 */
  passwordPolicy: () => [...portalKeys.all, 'password-policy'] as const,
  categories: () => [...portalKeys.all, 'categories'] as const,
  /** 站点合规信息(ICP/公安备案号):公开端点,登录页/门户页脚两端同键。 */
  siteInfo: () => [...portalKeys.all, 'site-info'] as const,
  stats: () => [...portalKeys.all, 'stats'] as const,
  /** 文章列表族(slug = 频道):pageSize 入键——首页精选(8 条)与栏目列表(15 条)同页码不同页大,少该维度会缓存互染。 */
  articles: {
    all: ['portal', 'articles'] as const,
    list: (slug: string, page: number, pageSize: number) =>
      [...portalKeys.articles.all, slug, page, pageSize] as const,
  },
  article: (id: number) => ['portal', 'article', id] as const,
  /** 供需族:首页精选 / 公开列表(带分类分页)/ 详情,失效打在 supply.all 上全覆盖。 */
  supply: {
    all: ['portal', 'supply'] as const,
    home: () => ['portal', 'supply', 'home'] as const,
    list: (category: string | null, page: number) => ['portal', 'supply', category, page] as const,
    detail: (id: number) => ['portal', 'supply', id] as const,
  },
  /** 我的供需:列表族(list,页码变体)与详情族(detail),整族失效打 mySupply.all。 */
  mySupply: {
    all: ['portal', 'my-supply'] as const,
    list: (page: number) => ['portal', 'my-supply', 'list', page] as const,
    detail: (id: number | undefined) => ['portal', 'my-supply', 'detail', id] as const,
  },
  projects: {
    all: ['portal', 'projects'] as const,
    home: (scope: 'active' | 'all') =>
      scope === 'active'
        ? (['portal', 'projects', 'home-active'] as const)
        : (['portal', 'projects', 'home-all'] as const),
    list: (page: number) => ['portal', 'projects', page] as const,
  },
  project: (id: number) => ['portal', 'project', id] as const,
  myApplies: {
    all: ['portal', 'my-applies'] as const,
    list: (page: number) => ['portal', 'my-applies', page] as const,
  },
  myAcceptances: () => ['portal', 'my-acceptances'] as const,
  myMessages: () => ['portal', 'my-messages'] as const,
  expertThreads: () => ['portal', 'expert-threads'] as const,
  expertThread: (userId: number | null) => ['portal', 'expert-thread', userId] as const,
}

// ---------------------------------------------------------------------------
// 门户管理侧(web 审核页;键口径与门户用户侧同源)
// ---------------------------------------------------------------------------

export const portalAdminKeys = {
  all: ['portal-admin'] as const,
  users: () => ['portal-admin', 'users'] as const,
  supply: () => ['portal-admin', 'supply'] as const,
  applies: () => ['portal-admin', 'applies'] as const,
  /** 已通过申报的下拉选项(验收创建用)。 */
  applyApprovedOptions: () => ['portal-admin', 'applies', 'approved-options'] as const,
  publicities: () => ['portal-admin', 'publicities'] as const,
  publicity: (id: number | undefined) => ['portal-admin', 'publicities', id] as const,
  acceptances: () => ['portal-admin', 'acceptances'] as const,
  messageThreads: (unreadOnly?: boolean) =>
    unreadOnly === undefined
      ? (['portal-admin', 'messages', 'threads'] as const)
      : (['portal-admin', 'messages', 'threads', unreadOnly] as const),
  messages: (userId: number | undefined) => ['portal-admin', 'messages', userId] as const,
}

// ---------------------------------------------------------------------------
// 大屏(web screen 域): IndustryScreen/IndustryDetailScreen/DeviceInfoScreen/PowerScreen
// ---------------------------------------------------------------------------

export const screenKeys = {
  localDevice: (part: string, id?: number, period?: string) =>
    ['screen', 'local-device', part, id, period] as const,
  all: ['screen'] as const,
  latestYear: () => ['screen', 'latest-year'] as const,
  overview: () => ['screen', 'overview'] as const,
  variety: (industry: string) => ['screen', 'variety', industry] as const,
  forecast: (industry: string) => ['screen', 'yield-forecast', industry] as const,
  regionAreas: (id?: number) => ['screen', 'industry-areas', id] as const,
  industryYield: (industry: string) => ['screen', 'industry-yield', industry] as const,
  nodes: (industry: string) => ['screen', 'nodes', industry] as const,
  points: (industry: string) => ['screen', 'points', industry] as const,
  ctrl: (industry: string) => ['screen', 'ctrl', industry] as const,
  deviceStatus: (industry: string) => ['screen', 'device-status', industry] as const,
  valve: (deviceId: number) => ['screen', 'valve', deviceId] as const,
  valveCommands: (deviceId: number) => ['screen', 'valve', deviceId, 'commands'] as const,
  /** 监控中心与产业大屏共用后端默认历史窗口。 */
  sensorHistory: (sensorId: number) => ['screen', 'sensor-history', sensorId] as const,
  alarmMonthly: (industry: string) => ['screen', 'alarm-monthly', industry] as const,
  collectPoints: () => ['screen', 'collect-points'] as const,
  environment: () => ['screen', 'environment'] as const,
  soilMonthly: () => ['screen', 'soil-monthly'] as const,
  weather: () => ['screen', 'weather'] as const,
  powerAlarms: () => ['screen', 'power-alarms'] as const,
  machineryViewUrl: () => ['screen', 'machinery-view-url'] as const,
  farmlandBlocks: (industry: string, url?: string | null) =>
    ['screen', 'farmland-blocks', industry, url] as const,
  farmlandConfig: (industry: string) => ['screen', 'farmland-config', industry] as const,
  /** 设备信息大屏族(状态/实时/历史/告警按 deviceId 变体,整族失效打 deviceInfo.all)。 */
  deviceInfo: {
    all: ['screen', 'device-info'] as const,
    status: (deviceId: string) => ['screen', 'device-info', 'status', deviceId] as const,
    realtime: (deviceId: string) => ['screen', 'device-info', 'realtime', deviceId] as const,
    history: (deviceId: string) => ['screen', 'device-info', 'history', deviceId] as const,
    warnings: (deviceId: string) => ['screen', 'device-info', 'warnings', deviceId] as const,
  },
}

// ---------------------------------------------------------------------------
// 工作台(web wb 域)
// ---------------------------------------------------------------------------

export const wbKeys = {
  all: ['wb'] as const,
  area: () => ['wb', 'area'] as const,
  rank: () => ['wb', 'rank'] as const,
  yield: (industry: string) => ['wb', 'yield', industry] as const,
  deviceStatus: () => ['wb', 'device-status'] as const,
  nodes: (baseId: number | null, maxAgeHours: number) =>
    ['wb', 'nodes', baseId, maxAgeHours] as const,
  cameras: () => ['wb', 'cameras'] as const,
  plants: () => ['wb', 'plants'] as const,
  alerts: () => ['wb', 'alerts'] as const,
  alarmMonthly: () => ['wb', 'alarm-monthly'] as const,
}

// ---------------------------------------------------------------------------
// 普查(web census 域)
// ---------------------------------------------------------------------------

export const censusKeys = {
  all: ['census'] as const,
  geographies: () => ['census', 'geographies'] as const,
  geographyTree: () => ['census', 'geographies', 'tree'] as const,
  plants: () => ['census', 'plants'] as const,
  categories: () => ['census', 'categories'] as const,
  plantItems: () => ['census', 'plants', 'items'] as const,
  varietySurveys: () => ['census', 'variety-surveys'] as const,
  entities: () => ['census', 'entities'] as const,
  /** 统计表单域(annual-stats/industrial-areas/land-proportions/output-rankings 四键共用形状)。 */
  statTable: (key: string) => ['census', key] as const,
}

// ---------------------------------------------------------------------------
// 监控中心(web monitor 域)
// ---------------------------------------------------------------------------

export const monitorKeys = {
  all: ['monitor'] as const,
  nodes: () => ['monitor', 'nodes'] as const,
  cameras: () => ['monitor', 'cameras'] as const,
  ctrl: () => ['monitor', 'ctrl'] as const,
}

// ---------------------------------------------------------------------------
// 长尾域根:键形单一的域只给根常量(分页参数经 usePagedQuery 追加,详见其签名)
// ---------------------------------------------------------------------------

export const alertEventKeys = {
  all: ['alert-events'] as const,
  unreadCount: () => ['alert-events', 'unread-count'] as const,
}
export const auditLogKeys = { all: ['audit-logs'] as const }
export const authKeys = {
  setupState: () => ['auth', 'setup-state'] as const,
  /** 两步验证启用状态(TwoFactorDialog 打开即查;绑定/关闭成功后同键作废回刷)。 */
  twoFactorStatus: () => ['auth', '2fa-status'] as const,
  /** 口令策略文案(密码方案批次 4,匿名端点):PasswordPolicyHint 挂载即查,失败落回退常量。 */
  passwordPolicy: () => ['auth', 'password-policy'] as const,
}
export const baseKeys = {
  all: ['bases'] as const,
  items: () => ['bases', 'items'] as const,
}
export const plotKeys = {
  all: ['plots'] as const,
  items: () => ['plots', 'items'] as const,
  itemsByBase: (baseId: number | null | undefined) => ['plots', 'items', baseId] as const,
}
export const menuKeys = { all: ['menus'] as const }
export const roleKeys = {
  all: ['roles'] as const,
  menus: (roleId: number) => ['roles', roleId, 'menus'] as const,
}
export const userKeys = {
  all: ['users'] as const,
  bases: (userId: number) => ['users', userId, 'bases'] as const,
}
export const deviceClassKeys = {
  all: ['device-classes'] as const,
  items: () => ['device-classes', 'items'] as const,
}
export const deviceModelKeys = {
  all: ['device-models'] as const,
  items: (category?: string) => ['device-models', 'items', category ?? ''] as const,
}
export const commKeys = {
  all: ['comms'] as const,
  items: () => ['comms', 'items'] as const,
}
export const dvrKeys = {
  all: ['dvrs'] as const,
  items: () => ['dvrs', 'items'] as const,
}
export const sensorKeys = { all: ['sensors'] as const }
export const cameraKeys = { all: ['cameras'] as const }
export const controllerKeys = { all: ['controllers'] as const }
export const etlKeys = {
  all: ['etl'] as const,
  states: () => ['etl', 'states'] as const,
  runs: () => ['etl', 'runs'] as const,
  summary: () => ['etl', 'summary'] as const,
}
export const quarantineKeys = {
  all: ['quarantine'] as const,
  summary: () => ['quarantine', 'summary'] as const,
}
export const dataQualityKeys = {
  all: ['data-quality'] as const,
  summary: (days: number) => ['data-quality', 'summary', days] as const,
  detail: (metric: string, days: number) =>
    ['data-quality', 'detail', metric, String(days)] as const,
}
export const settingKeys = {
  map: () => ['settings', 'map'] as const,
  external: () => ['settings', 'external'] as const,
  machinery: () => ['settings', 'machinery'] as const,
  deviceInfo: () => ['settings', 'device-info'] as const,
  /** 口令策略配置(密码方案批次 4,自定义违禁词回显/保存,PasswordPolicyCard 用)。 */
  passwordPolicy: () => ['settings', 'password-policy'] as const,
  /** 园区公告(轻量版):工作台公告栏读、系统设置页维护后同键失效回刷。 */
  notices: () => ['settings', 'notices'] as const,
}
