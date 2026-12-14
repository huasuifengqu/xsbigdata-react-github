import { vi } from 'vitest'

/**
 * 大屏域 API 桩(@/api/screen 的 vi.mock 替身,screen 页面冒烟测试共用):
 * - 行形状按生成契约守卫的字段口径给出(仅页面运行期消费到的字段);
 * - vi.mock 工厂受 hoist 限制,工厂内经动态 import 取 screenApiStub();
 * - 测试体内直接 import screenMocks 设默认返回值 / 一次性拒绝。
 */
export const screenMocks = {
  weather: vi.fn(),
  screenOverview: vi.fn(),
  industryYields: vi.fn(),
  outputRankings: vi.fn(),
  industryAreas: vi.fn(),
  deviceStatus: vi.fn(),
  alarmMonthly: vi.fn(),
  varietyOccupation: vi.fn(),
  environment: vi.fn(),
  soilMonthly: vi.fn(),
  controlDevices: vi.fn(),
  mapNodes: vi.fn(),
  mapPoints: vi.fn(),
  farmlandConfig: vi.fn(),
  sensorHistory: vi.fn(),
  valve: vi.fn(),
  valveCommand: vi.fn(),
  valveCommands: vi.fn(),
  valveAdjudicate: vi.fn(),
  powerAlarms: vi.fn(),
  collectPoints: vi.fn(),
  realtime: vi.fn(),
  deviceStatusCount: vi.fn(),
  history: vi.fn(),
  warnings: vi.fn(),
  machineryViewUrl: vi.fn(),
}

/** 组装与真实 screenApi 同构的桩对象(vi.mock 工厂用)。 */
export function screenApiStub() {
  return {
    statistics: {
      latestYear: async () => ({ year: null, items: [] }),
      outputRankings: screenMocks.outputRankings,
      industryAreas: screenMocks.industryAreas,
      industryYields: screenMocks.industryYields,
      screenOverview: screenMocks.screenOverview,
    },
    industryScreen: {
      deviceStatus: screenMocks.deviceStatus,
      alarmMonthly: screenMocks.alarmMonthly,
      varietyOccupation: screenMocks.varietyOccupation,
      environment: screenMocks.environment,
      soilMonthly: screenMocks.soilMonthly,
      controlDevices: screenMocks.controlDevices,
      mapNodes: screenMocks.mapNodes,
      mapPoints: screenMocks.mapPoints,
      farmlandConfig: screenMocks.farmlandConfig,
      sensorHistory: screenMocks.sensorHistory,
      valve: screenMocks.valve,
      valveCommand: screenMocks.valveCommand,
      valveCommands: screenMocks.valveCommands,
      valveAdjudicate: screenMocks.valveAdjudicate,
    },
    power: { alarms: screenMocks.powerAlarms },
    deviceInfo: {
      collectPoints: screenMocks.collectPoints,
      realtime: screenMocks.realtime,
      status: screenMocks.deviceStatusCount,
      history: screenMocks.history,
      warnings: screenMocks.warnings,
    },
    weather: screenMocks.weather,
    machinery: { viewUrl: screenMocks.machineryViewUrl },
  }
}

/** 天气条基线(各屏左上角,断言"移动5G+智慧农业"文案依赖它)。 */
export const WEATHER_STUB = {
  city: '无锡',
  text: '多云',
  temperature: 22.5,
  humidity: 60,
  wind: '东南风',
}

/** 产业详情共用基线节点:首个传感器带读数(默认选中传感器 / 历史曲线面板依赖它)。 */
export const DETAIL_NODE_STUB = [
  {
    name: '一号节点',
    plotName: '一号田',
    nodeType: '土壤',
    lng: 120.1,
    lat: 31.5,
    sensors: [
      {
        id: 101,
        name: '土壤温度',
        className: null,
        online: '在线',
        latest: 21.5,
        unit: '℃',
        time: '2026-09-30T08:00:00',
      },
    ],
  },
]

/** 全量良性基线:任何大屏页面挂载都不缺数(各测试文件按需覆盖具体端点)。 */
export function stubScreenDefaults() {
  screenMocks.weather.mockResolvedValue(WEATHER_STUB)
  screenMocks.screenOverview.mockResolvedValue(null)
  screenMocks.industryYields.mockResolvedValue([])
  screenMocks.outputRankings.mockResolvedValue([])
  screenMocks.industryAreas.mockResolvedValue([])
  screenMocks.deviceStatus.mockResolvedValue({
    sensorOnline: 3,
    sensorOffline: 1,
    controllerOnline: 2,
    controllerOffline: 0,
  })
  screenMocks.alarmMonthly.mockResolvedValue([{ month: '2026-09', count: 4 }])
  screenMocks.varietyOccupation.mockResolvedValue([
    { name: '水稻', area: 1200 },
    { name: '小麦', area: 800 },
  ])
  screenMocks.environment.mockResolvedValue([
    { name: '空气温度', className: null, unit: '℃', latest: 24.5, max: 28, min: 18, avg: 22 },
  ])
  screenMocks.soilMonthly.mockResolvedValue([
    { name: '土壤湿度', className: null, unit: '%', latest: 40, max: 50, min: 30, avg: 38 },
  ])
  screenMocks.controlDevices.mockResolvedValue([
    { id: 9, name: '泵控器', modelName: null, plotName: '一号田', onOff: false },
  ])
  screenMocks.mapNodes.mockResolvedValue(DETAIL_NODE_STUB)
  screenMocks.mapPoints.mockResolvedValue([
    {
      category: 'camera',
      name: '北摄像机',
      className: null,
      lng: 120.11,
      lat: 31.51,
      online: null,
      value: 'http://media/live.m3u8',
      onOff: null,
      deviceId: null,
    },
    {
      category: 'control',
      name: '一号阀',
      className: null,
      lng: 120.12,
      lat: 31.52,
      online: null,
      value: null,
      onOff: false,
      deviceId: 77,
    },
  ])
  screenMocks.farmlandConfig.mockResolvedValue({ image: null, bounds: null, blocks: null })
  screenMocks.sensorHistory.mockResolvedValue({
    unit: '℃',
    points: [
      { time: '09-24', value: 21 },
      { time: '09-25', value: 22 },
    ],
  })
  screenMocks.valve.mockResolvedValue({
    id: 77,
    name: '一号阀',
    onOff: false,
    pending: false,
    travelOperation: null,
    state: 'idle',
    stateLabel: '空闲',
    activeCommandId: null,
    activeActOrder: null,
    activeCreatedAt: null,
    holdReason: null,
    overdue: false,
  })
  screenMocks.valveCommand.mockResolvedValue({ id: 77, state: 'pending', stateLabel: '待派发' })
  screenMocks.valveCommands.mockResolvedValue([])
  screenMocks.valveAdjudicate.mockResolvedValue({ id: 77, state: 'closed', stateLabel: '已完结' })
  screenMocks.powerAlarms.mockResolvedValue([])
  screenMocks.collectPoints.mockResolvedValue([])
  screenMocks.realtime.mockResolvedValue([])
  screenMocks.deviceStatusCount.mockResolvedValue({
    sensing: { online: 0, offline: 0 },
    ctrl: { online: 0, offline: 0 },
  })
  screenMocks.history.mockResolvedValue({ ColumnNames: [], Rows: [] })
  screenMocks.warnings.mockResolvedValue([])
  screenMocks.machineryViewUrl.mockResolvedValue({
    url: 'https://agri.example.com/cockpit',
    expiresAt: 4102444800,
  })
}
