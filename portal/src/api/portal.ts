import type { PortalSupplyCategory } from '@shared/api/contracts/enums'
import type { PasswordPolicyDescription } from '@shared/api/contracts/guards/common.guards'
import type {
  ArticleDetailItem,
  ArticleListItem,
  CategoryItem,
  ExpertThreadItem,
  MessageItem,
  MyAcceptanceItem,
  MyApplyItem,
  MySupplyDetail,
  MySupplyItem,
  PortalProfile,
  PortalSessionUser,
  PortalStateResponse,
  PublicityDetailItem,
  PublicityListItem,
  SiteInfo,
  SupplyListItem,
} from '@shared/api/contracts/guards/portal.guards'
import { withSignal } from '@shared/api/http'
import { idempotencyKeyHeaders as withIdempotencyKey } from '@shared/api/idempotencyKey'
import type { PagedResult } from '@shared/api/types'
import { withGuard } from '@shared/api/schemas-loader'
import {
  APPLY_STATUS_META,
  SUPPLY_CATEGORY_LABELS,
  SUPPLY_STATUS_META,
} from '@shared/domain/portal'
import { http } from '../app/http'

/**
 * 门户 API(公开读 /api/portal/* + 登录态 /api/portal/my|expert/*)。
 * 行类型全部来自生成契约(web 审核侧 portalAdmin.ts 与本文件同源,R1-3 门户契约合一);
 * 端内别名( SupplyItem 等历史名)保消费侧零改动。
 * GET 读路径载荷经 withGuard 过 portal 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(register/login/logout/updateProfile/password、供需与申报的发布/改/撤、留言、附件上传)
 * 生成器只发读闭包守卫,直通豁免——含返回载荷的 login/updateProfile(会话用户/资料)。
 * 富文本红线:ArticleDetail/PublicityDetail 的 contentHtml 仅因服务端 PortalHtmlSanitizer
 * 消毒后才允许 dangerouslySetInnerHTML 渲染;用户录入内容一律纯文本换行展示。
 */

// ---- 契约枚举的端内别名(历史名 → 生成枚举;PortalLevel/SupplyStatus/ApplyStatus 等
// 零消费的过渡别名已随 2026-09-29 死代码清理移除) ----
export type SupplyCategory = PortalSupplyCategory

// ---- 展示映射(单点在 @shared/domain/portal,双端同源)一并转出 ----
export { APPLY_STATUS_META, SUPPLY_CATEGORY_LABELS, SUPPLY_STATUS_META }

/**
 * 供需状态文案(门户消费口径,直通字典):字典单点在 @shared/domain/portal 的
 * SUPPLY_STATUS_META,Withdrawn 已统一「已撤回」与申报域用词对齐。
 */
export const supplyStatusLabel = (status: keyof typeof SUPPLY_STATUS_META): string =>
  SUPPLY_STATUS_META[status]?.label ?? status

// ---- 行类型转出(头部已 import,历史消费侧 import 路径不变) ----
export type {
  ArticleDetailItem,
  ArticleListItem,
  CategoryItem,
  ExpertThreadItem,
  MessageItem,
  MyAcceptanceItem,
  MyApplyItem,
  MySupplyDetail,
  MySupplyItem,
  PortalProfile,
  PortalSessionUser,
  PublicityListItem,
  SiteInfo,
  SupplyListItem,
}
export type PortalState = PortalStateResponse
export type SupplyItem = SupplyListItem
export type PublicityDetail = PublicityDetailItem

/** 门户发布/编辑供需的请求体(写体手写,可选参数显式 undefined 传参语义,EOPT 裁定维持)。 */
export interface SupplyPublishBody {
  category: SupplyCategory
  title: string
  content: string
  contactName?: string | undefined
  contactPhone: string
  images?: string | undefined
}

export const portalApi = {
  content: {
    /** 站点合规信息(ICP/公安备案号):匿名可达,页脚与登录页消费;空串 = 该项未备案,前端不渲染。 */
    siteInfo: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, SiteInfo | null>('/api/portal/site-info', withSignal(signal)),
        'portal',
        '/api/portal/site-info',
        'SiteInfo',
        (g) => g.isPortalSiteInfoData,
      ),
    categories: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, CategoryItem[] | null>('/api/portal/categories', withSignal(signal)),
        'portal',
        '/api/portal/categories',
        'CategoryItem[]',
        (g) => g.isPortalCategoriesData,
      ),
    articles: (q: { category?: string; page: number; pageSize: number }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.category) sp.set('category', q.category)
      return withGuard(
        http.get<never, PagedResult<ArticleListItem>>(
          `/api/portal/articles?${sp}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/articles',
        'PagedResultOfArticleListItem',
        (g) => g.isPortalArticlesData,
      )
    },
    article: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, ArticleDetailItem | null>(`/api/portal/articles/${id}`, withSignal(signal)),
        'portal',
        '/api/portal/articles/{id}',
        'ArticleDetailItem',
        (g) => g.isPortalArticlesByIdData,
      ),
    statistics: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, Record<string, number> | null>(
          '/api/portal/statistics/summary',
          withSignal(signal),
        ),
        'portal',
        '/api/portal/statistics/summary',
        '{ [key: string]: number }',
        (g) => g.isPortalStatisticsSummaryData,
      ),
  },
  auth: {
    /** 兼作 CSRF 防伪令牌签发(写 XSRF-REQUEST cookie),登录/注册前调用。
     * ALTCHA 挑战端点(裸 JSON)由 altcha-widget 直连,不经本 API 层。 */
    state: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PortalState | null>('/api/portal/auth/state', withSignal(signal)),
        'portal',
        '/api/portal/auth/state',
        'PortalStateResponse',
        (g) => g.isPortalAuthStateData,
      ),
    register: (body: Record<string, string | undefined>) =>
      http.post<never, null>('/api/portal/auth/register', body),
    login: (body: { loginName: string; password: string; altcha: string }) =>
      http.post<never, PortalSessionUser | null>('/api/portal/auth/login', body),
    logout: () => http.post<never, null>('/api/portal/auth/logout'),
    profile: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PortalProfile | null>('/api/portal/auth/me', withSignal(signal)),
        'portal',
        '/api/portal/auth/me',
        'PortalProfile',
        (g) => g.isPortalAuthMeData,
      ),
    /** 口令策略文案(密码方案批次 5):匿名可达——注册页在登录前也要提示;
     * 拉取失败由 PasswordPolicyHint 落回退常量,不在 API 层兜底。 */
    passwordPolicy: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PasswordPolicyDescription | null>(
          '/api/portal/auth/password-policy',
          withSignal(signal),
        ),
        'portal',
        '/api/portal/auth/password-policy',
        'PasswordPolicyDescription',
        (g) => g.isPortalAuthPasswordPolicyData,
      ),
    // 豁免直通:写路径(PUT)生成器不发守卫,更新结果运行期不核
    updateProfile: (body: Record<string, string | undefined>) =>
      http.put<never, PortalProfile | null>('/api/portal/auth/me', body),
    changePassword: (body: { oldPassword: string; newPassword: string }) =>
      http.post<never, null>('/api/portal/auth/password', body),
  },
  supply: {
    list: (q: { page: number; pageSize: number; category?: string }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.category) sp.set('category', q.category)
      return withGuard(
        http.get<never, PagedResult<SupplyItem>>(
          `/api/portal/supply-demands?${sp}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/supply-demands',
        'PagedResultOfSupplyListItem',
        (g) => g.isPortalSupplyDemandsData,
      )
    },
    detail: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, SupplyItem | null>(`/api/portal/supply-demands/${id}`, withSignal(signal)),
        'portal',
        '/api/portal/supply-demands/{id}',
        'SupplyListItem',
        (g) => g.isPortalSupplyDemandsByIdData,
      ),
    // §2.7 审查修复:查询串 URLSearchParams 构造,与同文件 articles/supply 口径对齐
    myList: (q: { page: number; pageSize: number }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      return withGuard(
        http.get<never, PagedResult<MySupplyItem>>(
          `/api/portal/my/supply-demands?${sp}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/my/supply-demands',
        'PagedResultOfMySupplyItem',
        (g) => g.isPortalMySupplyDemandsData,
      )
    },
    myDetail: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, MySupplyDetail | null>(
          `/api/portal/my/supply-demands/${id}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/my/supply-demands/{id}',
        'MySupplyDetail',
        (g) => g.isPortalMySupplyDemandsByIdData,
      ),
    publish: (body: SupplyPublishBody, idempotencyKey?: string) =>
      http.post<never, number | null>(
        '/api/portal/my/supply-demands',
        body,
        withIdempotencyKey(idempotencyKey),
      ),
    update: (id: number, body: SupplyPublishBody) =>
      http.put<never, null>(`/api/portal/my/supply-demands/${id}`, body),
    remove: (id: number) => http.delete<never, null>(`/api/portal/my/supply-demands/${id}`),
    withdraw: (id: number) =>
      http.post<never, null>(`/api/portal/my/supply-demands/${id}/withdraw`),
  },
  attachments: {
    // 豁免直通:写路径(FormData 上传)生成器不发守卫,上传回执 {url} 运行期不核
    image: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return http.post<never, { url: string } | null>('/api/portal/attachments', form)
    },
    document: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return http.post<never, { url: string } | null>('/api/portal/attachments/documents', form)
    },
  },
  projects: {
    // §2.7 审查修复:查询串 URLSearchParams 构造,scope 维持"无条件传(缺省 active)"原形状
    list: (
      q: { page: number; pageSize: number; scope?: 'active' | 'all' },
      signal?: AbortSignal,
    ) => {
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        scope: q.scope ?? 'active',
      })
      return withGuard(
        http.get<never, PagedResult<PublicityListItem>>(
          `/api/portal/projects?${sp}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/projects',
        'PagedResultOfPublicityListItem',
        (g) => g.isPortalProjectsData,
      )
    },
    detail: (id: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, PublicityDetail | null>(`/api/portal/projects/${id}`, withSignal(signal)),
        'portal',
        '/api/portal/projects/{id}',
        'PublicityDetailItem',
        (g) => g.isPortalProjectsByIdData,
      ),
    // §2.7 审查修复:同 myList 口径
    myApplies: (q: { page: number; pageSize: number }, signal?: AbortSignal) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      return withGuard(
        http.get<never, PagedResult<MyApplyItem>>(
          `/api/portal/my/projects/applies?${sp}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/my/projects/applies',
        'PagedResultOfMyApplyItem',
        (g) => g.isPortalMyProjectsAppliesData,
      )
    },
    submit: (
      body: {
        publicityId: number
        title: string
        digest?: string | undefined
        attachments?: string | undefined
      },
      idempotencyKey?: string,
    ) =>
      http.post<never, number | null>(
        '/api/portal/my/projects/applies',
        body,
        withIdempotencyKey(idempotencyKey),
      ),
    withdraw: (id: number) =>
      http.post<never, null>(`/api/portal/my/projects/applies/${id}/withdraw`),
    myAcceptances: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, MyAcceptanceItem[] | null>(
          '/api/portal/my/projects/acceptances',
          withSignal(signal),
        ),
        'portal',
        '/api/portal/my/projects/acceptances',
        'MyAcceptanceItem[]',
        (g) => g.isPortalMyProjectsAcceptancesData,
      ),
  },
  messages: {
    my: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, MessageItem[] | null>('/api/portal/my/messages', withSignal(signal)),
        'portal',
        '/api/portal/my/messages',
        'MessageItem[]',
        (g) => g.isPortalMyMessagesData,
      ),
    send: (content: string, idempotencyKey?: string) =>
      http.post<never, null>(
        '/api/portal/my/messages',
        { content },
        withIdempotencyKey(idempotencyKey),
      ),
    expertThreads: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, ExpertThreadItem[] | null>(
          '/api/portal/expert/messages/threads',
          withSignal(signal),
        ),
        'portal',
        '/api/portal/expert/messages/threads',
        'ExpertThreadItem[]',
        (g) => g.isPortalExpertMessagesThreadsData,
      ),
    expertThread: (userId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, MessageItem[] | null>(
          `/api/portal/expert/messages/${userId}`,
          withSignal(signal),
        ),
        'portal',
        '/api/portal/expert/messages/{userId}',
        'MessageItem[]',
        (g) => g.isPortalExpertMessagesByUserIdData,
      ),
    expertReply: (userId: number, content: string) =>
      http.post<never, null>(`/api/portal/expert/messages/${userId}`, { content }),
  },
}
