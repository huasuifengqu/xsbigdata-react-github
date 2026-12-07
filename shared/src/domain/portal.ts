import type {
  PortalProjectItemStatus,
  PortalSupplyCategory,
  PortalSupplyStatus,
} from '../api/contracts/enums'

/**
 * 门户枚举展示映射单点(双端共用):web 审核侧与 portal 用户侧对同一契约枚举给同一文案与色板。
 * 档位类型来自生成契约(@shared/api/contracts/enums)——后端加档时 Record 穷尽映射当场编译报错,
 * 不存在"枚举加了值、中文映射静默缺档"的漂移面。R1-3 门户契约合一产物,原两份手写映射退役。
 */

/** antd Tag/徽标语义色(以字符串字面量表达,不引 UI 库,domain 层零依赖)。 */
export type PortalMetaColor = 'warning' | 'success' | 'error' | 'info'

/** 供需分类中文文案。 */
export const SUPPLY_CATEGORY_LABELS = Object.freeze({
  Land: '土地',
  FarmInput: '农资',
  Product: '产品',
  Logistics: '物流',
  Labor: '人力',
  Machinery: '农机',
  Other: '其他',
} satisfies Record<PortalSupplyCategory, string>)

function badge(label: string, color: PortalMetaColor) {
  return Object.freeze({ label, color })
}

type StatusBadge = ReturnType<typeof badge>

/** 供需状态徽标映射(文案 + 语义色)。 */
export const SUPPLY_STATUS_META = Object.freeze({
  PendingReview: badge('待审核', 'warning'),
  Published: badge('已发布', 'success'),
  Rejected: badge('未通过', 'error'),
  Withdrawn: badge('已撤回', 'info'),
} satisfies Record<PortalSupplyStatus, StatusBadge>)

/** 申报状态徽标映射(文案 + 语义色)。 */
export const APPLY_STATUS_META = Object.freeze({
  Pending: badge('待审核', 'warning'),
  Approved: badge('已通过', 'success'),
  Withdrawn: badge('已撤回', 'info'),
  Rejected: badge('未通过', 'error'),
} satisfies Record<PortalProjectItemStatus, StatusBadge>)
