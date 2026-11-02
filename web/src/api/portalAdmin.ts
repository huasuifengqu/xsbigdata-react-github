import type {
  PortalAcceptanceRow,
  PortalAdminSupplyRow,
  PortalAdminUserRow,
  PortalApplyRow,
  PortalMessageRow,
  PortalPublicityDetail,
  PortalPublicityRow,
  PortalThreadRow,
} from '@shared/api/contracts/guards/portal-admin.guards'

import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'

import { SUPPLY_CATEGORY_LABELS as SUPPLY_CATEGORIES } from '@shared/domain/portal'
import type { PagedResult } from '@shared/api/types'
import { safeAttachmentHref } from '@shared/utils/url'
import { http } from '../app/http'

/**
 * 门户管理域(账号/供需/申报/公示/验收/留言)API。
 * 行类型全部来自生成契约(portal 用户侧 portal.ts 与本文件同源,R1-3 门户契约合一):
 * 后端改字段本文件编译期即红,双份手写行类型与 SUPPLY 状态映射已退役(枚举映射单点在
 * @shared/domain/portal)。
 * GET 读路径载荷经 withGuard 过 portal-admin 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(review/create/edit/toggle/reply)生成器只发读闭包守卫,直通豁免。
 */

/** 附件/图片直出前的协议白名单(实现见 @shared/utils/url,两端共用同一实现)。 */
export { safeAttachmentHref }

export type {
  PortalAcceptanceRow,
  PortalAdminSupplyRow,
  PortalAdminUserRow,
  PortalApplyRow,
  PortalMessageRow,
  PortalPublicityRow,
  PortalThreadRow,
} from '@shared/api/contracts/guards/portal-admin.guards'

/** 公示详情(GET /api/portal-admin/project-publicities/{id})= 生成契约 PortalPublicityDetail。 */
export type { PortalPublicityDetail } from '@shared/api/contracts/guards/portal-admin.guards'

/** 审核请求体(写体手写,可选参数显式 undefined 传参语义,EOPT 裁定维持)。 */
export interface PortalReviewBody {
  approve: boolean
  reason?: string | undefined
}

/** 门户账号审核体(2026-09-28 A1):通过时同时授予专家身份——专家是可读全站咨询
 * 线程的特权身份,唯一授予口在审核动作;仅 users.review 消费,供需/申报审核不带。 */
export interface PortalUserReviewBody extends PortalReviewBody {
  grantExpert?: boolean
}

export const portalAdminApi = {
  users: {
    list: (
      q: { page: number; pageSize: number; status?: string; keyword?: string },
      signal?: AbortSignal,
    ) => {
      // 安全审查 L-21:查询串统一 URLSearchParams 构造(与 etl/devices 同口径),status 等
      // 值不再裸拼;keyword 维持"始终出现(可为空)"、status 维持"为空不出现"的原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      if (q.status) sp.set('status', q.status)
      return withGuard(
        http.get<never, PagedResult<PortalAdminUserRow>>(
          `/api/portal-admin/users?${sp}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/users',
        'PagedResultOfPortalAdminUserRow',
        (g) => g.isPortalAdminUsersData,
      )
    },
    review: (id: number, body: PortalUserReviewBody) =>
      http.post<never, null>(`/api/portal-admin/users/${id}/review`, body),
  },
  supply: {
    list: (q: { page: number; pageSize: number; status?: string }, signal?: AbortSignal) => {
      // 安全审查 L-21:同 users 口径,status 编码后拼入
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.status) sp.set('status', q.status)
      return withGuard(
        http.get<never, PagedResult<PortalAdminSupplyRow>>(
          `/api/portal-admin/supply-demands?${sp}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/supply-demands',
        'PagedResultOfPortalAdminSupplyRow',
        (g) => g.isPortalAdminSupplyDemandsData,
      )
    },
    review: (id: number, body: PortalReviewBody) =>
      http.post<never, null>(`/api/portal-admin/supply-demands/${id}/review`, body),
  },
  applies: {
    list: (q: { page: number; pageSize: number; status?: string }, signal?: AbortSignal) => {
      // 安全审查 L-21:同 users 口径,status 编码后拼入
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.status) sp.set('status', q.status)
      return withGuard(
        http.get<never, PagedResult<PortalApplyRow>>(
          `/api/portal-admin/project-applies?${sp}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/project-applies',
        'PagedResultOfPortalApplyRow',
        (g) => g.isPortalAdminProjectAppliesData,
      )
    },
    review: (id: number, body: PortalReviewBody) =>
      http.post<never, null>(`/api/portal-admin/project-applies/${id}/review`, body),
  },
  publicities: {
    // §2.7 审查修复:查询串 URLSearchParams 构造,与同文件 users/supply 口径对齐
    list: (q: { page: number; pageSize: number }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      return withGuard(
        http.get<never, PagedResult<PortalPublicityRow>>(
          `/api/portal-admin/project-publicities?${sp}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/project-publicities',
        'PagedResultOfPortalPublicityRow',
        (g) => g.isPortalAdminProjectPublicitiesData,
      )
    },
    detail: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, PortalPublicityDetail | null>(
          `/api/portal-admin/project-publicities/${id}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/project-publicities/{id}',
        'PortalPublicityDetail',
        (g) => g.isPortalAdminProjectPublicitiesByIdData,
      ),
    create: (body: Record<string, unknown>) =>
      http.post<never, number | null>('/api/portal-admin/project-publicities', body),
    edit: (id: number, body: Record<string, unknown>) =>
      http.put<never, null>(`/api/portal-admin/project-publicities/${id}`, body),
    toggle: (id: number) =>
      http.post<never, null>(`/api/portal-admin/project-publicities/${id}/toggle`),
  },
  acceptances: {
    // §2.7 审查修复:同 publicities 口径
    list: (q: { page: number; pageSize: number }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      return withGuard(
        http.get<never, PagedResult<PortalAcceptanceRow>>(
          `/api/portal-admin/project-acceptances?${sp}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/project-acceptances',
        'PagedResultOfPortalAcceptanceRow',
        (g) => g.isPortalAdminProjectAcceptancesData,
      )
    },
    create: (body: { applyId: number; digest: string; passed: boolean }) =>
      http.post<never, number | null>('/api/portal-admin/project-acceptances', body),
  },
  messages: {
    threads: (unreadOnly: boolean, signal?: AbortSignal) =>
      withGuard(
        http.get<never, PortalThreadRow[] | null>(
          `/api/portal-admin/messages/threads?${new URLSearchParams({ unreadOnly: String(unreadOnly) })}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/messages/threads',
        'PortalThreadRow[]',
        (g) => g.isPortalAdminMessagesThreadsData,
      ),
    list: (userId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, PortalMessageRow[] | null>(
          `/api/portal-admin/messages/${userId}`,
          withSignal(signal),
        ),
        'portal-admin',
        '/api/portal-admin/messages/{userId}',
        'PortalMessageRow[]',
        (g) => g.isPortalAdminMessagesByUserIdData,
      ),
    reply: (userId: number, content: string) =>
      http.post<never, null>(`/api/portal-admin/messages/${userId}`, { content }),
  },
}

/** 门户供需分类文案(单点在 @shared/domain/portal,随生成枚举穷尽校验)。 */
export { SUPPLY_CATEGORIES }
