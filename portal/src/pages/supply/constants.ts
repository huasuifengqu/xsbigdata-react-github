import { SUPPLY_CATEGORY_LABELS, type SupplyCategory } from '../../api/portal'

// 供需页面族共享常量(审查修复 M-A1 自 index.tsx 拆出,列表过滤与发布表单共用)

/** 类目页签:标签字典反查成选项序列。 */
export const CATEGORIES = Object.entries(SUPPLY_CATEGORY_LABELS) as [SupplyCategory, string][]

/** 图片上传上限:单张 5MB(前端前置拦截,与表单提示文案一致)。 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
