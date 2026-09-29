import { baseKeys, commKeys, deviceModelKeys, dvrKeys, plotKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { archivesApi } from '../api/archives'
import { devicesApi } from '../api/devices'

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
    enabled: !!opts.models,
  })
  const comms = useQuery({
    queryKey: commKeys.items(),
    queryFn: ({ signal }) => devicesApi.comms.items(signal),
    enabled: !!opts.comms,
  })
  const plots = useQuery({
    queryKey: plotKeys.items(),
    queryFn: ({ signal }) => devicesApi.plots.items(signal),
    enabled: !!opts.plots,
  })
  const bases = useQuery({
    queryKey: baseKeys.items(),
    queryFn: ({ signal }) => archivesApi.bases.items(signal),
    enabled: !!opts.bases,
  })
  const dvrs = useQuery({
    queryKey: dvrKeys.items(),
    queryFn: ({ signal }) => devicesApi.dvrs.items(signal),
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
