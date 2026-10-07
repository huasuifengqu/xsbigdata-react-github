import { baseKeys, commKeys, deviceModelKeys, dvrKeys, plotKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { archivesApi } from '../api/archives'
import { devicesApi } from '../api/devices'

/** 台账下拉 per-query 新鲜期(M-P4):五类下拉属准静态字典数据,非全局 15s 口径——
 * 10 分钟内跨台账页切换直接复用缓存,不重发请求。 */
const LEDGER_OPTIONS_STALE_TIME_MS = 10 * 60_000

export interface LedgerOptions {
  modelOptions: { value: number; label: string }[]
  commOptions: { value: number; label: string }[]
  plotOptions: { value: number; label: string }[]
  baseOptions: { value: number; label: string }[]
  dvrOptions: { value: number; label: string }[]
}

/**
 * 设备台账下拉选项统一装载(型号按用途过滤;通讯/地块/基地/录像机按需启用)。
 * 收敛七类台账页各自重复的 useQuery 组合;查询键稳定,跨页共享缓存。
 */
export function useLedgerOptions(
  opts: { models?: string; comms?: boolean; plots?: boolean; bases?: boolean; dvrs?: boolean } = {},
): LedgerOptions {
  const models = useQuery({
    queryKey: deviceModelKeys.items(opts.models),
    queryFn: ({ signal }) => devicesApi.deviceModels.items(opts.models, signal),
    staleTime: LEDGER_OPTIONS_STALE_TIME_MS,
    enabled: !!opts.models,
  })
  const comms = useQuery({
    queryKey: commKeys.items(),
    queryFn: ({ signal }) => devicesApi.comms.items(signal),
    staleTime: LEDGER_OPTIONS_STALE_TIME_MS,
    enabled: !!opts.comms,
  })
  const plots = useQuery({
    queryKey: plotKeys.items(),
    queryFn: ({ signal }) => devicesApi.plots.items(signal),
    staleTime: LEDGER_OPTIONS_STALE_TIME_MS,
    enabled: !!opts.plots,
  })
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
    staleTime: LEDGER_OPTIONS_STALE_TIME_MS,
    enabled: !!opts.bases,
  })
  const dvrs = useQuery({
    queryKey: dvrKeys.items(),
    queryFn: ({ signal }) => devicesApi.dvrs.items(signal),
    staleTime: LEDGER_OPTIONS_STALE_TIME_MS,
    enabled: !!opts.dvrs,
  })
  const toOptions = (list: { id: number; name: string }[] | null | undefined) =>
    (list ?? []).map((x) => ({ value: x.id, label: x.name }))
  return {
    modelOptions: toOptions(models.data),
    commOptions: toOptions(comms.data),
    plotOptions: toOptions(plots.data),
    baseOptions: toOptions(bases.data),
    dvrOptions: toOptions(dvrs.data),
  }
}

/** 注入下拉选项到字段配置(name 匹配)。 */
export function withOptions<T extends { name: string }>(
  fields: readonly T[],
  name: string,
  options: { value: number | string; label: string }[],
): T[] {
  return fields.map((f) => (f.name === name ? { ...f, options } : f))
}
