/**
 * 管理端认证契约(与后端 Features/Identity 对齐)。
 * 手写形状已全部退役:历史名一律改为生成契约别名(与 devices.ts/screen.ts 同一
 * "别名保历史名"范式,re-export 源为生成守卫的 Narrowed 视图)——消费方读路径
 * 与生成 schema 编译期直连,后端契约改名/删字段在此处当场红。
 * 仅存的手写形状是 PagedResult<T>(分页消费视图,泛型):后端响应实际多一个
 * pageSize 字段(PagedResult record 第三参,恒序列化),前端不消费故视图不声明,
 * 形状对账用 RequestAligned 单向语义钉住,见文末 PagedResultContractAligned。
 * 门户契约见各端 api 层(portal 走 /api/portal/*,与管理端不同域)。
 */
import type { MeResponse, SetupStateResponse } from './contracts/guards/auth.guards'
import type { MenuNode } from './contracts/guards/common.guards'
import type { Narrowed } from './contracts/guards/_narrow'
import type { RequestAligned, Schemas } from './request-align'

/** 菜单树节点(后端 MenuNode)= 生成契约 MenuNode,别名保历史名。 */
export type { MenuNode }

/** 当前用户信息(GET /api/auth/me)= 生成契约 MeResponse,别名保历史名。 */
export type MeInfo = MeResponse

/** 首次运行探测(GET /api/auth/setup-state):required=true 时 bootstrap admin 尚未设置密码 = 生成契约 SetupStateResponse,别名保历史名。 */
export type SetupState = SetupStateResponse

/**
 * 分页载荷(后端 PagedResult<T> 的前端消费视图,本文件唯一保留的手写形状)。
 * 后端响应实际还有 pageSize 字段(PagedResult record 三参,恒序列化,见生成
 * PagedResultOfXxx 的三键),前端不消费故不声明;形状对账取 RequestAligned
 * 单向语义——前端每个键(items/total)须在后端在场且档位兼容,后端多出的键
 * 不判(与写路径对账表同语义:服务端新增字段属破坏性变更,由 contracts:check 兜)。
 */
export interface PagedResult<T> {
  items: T[]
  total: number
}

// ---- 分页形状编译期对账(读路径延伸;对账语义与机制源自 request-align.ts) ----

/** 类型级总断言:值必须恰为 true;任一分页形状漂移即约束违反,tsc 在
 * PagedResultContractAligned 声明行当场红。 */
type AssertTrue<T extends true> = T

/** 单格对账:一份生成 PagedResultOfXxx schema 经 Narrowed 投影后,与消费视图
 * PagedResult<T> 逐键过 RequestAligned(单向:items/total 在场且档位兼容)——
 * 对齐 true,漂移(items/total 改名删除、items 变非数组、total 走 string 档)判 0。
 * 失败档必须用 0 而非 never:never 是 bottom 型,[never] extends [true] 恒真,
 * 全表判定时漂移会被吸收(KeyAligned 同此考量,失败档同为 0)。 */
type PagedViewAligned<S> =
  Narrowed<S> extends infer V
    ? V extends { items: readonly (infer T)[]; total: number }
      ? RequestAligned<PagedResult<T>, V>
      : 0
    : 0

/** 全表判定(结构法,同 RequestAligned/KeyAligned 的判式):逐格不能走联合合并
 * (true | never 归并后仍为 true,漂移会被吸收),必须逐格结构比对才显漂。 */
type AllCellsAligned<T> = {
  [K in keyof T]-?: [T[K]] extends [true] ? true : false
} extends { [K in keyof T]-?: true }
  ? true
  : false

/** 全域分页契约对账表:覆盖全部 32 份生成 PagedResultOfXxx schema(按生成器
 * domainOfPath 落域分组);后端任一分页形状漂移,对应格判 never,总断言行当场红。 */
type PagedAligns = {
  // devices(台账七类 + 告警 + 读数)
  alertEvents: PagedViewAligned<Schemas['PagedResultOfAlertEventRow']>
  cameras: PagedViewAligned<Schemas['PagedResultOfCameraRow']>
  comms: PagedViewAligned<Schemas['PagedResultOfCommRow']>
  controllers: PagedViewAligned<Schemas['PagedResultOfControllerRow']>
  dvrs: PagedViewAligned<Schemas['PagedResultOfDvrRow']>
  models: PagedViewAligned<Schemas['PagedResultOfModelRow']>
  readings: PagedViewAligned<Schemas['PagedResultOfReadingRow']>
  sensors: PagedViewAligned<Schemas['PagedResultOfSensorRow']>
  // system(审计 + 用户)
  audits: PagedViewAligned<Schemas['PagedResultOfAuditRow']>
  users: PagedViewAligned<Schemas['PagedResultOfUserRow']>
  // archives(基地 + 地块)
  bases: PagedViewAligned<Schemas['PagedResultOfBaseRow']>
  plots: PagedViewAligned<Schemas['PagedResultOfPlotRow']>
  // census(普查)
  annualStats: PagedViewAligned<Schemas['PagedResultOfAnnualStatRow']>
  censusEntities: PagedViewAligned<Schemas['PagedResultOfCensusEntityRow']>
  industrialAreas: PagedViewAligned<Schemas['PagedResultOfIndustrialAreaRow']>
  landProportions: PagedViewAligned<Schemas['PagedResultOfLandProportionRow']>
  outputRankings: PagedViewAligned<Schemas['PagedResultOfOutputRankingRow']>
  plantItems: PagedViewAligned<Schemas['PagedResultOfPlantItemRow']>
  varietySurveys: PagedViewAligned<Schemas['PagedResultOfVarietySurveyRow']>
  // etl(质检 + 检疫 + 同步)
  qualityDetails: PagedViewAligned<Schemas['PagedResultOfQualityDetailRow']>
  quarantines: PagedViewAligned<Schemas['PagedResultOfQuarantineRow']>
  syncRuns: PagedViewAligned<Schemas['PagedResultOfSyncRunRow']>
  // portal(门户公网)
  articles: PagedViewAligned<Schemas['PagedResultOfArticleListItem']>
  myApplies: PagedViewAligned<Schemas['PagedResultOfMyApplyItem']>
  mySupplies: PagedViewAligned<Schemas['PagedResultOfMySupplyItem']>
  publicityList: PagedViewAligned<Schemas['PagedResultOfPublicityListItem']>
  supplyList: PagedViewAligned<Schemas['PagedResultOfSupplyListItem']>
  // portal-admin(门户管理)
  portalAcceptances: PagedViewAligned<Schemas['PagedResultOfPortalAcceptanceRow']>
  portalAdminSupplies: PagedViewAligned<Schemas['PagedResultOfPortalAdminSupplyRow']>
  portalAdminUsers: PagedViewAligned<Schemas['PagedResultOfPortalAdminUserRow']>
  portalApplies: PagedViewAligned<Schemas['PagedResultOfPortalApplyRow']>
  portalPublicity: PagedViewAligned<Schemas['PagedResultOfPortalPublicityRow']>
}

/** 分页契约总断言:后端改分页形状(items/total 改名删除、档位漂移、items 变非数组)
 * → 对账表漂移格 never → 全表 false → 本声明行约束违反,tsc 当场红。 */
export type PagedResultContractAligned = AssertTrue<AllCellsAligned<PagedAligns>>

/**
 * 菜单树 → 侧栏渲染用层级结构:Directory 递归展开取其下可见 Page;
 * 拼接父 path 前缀(父为 /console、子为 workbench → /console/workbench)。
 */
export interface NavItem {
  readonly key: number
  readonly title: string
  readonly icon: string | null
  readonly path: string | null
  readonly children: readonly NavItem[]
}

export type ReadonlyMenuNode = Readonly<Omit<MenuNode, 'children'>> & {
  readonly children: readonly ReadonlyMenuNode[]
}

/** 把后端菜单树折算为侧栏导航树(仅 Directory/Page,隐藏与停用项过滤;businessBlocked 由调用方控制)。 */
export function toNavItems(
  menus: readonly ReadonlyMenuNode[],
  parentPath = '',
): readonly NavItem[] {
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
export function firstNavPath(items: readonly NavItem[]): string | null {
  for (const item of items) {
    if (item.path) return item.path
    const found = firstNavPath(item.children)
    if (found) return found
  }
  return null
}
