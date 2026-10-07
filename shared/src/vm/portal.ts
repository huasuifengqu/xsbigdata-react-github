import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { PortalSupplyStatus } from '../api/contracts/enums'
import type { SupplyListItem } from '../api/contracts/guards/portal.guards'
import type { PagedResult } from '../api/types'
import { portalKeys } from '../api/queries'
import type { SupplyPublishBody } from '../domain/supply'
import { usePagedQuery } from '../hooks/usePagedQuery'

/**
 * 门户供需域 vm(R5-3/P8-R8-3):取数 hook、动作 mutation 与行操作判据的单点聚合。
 * nkyoa 三边界:
 * 1. 不引 UI 库(守卫脚本钉死)——呈现(卡片 vs 表格、toast 文案)归两端皮层;
 * 2. 只聚合双端语义一致的部分——键工厂(portalKeys)与判据(状态 × 动作矩阵)两端同源,
 *    取数/提交的 IO 依赖由皮层注入(各端传自己的 api 视图),shared 不反向拉业务源码;
 * 3. 返回原生 react-query 结果——usePagedQuery/useMutation 原样透出,不二次包装。
 *
 * 两端口径裁定(以服务端实际约束为准,PortalSupplyEndpoints.cs):
 * - 修改/删除:服务端仅放行 Rejected/Withdrawn(非公开态),门户行按钮判据与服务端一致;
 * - 撤销:服务端 withdraw 无状态前置(任意状态幂等成功),门户 UI 刻意只在
 *   PendingReview/Published 露出——Rejected 行以修改/删除承接,撤销无意义;
 * - 审核:服务端 ReviewSupplyAsync 无状态前置(同态重审幂等),web 审核侧现状即全状态可审,
 *   动作可见性与权限门(PortalSupplyAudit)是"与"关系,权限归皮层 Can 组件。
 * - 状态徽标文案/色板单点在 @shared/domain/portal(R1-3),web 审核侧本地的
 *   Withdrawn='default' 与域表的 'info' 同渲染(info 在 Tag 侧折返 default),差异仅为写法。
 */

/** 状态 × 动作可见性判据(与状态枚举穷尽;后端加档时 Record/比较处编译期即红)。 */
export interface SupplyRowActionVisibility {
  /** 修改重投:仅非公开态(服务端 UpdateAsync 同闸)。 */
  canEdit: boolean
  /** 撤销:PendingReview/Published(服务端无状态闸,门户刻意收窄,见模块头裁定)。 */
  canWithdraw: boolean
  /** 删除:仅非公开态(服务端 DeleteAsync 同闸,物理删除)。 */
  canRemove: boolean
  /** 审核:任意状态(服务端无状态前置;权限门在皮层)。 */
  canReview: boolean
}

/** 行操作可见性判据(纯函数,双端同源):门户"我的供需"行按钮与 web 审核侧行动作共用。 */
export function supplyRowActions(status: PortalSupplyStatus): SupplyRowActionVisibility {
  return {
    canEdit: status === 'Rejected' || status === 'Withdrawn',
    canWithdraw: status === 'PendingReview' || status === 'Published',
    canRemove: status === 'Rejected' || status === 'Withdrawn',
    canReview: true,
  }
}

/** 供需公开列表取数依赖(端注入:portal 用户侧传 portalApi.supply 视图)。 */
export interface SupplyPublicListApi {
  list: (
    q: { page: number; pageSize: number; category?: string },
    signal?: AbortSignal,
  ) => Promise<PagedResult<SupplyListItem> | null>
}

/**
 * 门户供需公开列表(分类页签 + 分页):usePagedQuery 状态机 + portalKeys.supply 工厂,
 * 分类空串 = 全部分支与门户页原内联网线逐字等同。返回原生 usePagedQuery 聚合结果。
 */
export function useSupplyList(api: SupplyPublicListApi, init: { pageSize?: number } = {}) {
  return usePagedQuery<SupplyListItem, { category: string }>({
    queryKey: portalKeys.supply.all,
    initialFilters: { category: '' },
    initialPageSize: init.pageSize ?? 12,
    fetch: (q, signal) =>
      api.list(
        q.category
          ? { page: q.page, pageSize: q.pageSize, category: q.category }
          : { page: q.page, pageSize: q.pageSize },
        signal,
      ),
  })
}

/** 供需行动作依赖(端注入:portal 用户侧传 portalApi.supply 视图;update 供修改重投)。 */
export interface SupplyRowActionsApi {
  publish: (body: SupplyPublishBody, idempotencyKey?: string) => Promise<unknown>
  update?: (id: number, body: SupplyPublishBody) => Promise<unknown>
  withdraw: (id: number) => Promise<unknown>
  remove: (id: number) => Promise<unknown>
}

/**
 * 发布/修改、撤销、删除的动作 mutation:成功即按键工厂整域失效(mySupply + supply;
 * 撤销/删除原门户仅刷 mySupply,公开列表只含 Published、补刷无可见差异,却把
 * "撤销已发布行后公开列表及时收敛"一并钉住)。toast 文案与跳转归皮层(mutate 级回调)。
 */
export function useSupplyRowActions(api: SupplyRowActionsApi) {
  const queryClient = useQueryClient()
  const invalidateSupply = () => {
    void queryClient.invalidateQueries({ queryKey: portalKeys.mySupply.all })
    void queryClient.invalidateQueries({ queryKey: portalKeys.supply.all })
  }
  /**
   * 发布(POST,挂幂等闸)与修改(PUT,天然幂等)一体:带 editId 即修改。
   * update 未注入却携 editId 提交属注入方配置漏项——当场抛语义 Error 进 mutation
   * 错误态(皮层 toast/console 可诊断),不再退化为 undefined 调用的裸 TypeError
   * (M-R6:可选 API + 非空断言的组合把约定压进运行期,这里收口为可诊断失败)。
   */
  const save = useMutation({
    mutationFn: ({
      body,
      key,
      editId,
    }: {
      body: SupplyPublishBody
      key: string
      editId?: number | undefined
    }) => {
      if (editId == null) return api.publish(body, key)
      if (!api.update) throw new Error('此视图未接入修改能力(SupplyRowActionsApi.update 未注入)')
      return api.update(editId, body)
    },
    onSuccess: invalidateSupply,
  })
  const withdraw = useMutation({
    mutationFn: (id: number) => api.withdraw(id),
    onSuccess: invalidateSupply,
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.remove(id),
    onSuccess: invalidateSupply,
  })
  return { save, withdraw, remove }
}
