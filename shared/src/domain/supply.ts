import type { PortalSupplyCategory } from '../api/contracts/enums'
import type { PortalSupplyForm } from '../schema/portal'

/**
 * 供需提交映射单点(R3-3):门户发布/修改表单值 → 写请求体的纯函数,
 * 逐字段搬运自 portal/src/pages/supply/index.tsx SupplyForm 的内联组装(零行为变化)。
 * domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 发布/修改供需写体:对齐生成契约 PortalSupplyPublishRequest 的形状。可选字段补
 * `| undefined` 传参语义(EOPT 裁定同 portal api 层 SupplyPublishBody——显式 undefined
 * 经 JSON 序列化即键缺席,与生成契约的可选档同形)。 */
export interface SupplyPublishBody {
  category: PortalSupplyCategory
  title: string
  content: string
  contactName?: string | undefined
  contactPhone: string
  images?: string | undefined
}

/** 表单值 + 页签分类/图片组 → 发布(POST)/修改(PUT)写请求体。
 * 边界口径:contactName 空串折叠为 undefined(选填省略);images 空数组折叠为 undefined。 */
export function toSupplyBody(
  values: PortalSupplyForm,
  extra: { category: PortalSupplyCategory; images: string[] },
): SupplyPublishBody {
  return {
    category: extra.category,
    title: values.title,
    content: values.content,
    contactName: values.contactName || undefined,
    contactPhone: values.contactPhone,
    images: extra.images.length > 0 ? extra.images.join(',') : undefined,
  }
}
