import { withSignal } from '@shared/api/http'
import type {
  EtlSyncStateRow,
  QualityDetailRow,
  QualitySummaryRow,
  QuarantineRow,
  QuarantineSummaryRow,
  RunsSummaryRow,
  SyncRunRow,
} from '@shared/api/contracts/guards/etl.guards'
import type { PagedResult } from '@shared/api/types'
import { withGuard } from '@shared/api/schemas-loader'
import { http } from '../app/http'

/**
 * 数据治理域(同步运维/隔离数据/数据质量)API。
 * 行类型全部来自生成契约(etl.guards),R1-4 行类型退役;
 * QuarantineHandleBody 是写请求体,按 EOPT 裁定保持手写(可选参数显式 undefined 传参语义)。
 * GET 读路径载荷经 withGuard 过 etl 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(claim/ignore/replay)生成器只发读闭包守卫,直通豁免。
 */

export type {
  EtlSyncStateRow,
  QualityDetailRow,
  QuarantineRow,
  QuarantineSummaryRow,
  RunsSummaryRow,
  SyncRunRow,
} from '@shared/api/contracts/guards/etl.guards'

export interface QuarantineHandleBody {
  ids?: { legacyTable: string; legacyId: number }[] | undefined
  reason?: string | undefined
  status?: string | undefined
  from?: string | undefined
  to?: string | undefined
  note?: string | undefined
}

export const etlApi = {
  states: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, EtlSyncStateRow[] | null>(
        '/api/etl-governance/sync-states',
        withSignal(signal),
      ),
      'etl',
      '/api/etl-governance/sync-states',
      'EtlSyncStateRow[]',
      (g) => g.isEtlGovernanceSyncStatesData,
    ),
  runsSummary: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, RunsSummaryRow[] | null>(
        '/api/etl-governance/runs-summary?days=30',
        withSignal(signal),
      ),
      'etl',
      '/api/etl-governance/runs-summary',
      'RunsSummaryRow[]',
      (g) => g.isEtlGovernanceRunsSummaryData,
    ),
  runs: (
    q: { page: number; pageSize: number; jobKey?: string; status?: string },
    signal?: AbortSignal,
  ) => {
    // §2.7 审查修复:查询串 URLSearchParams 构造,jobKey/status 维持"无条件传(可空串)"原形状
    const sp = new URLSearchParams({
      page: String(q.page),
      pageSize: String(q.pageSize),
      jobKey: q.jobKey ?? '',
      status: q.status ?? '',
    })
    return withGuard(
      http.get<never, PagedResult<SyncRunRow>>(
        `/api/etl-governance/sync-runs?${sp}`,
        withSignal(signal),
      ),
      'etl',
      '/api/etl-governance/sync-runs',
      'PagedResultOfSyncRunRow',
      (g) => g.isEtlGovernanceSyncRunsData,
    )
  },
  quarantine: {
    list: (
      q: {
        page: number
        pageSize: number
        from?: string
        to?: string
        reason?: string
        status?: string
        deviceCode?: string
      },
      signal?: AbortSignal,
    ) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.from) sp.set('from', q.from)
      if (q.to) sp.set('to', q.to)
      if (q.reason) sp.set('reason', q.reason)
      if (q.status) sp.set('status', q.status)
      if (q.deviceCode) sp.set('deviceCode', q.deviceCode)
      return withGuard(
        http.get<never, PagedResult<QuarantineRow>>(`/api/quarantine?${sp}`, withSignal(signal)),
        'etl',
        '/api/quarantine',
        'PagedResultOfQuarantineRow',
        (g) => g.isQuarantineData,
      )
    },
    summary: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, QuarantineSummaryRow[] | null>(
          '/api/quarantine/summary',
          withSignal(signal),
        ),
        'etl',
        '/api/quarantine/summary',
        'QuarantineSummaryRow[]',
        (g) => g.isQuarantineSummaryData,
      ),
    claim: (body: QuarantineHandleBody) => http.post<never, null>('/api/quarantine/claim', body),
    ignore: (body: QuarantineHandleBody) => http.post<never, null>('/api/quarantine/ignore', body),
    replay: (body: QuarantineHandleBody) => http.post<never, null>('/api/quarantine/replay', body),
  },
  quality: {
    summary: (days: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, QualitySummaryRow[] | null>(
          `/api/data-quality/summary?days=${days}`,
          withSignal(signal),
        ),
        'etl',
        '/api/data-quality/summary',
        'QualitySummaryRow[]',
        (g) => g.isDataQualitySummaryData,
      ),
    detail: (
      q: { metric: string; page: number; pageSize: number; days: number },
      signal?: AbortSignal,
    ) =>
      withGuard(
        http.get<never, PagedResult<QualityDetailRow>>(
          `/api/data-quality/detail?metric=${q.metric}&page=${q.page}&pageSize=${q.pageSize}&days=${q.days}`,
          withSignal(signal),
        ),
        'etl',
        '/api/data-quality/detail',
        'PagedResultOfQualityDetailRow',
        (g) => g.isDataQualityDetailData,
      ),
  },
}

/** 质量指标中文名(与后端 MetricNames 对齐)。 */
export const QUALITY_METRICS: Record<
  string,
  { label: string; tone: 'warning' | 'danger' | 'info' }
> = {
  'no-data': { label: '长期无数据', tone: 'warning' },
  'future-time': { label: '未来时间', tone: 'danger' },
  outlier: { label: '异常值', tone: 'danger' },
  'hour-jump': { label: '同小时值跳变', tone: 'warning' },
  unmapped: { label: '未映射设备', tone: 'warning' },
  'no-coord': { label: '无坐标设备', tone: 'info' },
  'watermark-gap': { label: '水位差', tone: 'warning' },
  'consecutive-failures': { label: '连续失败', tone: 'danger' },
}
