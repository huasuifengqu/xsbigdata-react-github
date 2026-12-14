// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 运行时响应守卫（census 域）：嵌套 `v is T` 谓词，纯直线代码、无 zod；

// 装载点 src/api/schemas-loader.ts 按域动态 import（分域 chunk，rolldown 按需切），类型标注直接引用 ../schema 的类型层产物。
import type { components } from '../schema'
import type { Narrowed } from './_narrow'

type Schemas = components['schemas']

/** AnnualStatRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type AnnualStatRow = Narrowed<Schemas['AnnualStatRow']>

/** CategoryNode（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CategoryNode = Narrowed<Schemas['CategoryNode']>

/** CensusEntityItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CensusEntityItemRow = Narrowed<Schemas['CensusEntityItemRow']>

/** CensusEntityRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type CensusEntityRow = Narrowed<Schemas['CensusEntityRow']>

/** GeographyNode（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type GeographyNode = Narrowed<Schemas['GeographyNode']>

/** IndustrialAreaRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type IndustrialAreaRow = Narrowed<Schemas['IndustrialAreaRow']>

/** LandProportionRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type LandProportionRow = Narrowed<Schemas['LandProportionRow']>

/** OutputRankingRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type OutputRankingRow = Narrowed<Schemas['OutputRankingRow']>

/** PagedResultOfAnnualStatRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfAnnualStatRow = Narrowed<Schemas['PagedResultOfAnnualStatRow']>

/** PagedResultOfCensusEntityRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfCensusEntityRow = Narrowed<Schemas['PagedResultOfCensusEntityRow']>

/** PagedResultOfIndustrialAreaRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfIndustrialAreaRow = Narrowed<Schemas['PagedResultOfIndustrialAreaRow']>

/** PagedResultOfLandProportionRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfLandProportionRow = Narrowed<Schemas['PagedResultOfLandProportionRow']>

/** PagedResultOfOutputRankingRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfOutputRankingRow = Narrowed<Schemas['PagedResultOfOutputRankingRow']>

/** PagedResultOfPlantItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfPlantItemRow = Narrowed<Schemas['PagedResultOfPlantItemRow']>

/** PagedResultOfVarietySurveyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PagedResultOfVarietySurveyRow = Narrowed<Schemas['PagedResultOfVarietySurveyRow']>

/** PlantItemOptionRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlantItemOptionRow = Narrowed<Schemas['PlantItemOptionRow']>

/** PlantItemRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type PlantItemRow = Narrowed<Schemas['PlantItemRow']>

/** VarietySurveyRow（XsBigData.Api.json components.schemas）的视图类型：Narrowed 投影后即各域 api 的 re-export 源 */
export type VarietySurveyRow = Narrowed<Schemas['VarietySurveyRow']>

export function isAnnualStatRow(v: unknown): v is Narrowed<Schemas['AnnualStatRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.geographyId === null || typeof o.geographyId === 'number') &&
    (o.geographyName === null || typeof o.geographyName === 'string') &&
    typeof o.industry === 'string' &&
    typeof o.year === 'number' &&
    typeof o.outputValue === 'number' &&
    typeof o.yield === 'number' &&
    typeof o.area === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isCategoryNode(v: unknown): v is Narrowed<Schemas['CategoryNode']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.parentId === null || typeof o.parentId === 'number') &&
    typeof o.name === 'string' &&
    typeof o.isLeaf === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean'
  )
}

export function isCensusEntityItemRow(v: unknown): v is Narrowed<Schemas['CensusEntityItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.geographyId === null || typeof o.geographyId === 'number') &&
    (o.industry === null || typeof o.industry === 'string') &&
    (o.lat === null || typeof o.lat === 'string') &&
    (o.lon === null || typeof o.lon === 'string')
  )
}

export function isCensusEntityRow(v: unknown): v is Narrowed<Schemas['CensusEntityRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.geographyId === null || typeof o.geographyId === 'number') &&
    (o.geographyName === null || typeof o.geographyName === 'string') &&
    (o.industry === null || typeof o.industry === 'string') &&
    (o.entityType === null || typeof o.entityType === 'string') &&
    (o.varieties === null || typeof o.varieties === 'string') &&
    (o.area === null || typeof o.area === 'number') &&
    (o.legalPerson === null || typeof o.legalPerson === 'string') &&
    (o.address === null || typeof o.address === 'string') &&
    (o.brand === null || typeof o.brand === 'string') &&
    (o.authentication === null || typeof o.authentication === 'string') &&
    (o.level === null || typeof o.level === 'string') &&
    typeof o.state === 'boolean' &&
    typeof o.sortOrder === 'number' &&
    (o.memo === null || typeof o.memo === 'string') &&
    typeof o.createTime === 'string' &&
    (o.lat === null || typeof o.lat === 'string') &&
    (o.lon === null || typeof o.lon === 'string') &&
    (o.farmCode === null || typeof o.farmCode === 'string') &&
    (o.awardingBodies === null || typeof o.awardingBodies === 'string') &&
    (o.showTime === null || typeof o.showTime === 'string') &&
    (o.content === null || typeof o.content === 'string') &&
    (o.seedYieldTotal === null || typeof o.seedYieldTotal === 'number') &&
    (o.productYieldTotal === null || typeof o.productYieldTotal === 'number') &&
    (o.seedSaleNumTotal === null || typeof o.seedSaleNumTotal === 'number') &&
    (o.productSaleNumTotal === null || typeof o.productSaleNumTotal === 'number') &&
    (o.seedSaleMoneyTotal === null || typeof o.seedSaleMoneyTotal === 'number') &&
    (o.productSaleMoneyTotal === null || typeof o.productSaleMoneyTotal === 'number') &&
    (o.seedYieldUnit === null || typeof o.seedYieldUnit === 'string') &&
    (o.productYieldUnit === null || typeof o.productYieldUnit === 'string') &&
    (o.seedSaleNumUnit === null || typeof o.seedSaleNumUnit === 'string') &&
    (o.productSaleNumUnit === null || typeof o.productSaleNumUnit === 'string')
  )
}

export function isGeographyNode(v: unknown): v is Narrowed<Schemas['GeographyNode']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.parentId === null || typeof o.parentId === 'number') &&
    typeof o.name === 'string' &&
    typeof o.area === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean'
  )
}

export function isIndustrialAreaRow(v: unknown): v is Narrowed<Schemas['IndustrialAreaRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.geographyId === null || typeof o.geographyId === 'number') &&
    (o.geographyName === null || typeof o.geographyName === 'string') &&
    typeof o.industry === 'string' &&
    typeof o.area === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isLandProportionRow(v: unknown): v is Narrowed<Schemas['LandProportionRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.townName === 'string' &&
    typeof o.area === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isOutputRankingRow(v: unknown): v is Narrowed<Schemas['OutputRankingRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.industry === 'string' &&
    typeof o.outputValue === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isPagedResultOfAnnualStatRow(v: unknown): v is Narrowed<Schemas['PagedResultOfAnnualStatRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isAnnualStatRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfCensusEntityRow(v: unknown): v is Narrowed<Schemas['PagedResultOfCensusEntityRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isCensusEntityRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfIndustrialAreaRow(v: unknown): v is Narrowed<Schemas['PagedResultOfIndustrialAreaRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isIndustrialAreaRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfLandProportionRow(v: unknown): v is Narrowed<Schemas['PagedResultOfLandProportionRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isLandProportionRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfOutputRankingRow(v: unknown): v is Narrowed<Schemas['PagedResultOfOutputRankingRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isOutputRankingRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfPlantItemRow(v: unknown): v is Narrowed<Schemas['PagedResultOfPlantItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isPlantItemRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPagedResultOfVarietySurveyRow(v: unknown): v is Narrowed<Schemas['PagedResultOfVarietySurveyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    (Array.isArray(o.items) && o.items.every(isVarietySurveyRow)) &&
    typeof o.total === 'number' &&
    (o.pageSize === undefined || typeof o.pageSize === 'number')
  )
}

export function isPlantItemOptionRow(v: unknown): v is Narrowed<Schemas['PlantItemOptionRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.categoryId === null || typeof o.categoryId === 'number')
  )
}

export function isPlantItemRow(v: unknown): v is Narrowed<Schemas['PlantItemRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    typeof o.name === 'string' &&
    (o.categoryId === null || typeof o.categoryId === 'number') &&
    (o.categoryName === null || typeof o.categoryName === 'string') &&
    (o.year === null || typeof o.year === 'number') &&
    (o.outputValue === null || typeof o.outputValue === 'number') &&
    (o.yield === null || typeof o.yield === 'number') &&
    (o.unitValue === null || typeof o.unitValue === 'string') &&
    (o.unitYield === null || typeof o.unitYield === 'string') &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

export function isVarietySurveyRow(v: unknown): v is Narrowed<Schemas['VarietySurveyRow']> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const o = v as Record<string, unknown>
  return (
    typeof o.id === 'number' &&
    (o.geographyId === null || typeof o.geographyId === 'number') &&
    (o.geographyName === null || typeof o.geographyName === 'string') &&
    (o.plantItemId === null || typeof o.plantItemId === 'number') &&
    (o.plantItemName === null || typeof o.plantItemName === 'string') &&
    typeof o.industry === 'string' &&
    typeof o.year === 'number' &&
    typeof o.outputValue === 'number' &&
    typeof o.yield === 'number' &&
    typeof o.area === 'number' &&
    typeof o.sortOrder === 'number' &&
    typeof o.state === 'boolean' &&
    (o.memo === null || typeof o.memo === 'string')
  )
}

// ---- 读端点入口守卫：信封已由 http 传输层解包，这里核的是 data 载荷本体 ----
// 缺省拒绝 null data（success=true 却无载荷 = 漂移）；语义性可空端点在生成器白名单里放行

/** GET /api/census/annual-stats 的 data 载荷守卫 */
export function isCensusAnnualStatsData(v: unknown): v is PagedResultOfAnnualStatRow {
  return isPagedResultOfAnnualStatRow(v)
}

/** GET /api/census/entities 的 data 载荷守卫 */
export function isCensusEntitiesData(v: unknown): v is PagedResultOfCensusEntityRow {
  return isPagedResultOfCensusEntityRow(v)
}

/** GET /api/census/entities/items 的 data 载荷守卫 */
export function isCensusEntitiesItemsData(v: unknown): v is CensusEntityItemRow[] {
  return (Array.isArray(v) && v.every(isCensusEntityItemRow))
}

/** GET /api/census/geographies/tree 的 data 载荷守卫 */
export function isCensusGeographiesTreeData(v: unknown): v is GeographyNode[] {
  return (Array.isArray(v) && v.every(isGeographyNode))
}

/** GET /api/census/industrial-areas 的 data 载荷守卫 */
export function isCensusIndustrialAreasData(v: unknown): v is PagedResultOfIndustrialAreaRow {
  return isPagedResultOfIndustrialAreaRow(v)
}

/** GET /api/census/land-proportions 的 data 载荷守卫 */
export function isCensusLandProportionsData(v: unknown): v is PagedResultOfLandProportionRow {
  return isPagedResultOfLandProportionRow(v)
}

/** GET /api/census/output-rankings 的 data 载荷守卫 */
export function isCensusOutputRankingsData(v: unknown): v is PagedResultOfOutputRankingRow {
  return isPagedResultOfOutputRankingRow(v)
}

/** GET /api/census/plants 的 data 载荷守卫 */
export function isCensusPlantsData(v: unknown): v is PagedResultOfPlantItemRow {
  return isPagedResultOfPlantItemRow(v)
}

/** GET /api/census/plants/categories 的 data 载荷守卫 */
export function isCensusPlantsCategoriesData(v: unknown): v is CategoryNode[] {
  return (Array.isArray(v) && v.every(isCategoryNode))
}

/** GET /api/census/plants/items 的 data 载荷守卫 */
export function isCensusPlantsItemsData(v: unknown): v is PlantItemOptionRow[] {
  return (Array.isArray(v) && v.every(isPlantItemOptionRow))
}

/** GET /api/census/variety-surveys 的 data 载荷守卫 */
export function isCensusVarietySurveysData(v: unknown): v is PagedResultOfVarietySurveyRow {
  return isPagedResultOfVarietySurveyRow(v)
}
