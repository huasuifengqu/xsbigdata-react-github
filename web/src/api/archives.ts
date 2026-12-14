import type { BaseItemRow, BaseRow, PlotRow } from '@shared/api/contracts/guards/archives.guards'

import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'

import type { PagedResult } from '@shared/api/types'

import { http } from '../app/http'

import type { FormValues } from '../types/form'

/**
 * 基础档案域(基地/地块)API。
 * 行类型全部来自生成契约(archives.guards),后端改字段本文件编译期即红(R1-4 行类型退役)。
 * GET 读路径载荷经 withGuard 过 archives 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(增删改/启停)生成器只发读闭包守卫,直通豁免。
 */

export type { BaseItemRow, BaseRow, PlotRow } from '@shared/api/contracts/guards/archives.guards'

export type BaseSaveBody = {
  industry?: string
  name: string
  address: string
  contact: string
  phone: string
  briefIntro: string
  sortOrder: number
  memo: string
}

export type PlotSaveBody = {
  baseId: number
  name: string
  usage: string
  acreage: number | null
  centerLng: number | null
  centerLat: number | null
  isMonitor: boolean
  sortOrder: number
  memo: string
}

export const archivesApi = {
  bases: {
    list: (q: { page: number; pageSize: number; keyword?: string }, signal?: AbortSignal) => {
      // §2.7 审查修复:查询串 URLSearchParams 构造,keyword 维持"始终出现(可为空)"原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      return withGuard(
        http.get<never, PagedResult<BaseRow>>(`/api/bases?${sp}`, withSignal(signal)),
        'archives',
        '/api/bases',
        'PagedResultOfBaseRow',
        (g) => g.isBasesData,
      )
    },
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, BaseItemRow[] | null>('/api/bases/items', withSignal(signal)),
        'archives',
        '/api/bases/items',
        'BaseItemRow[]',
        (g) => g.isBasesItemsData,
      ),
    add: (body: FormValues) => http.post<never, number | null>('/api/bases', body),
    edit: (id: number, body: FormValues) => http.put<never, null>(`/api/bases/${id}`, body),
    toggle: (id: number, state: boolean) =>
      http.put<never, null>(`/api/bases/${id}/state`, { state }),
    remove: (id: number) => http.delete<never, null>(`/api/bases/${id}`),
  },
  plots: {
    list: (
      q: { page: number; pageSize: number; keyword?: string; baseId?: number | null },
      signal?: AbortSignal,
    ) => {
      // §2.7 审查修复:查询串 URLSearchParams 收口,baseId 维持"有值才传"守卫式原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      if (q.baseId) sp.set('baseId', String(q.baseId))
      return withGuard(
        http.get<never, PagedResult<PlotRow>>(`/api/plots?${sp}`, withSignal(signal)),
        'archives',
        '/api/plots',
        'PagedResultOfPlotRow',
        (g) => g.isPlotsData,
      )
    },
    add: (body: FormValues) => http.post<never, number | null>('/api/plots', body),
    edit: (id: number, body: FormValues) => http.put<never, null>(`/api/plots/${id}`, body),
    toggle: (id: number, state: boolean) =>
      http.put<never, null>(`/api/plots/${id}/state`, { state }),
    remove: (id: number) => http.delete<never, null>(`/api/plots/${id}`),
  },
}
