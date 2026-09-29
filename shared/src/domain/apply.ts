import type { PortalApplyForm } from '../schema/portal'

/**
 * 项目申报提交映射单点(R3-3):申报表单值 + 公示 id + 附件组 → 写请求体的纯函数,
 * 逐字段搬运自 portal/src/pages/project/index.tsx ApplyFormView 的内联组装(零行为变化)。
 * domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 申报提交写体:对齐生成契约 PortalApplyRequest 的形状(可选字段补 `| undefined`
 * 传参语义,EOPT 裁定同 portal api 层同名内联类型)。 */
export interface ApplySubmitBody {
  publicityId: number
  title: string
  digest?: string | undefined
  attachments?: string | undefined
}

/** 表单值 + 公示 id + 附件组 → 申报提交(POST,挂幂等闸)写请求体。
 * 边界口径:digest 空串折叠为 undefined(选填省略);attachments 空数组折叠为 undefined,
 * 非空以逗号串拼接(服务端按逗号拆分的既定契约)。 */
export function toApplyBody(
  values: PortalApplyForm,
  publicityId: number,
  attachments: string[],
): ApplySubmitBody {
  return {
    publicityId,
    title: values.title,
    digest: values.digest || undefined,
    attachments: attachments.length > 0 ? attachments.join(',') : undefined,
  }
}
