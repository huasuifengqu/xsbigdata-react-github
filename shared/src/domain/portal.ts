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
export const SUPPLY_CATEGORY_LABELS: Record<PortalSupplyCategory, string> = {
  Land: '土地',
  FarmInput: '农资',
  Product: '产品',
  Logistics: '物流',
  Labor: '人力',
  Machinery: '农机',
  Other: '其他',
}

/** 供需状态徽标映射(文案 + 语义色)。 */
export const SUPPLY_STATUS_META: Record<
  PortalSupplyStatus,
  { label: string; color: PortalMetaColor }
> = {
  PendingReview: { label: '待审核', color: 'warning' },
  Published: { label: '已发布', color: 'success' },
  Rejected: { label: '未通过', color: 'error' },
  Withdrawn: { label: '已撤销', color: 'info' },
}

/** 申报状态徽标映射(文案 + 语义色)。 */
export const APPLY_STATUS_META: Record<
  PortalProjectItemStatus,
  { label: string; color: PortalMetaColor }
> = {
  Pending: { label: '审核中', color: 'warning' },
  Approved: { label: '已通过', color: 'success' },
  Withdrawn: { label: '已撤回', color: 'info' },
  Rejected: { label: '已驳回', color: 'error' },
}
