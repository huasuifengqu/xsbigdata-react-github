import { withSignal } from '@shared/api/http'
import { idempotencyKeyHeaders as withIdempotencyKey } from '@shared/api/idempotencyKey'
import { withGuard } from '@shared/api/schemas-loader'
import type { GuardsOf } from '@shared/api/schemas-loader'
import type {
  AlertEventRow,
  CameraRow,
  ClassRow,
  CommItemRow,
  CommRow,
  DeviceClassItemRow,
  DeviceModelItemRow,
  DvrItemRow,
  DvrRow,
  ModelRow,
  SensorRow,
} from '@shared/api/contracts/guards/devices.guards'
import type { PlotItemRow } from '@shared/api/contracts/guards/archives.guards'
import type {
  ControlDeviceRow,
  MapNodeRow,
  SensorHistoryRow,
} from '@shared/api/contracts/guards/screen.guards'
import type { PagedResult } from '@shared/api/types'
import { http } from '../app/http'
import type { FormValues } from '../types/form'

/**
 * 设备台账域(七类台账 + 告警 + 下拉源)API。
 * 台账端点由后端 LedgerCrud 泛型生成(除设备类别手写):list/add/edit/toggle/remove 五件套。
 * 行类型全部来自生成契约(devices.guards;监控中心三端点与 screen 域同源,
 * 统一引 screen.guards,R1-4 行类型退役 + 避环复制归一)。
 * GET 读路径载荷经 withGuard 过对应域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(五件套的增删改/启停/告警处置/阀指令)生成器只发读闭包守卫,直通豁免。
 */

/** 设备用途枚举(型号 category 与台账下拉共用)。 */
export const DEVICE_CATEGORIES = [
  { value: 'Sensor', label: '传感器' },
  { value: 'Controller', label: '控制器' },
  { value: 'Comm', label: '通讯' },
  { value: 'Dvr', label: '录像机' },
  { value: 'Camera', label: '摄像机' },
] as const

/** 设备类别行(GET /api/device-classes)= 生成契约 ClassRow,别名保历史名。 */
export type DeviceClassRow = ClassRow

/** 设备型号行(GET /api/device-models)= 生成契约 ModelRow,别名保历史名。 */
export type DeviceModelRow = ModelRow

export type {
  AlertEventRow,
  CameraRow,
  CommRow,
  DvrRow,
  SensorRow,
} from '@shared/api/contracts/guards/devices.guards'

/**
 * 控制器行(GET /api/controllers)= 生成契约 ControllerRow。
 * 生成器 domainOfPath 已补 /api/controllers 映射,本文件零手写行类型。
 */
import type { ControllerRow } from '@shared/api/contracts/guards/devices.guards'
export type { ControllerRow }

/** 监控中心节点(GET /api/industry-screen/map-nodes,内嵌近 24h 最新读数)= 生成契约 MapNodeRow。 */
export type MonitorNode = MapNodeRow

/** 台账五件套工厂(list/add/edit/toggle/remove);toggle 缺省 = 无启停端点。
 * list 过 devices 域守卫:shape 名与生成谓词类型对账,pick 取该域守卫模块上的谓词。 */
function ledger<R>(
  prefix: string,
  shape: string,
  pick: (g: GuardsOf<'devices'>) => (v: unknown) => boolean,
) {
  return {
    list: (
      q: {
        page: number
        pageSize: number
        keyword?: string
        plotId?: number | null
        baseId?: number | null
        category?: string
      },
      signal?: AbortSignal,
    ) => {
      const sp = new URLSearchParams({
        page: String(q.page),
        pageSize: String(q.pageSize),
        keyword: q.keyword ?? '',
      })
      if (q.plotId) sp.set('plotId', String(q.plotId))
      if (q.baseId) sp.set('baseId', String(q.baseId))
      if (q.category) sp.set('category', q.category)
      return withGuard(
        http.get<never, PagedResult<R>>(`/api/${prefix}?${sp}`, withSignal(signal)),
        'devices',
        `/api/${prefix}`,
        shape,
        pick,
      )
    },
    add: (body: FormValues, idempotencyKey?: string) =>
      http.post<never, number | null>(`/api/${prefix}`, body, withIdempotencyKey(idempotencyKey)),
    edit: (id: number, body: FormValues) => http.put<never, null>(`/api/${prefix}/${id}`, body),
    toggle: (id: number, state: boolean) =>
      http.put<never, null>(`/api/${prefix}/${id}/state`, { state }),
    remove: (id: number) => http.delete<never, null>(`/api/${prefix}/${id}`),
  }
}

export const devicesApi = {
  deviceClasses: {
    list: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, DeviceClassRow[] | null>('/api/device-classes', withSignal(signal)),
        'devices',
        '/api/device-classes',
        'ClassRow[]',
        (g) => g.isDeviceClassesData,
      ),
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, DeviceClassItemRow[] | null>(
          '/api/device-classes/items',
          withSignal(signal),
        ),
        'devices',
        '/api/device-classes/items',
        'DeviceClassItemRow[]',
        (g) => g.isDeviceClassesItemsData,
      ),
    save: (body: FormValues & { id?: number }, idempotencyKey?: string) =>
      http.post<never, number | null>(
        '/api/device-classes',
        body,
        withIdempotencyKey(idempotencyKey),
      ),
    edit: (id: number, body: FormValues) =>
      http.put<never, null>(`/api/device-classes/${id}`, body),
    remove: (id: number) => http.delete<never, null>(`/api/device-classes/${id}`),
  },
  deviceModels: {
    ...ledger<DeviceModelRow>(
      'device-models',
      'PagedResultOfModelRow',
      (g) => g.isDeviceModelsData,
    ),
    // §2.7 审查修复:查询串 URLSearchParams 构造(空值仍传空串,原语义不变),category 获得编码
    items: (category?: string, signal?: AbortSignal) =>
      withGuard(
        http.get<never, DeviceModelItemRow[] | null>(
          `/api/device-models/items?${new URLSearchParams({ category: category ?? '' })}`,
          withSignal(signal),
        ),
        'devices',
        '/api/device-models/items',
        'DeviceModelItemRow[]',
        (g) => g.isDeviceModelsItemsData,
      ),
  },
  sensors: ledger<SensorRow>('sensors', 'PagedResultOfSensorRow', (g) => g.isSensorsData),
  controllers: ledger<ControllerRow>(
    'controllers',
    'PagedResultOfControllerRow',
    (g) => g.isControllersData,
  ),
  comms: {
    ...ledger<CommRow>('comms', 'PagedResultOfCommRow', (g) => g.isCommsData),
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, CommItemRow[] | null>('/api/comms/items', withSignal(signal)),
        'devices',
        '/api/comms/items',
        'CommItemRow[]',
        (g) => g.isCommsItemsData,
      ),
  },
  dvrs: {
    ...ledger<DvrRow>('dvrs', 'PagedResultOfDvrRow', (g) => g.isDvrsData),
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, DvrItemRow[] | null>('/api/dvrs/items', withSignal(signal)),
        'devices',
        '/api/dvrs/items',
        'DvrItemRow[]',
        (g) => g.isDvrsItemsData,
      ),
  },
  cameras: ledger<CameraRow>('cameras', 'PagedResultOfCameraRow', (g) => g.isCamerasData),
  plots: {
    items: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, PlotItemRow[] | null>('/api/plots/items', withSignal(signal)),
        'archives',
        '/api/plots/items',
        'PlotItemRow[]',
        (g) => g.isPlotsItemsData,
      ),
  },
  alerts: {
    list: (
      q: {
        page: number
        pageSize: number
        targetType?: string
        targetId?: string
        notifyState?: string
        isRead?: string
        from?: string
        to?: string
      },
      signal?: AbortSignal,
    ) => {
      const sp = new URLSearchParams({ page: String(q.page), pageSize: String(q.pageSize) })
      if (q.targetType) sp.set('targetType', q.targetType)
      if (q.targetId) sp.set('targetId', q.targetId)
      if (q.notifyState) sp.set('notifyState', q.notifyState)
      if (q.isRead) sp.set('isRead', q.isRead)
      if (q.from) sp.set('from', q.from)
      if (q.to) sp.set('to', q.to)
      return withGuard(
        http.get<never, PagedResult<AlertEventRow>>(`/api/alert-events?${sp}`, withSignal(signal)),
        'devices',
        '/api/alert-events',
        'PagedResultOfAlertEventRow',
        (g) => g.isAlertEventsData,
      )
    },
    markRead: (ids: number[]) => http.post<never, number | null>('/api/alert-events/read', { ids }),
    markAllRead: () => http.post<never, number | null>('/api/alert-events/read', { all: true }),
    evaluate: () => http.post<never, number | null>('/api/alert-events/evaluate'),
    unreadCount: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, number | null>('/api/alert-events/unread-count', withSignal(signal)),
        'devices',
        '/api/alert-events/unread-count',
        'number',
        (g) => g.isAlertEventsUnreadCountData,
      ),
  },
  screen: {
    mapNodes: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, MonitorNode[] | null>('/api/industry-screen/map-nodes', withSignal(signal)),
        'screen',
        '/api/industry-screen/map-nodes',
        'MapNodeRow[]',
        (g) => g.isIndustryScreenMapNodesData,
      ),
    controlDevices: (signal?: AbortSignal) =>
      withGuard(
        http.get<never, ControlDeviceRow[] | null>(
          '/api/industry-screen/control-devices',
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/control-devices',
        'ControlDeviceRow[]',
        (g) => g.isIndustryScreenControlDevicesData,
      ),
    sensorHistory: (sensorId: number, signal?: AbortSignal) =>
      withGuard(
        http.get<never, SensorHistoryRow | null>(
          `/api/industry-screen/sensor-history?sensorId=${sensorId}`,
          withSignal(signal),
        ),
        'screen',
        '/api/industry-screen/sensor-history',
        'SensorHistoryRow',
        (g) => g.isIndustryScreenSensorHistoryData,
      ),
    valveCommand: (deviceId: number, actOrder: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP') =>
      http.post<never, { id: number } | null>('/api/industry-screen/valve-command', {
        deviceId,
        actOrder,
      }),
  },
}
