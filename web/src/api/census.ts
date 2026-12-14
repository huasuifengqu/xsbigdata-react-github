import { withSignal } from '@shared/api/http'
import type {
  AnnualStatRow,
  CategoryNode,
  CensusEntityRow,
  GeographyNode,
  IndustrialAreaRow,
  LandProportionRow,
  OutputRankingRow,
  PlantItemOptionRow,
  PlantItemRow,
  VarietySurveyRow,
} from '@shared/api/contracts/guards/census.guards'
import type { PagedResult } from '@shared/api/types'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'
import type { FormValues } from '../types/form'

/**
 * 资源普查域(经营主体/品种普查/品种库/地理域/四类统计)API。
 * 地理域/品种库/统计类均为"统一 upsert"(POST 携带 id,id=0 即新增),无独立 PUT。
 * 行类型全部来自生成契约(census.guards),别名保历史名(R1-4 行类型退役)。
 * GET 读路径载荷经 withGuard 过 census 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(统一 upsert/删除)生成器只发读闭包守卫,直通豁免。
 */

/** 经营主体行(GET /api/census/entities)= 生成契约 CensusEntityRow。 */
export type EntityRow = CensusEntityRow
/** 品种普查行(GET /api/census/variety-surveys)= 生成契约 VarietySurveyRow。 */
export type SurveyRow = VarietySurveyRow
/** 品种库行(GET /api/census/plants)= 生成契约 PlantItemRow。 */
export type PlantRow = PlantItemRow
export type { GeographyNode, CategoryNode } from '@shared/api/contracts/guards/census.guards'
/** 年度统计行(GET /api/census/annual-stats)= 生成契约 AnnualStatRow。 */
export type AnnualRow = AnnualStatRow
/** 产业集聚区行(GET /api/census/industrial-areas)= 生成契约 IndustrialAreaRow。 */
export type AreaRow = IndustrialAreaRow
/** 用地占比行(GET /api/census/land-proportions)= 生成契约 LandProportionRow。 */
export type LandRow = LandProportionRow
/** 产值排名行(GET /api/census/output-rankings)= 生成契约 OutputRankingRow。 */
export type RankRow = OutputRankingRow

export const censusApi = {
  entities: {
    list: (
      q: {
        page: number
        pageSize: number
        keyword?: string
        geographyId?: number | null
        industry?: string
        entityType?: string
        state?: boolean
      },
      signal?: AbortSignal,
    ) => {
      // §2.7 审查修复:查询串 URLSearchParams 收口,geographyId/industry 维持"有值才传"守卫式原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      if (q.geographyId) sp.set('geographyId', String(q.geographyId))
      if (q.industry) sp.set('industry', q.industry)
      if (q.entityType) sp.set('entityType', q.entityType)
      if (q.state !== undefined) sp.set('state', String(q.state))
      return withGuard(
        http.get<never, PagedResult<EntityRow>>(`/api/census/entities?${sp}`, withSignal(signal)),
        'census',
        '/api/census/entities',
        'PagedResultOfCensusEntityRow',
        (g) => g.isCensusEntitiesData,
      )
    },
    add: (body: FormValues) => http.post<never, number | null>('/api/census/entities', body),
    edit: (id: number, body: FormValues) =>
      http.put<never, null>(`/api/census/entities/${id}`, body),
    remove: (id: number) => http.delete<never, null>(`/api/census/entities/${id}`),
  },
  surveys: {
    list: (q: { page: number; pageSize: number }, signal?: AbortSignal) =>
      withGuard(
        http.get<never, PagedResult<SurveyRow>>(
          `/api/census/variety-surveys?page=${q.page}&pageSize=${q.pageSize}`,
          withSignal(signal),
        ),
        'census',
        '/api/census/variety-surveys',
        'PagedResultOfVarietySurveyRow',
        (g) => g.isCensusVarietySurveysData,
      ),
    save: (body: FormValues) => http.post<never, null>('/api/census/variety-surveys', body),
    remove: (id: number) => http.delete<never, null>(`/api/census/variety-surveys/${id}`),
  },
  categories: {
    list: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, CategoryNode[]>('/api/census/plants/categories', withSignal(signal)),
        'census',
        '/api/census/plants/categories',
        'CategoryNode[]',
        (g) => g.isCensusPlantsCategoriesData,
      ),
    save: (body: FormValues) => http.post<never, null>('/api/census/plants/categories', body),
    remove: (id: number) => http.delete<never, null>(`/api/census/plants/categories/${id}`),
  },
  plants: {
    list: (q: { page: number; pageSize: number; keyword?: string }, signal?: AbortSignal) => {
      // §2.7 审查修复:同 entities 口径,keyword 维持"始终出现(可为空)"原语义
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      return withGuard(
        http.get<never, PagedResult<PlantRow>>(`/api/census/plants?${sp}`, withSignal(signal)),
        'census',
        '/api/census/plants',
        'PagedResultOfPlantItemRow',
        (g) => g.isCensusPlantsData,
      )
    },
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PlantItemOptionRow[] | null>(
          '/api/census/plants/items',
          withSignal(signal),
        ),
        'census',
        '/api/census/plants/items',
        'PlantItemOptionRow[]',
        (g) => g.isCensusPlantsItemsData,
      ),
    save: (body: FormValues) => http.post<never, null>('/api/census/plants', body),
    remove: (id: number) => http.delete<never, null>(`/api/census/plants/${id}`),
  },
  geographies: {
    tree: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, GeographyNode[] | null>('/api/census/geographies/tree', withSignal(signal)),
        'census',
        '/api/census/geographies/tree',
        'GeographyNode[]',
        (g) => g.isCensusGeographiesTreeData,
      ),
    save: (body: FormValues) => http.post<never, null>('/api/census/geographies', body),
    remove: (id: number) => http.delete<never, null>(`/api/census/geographies/${id}`),
  },
  stats: {
    annual: {
      list: (q: { page: number; pageSize: number }, signal?: AbortSignal) =>
        withGuard(
          http.get<never, PagedResult<AnnualRow>>(
            `/api/census/annual-stats?page=${q.page}&pageSize=${q.pageSize}`,
            withSignal(signal),
          ),
          'census',
          '/api/census/annual-stats',
          'PagedResultOfAnnualStatRow',
          (g) => g.isCensusAnnualStatsData,
        ),
      save: (body: FormValues) => http.post<never, null>('/api/census/annual-stats', body),
      remove: (id: number) => http.delete<never, null>(`/api/census/annual-stats/${id}`),
    },
    areas: {
      list: (q: { page: number; pageSize: number }, signal?: AbortSignal) =>
        withGuard(
          http.get<never, PagedResult<AreaRow>>(
            `/api/census/industrial-areas?page=${q.page}&pageSize=${q.pageSize}`,
            withSignal(signal),
          ),
          'census',
          '/api/census/industrial-areas',
          'PagedResultOfIndustrialAreaRow',
          (g) => g.isCensusIndustrialAreasData,
        ),
      save: (body: FormValues) => http.post<never, null>('/api/census/industrial-areas', body),
      remove: (id: number) => http.delete<never, null>(`/api/census/industrial-areas/${id}`),
    },
    lands: {
      list: (q: { page: number; pageSize: number }, signal?: AbortSignal) =>
        withGuard(
          http.get<never, PagedResult<LandRow>>(
            `/api/census/land-proportions?page=${q.page}&pageSize=${q.pageSize}`,
            withSignal(signal),
          ),
          'census',
          '/api/census/land-proportions',
          'PagedResultOfLandProportionRow',
          (g) => g.isCensusLandProportionsData,
        ),
      save: (body: FormValues) => http.post<never, null>('/api/census/land-proportions', body),
      remove: (id: number) => http.delete<never, null>(`/api/census/land-proportions/${id}`),
    },
    ranks: {
      list: (q: { page: number; pageSize: number }, signal?: AbortSignal) =>
        withGuard(
          http.get<never, PagedResult<RankRow>>(
            `/api/census/output-rankings?page=${q.page}&pageSize=${q.pageSize}`,
            withSignal(signal),
          ),
          'census',
          '/api/census/output-rankings',
          'PagedResultOfOutputRankingRow',
          (g) => g.isCensusOutputRankingsData,
        ),
      save: (body: FormValues) => http.post<never, null>('/api/census/output-rankings', body),
      remove: (id: number) => http.delete<never, null>(`/api/census/output-rankings/${id}`),
    },
  },
}
