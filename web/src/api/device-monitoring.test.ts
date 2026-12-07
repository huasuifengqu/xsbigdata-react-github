import { ApiError } from '@shared/api/http'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http } from '../app/http'
import { adminApi } from './admin'
import { deviceMonitoringApi } from './device-monitoring'
import { screenApi } from './screen'

vi.mock('../app/http', () => ({ http: { get: vi.fn(), post: vi.fn() } }))

beforeEach(() => {
  vi.resetAllMocks()
})

describe('共享设备请求', () => {
  it('按真实筛选发起节点请求，保留工作台的零时效哨兵和取消信号', async () => {
    const signal = new AbortController().signal
    vi.mocked(http.get).mockResolvedValue([])

    await expect(deviceMonitoringApi.mapNodes(undefined, signal)).resolves.toEqual([])
    await expect(
      screenApi.industryScreen.mapNodes({ baseId: 3, maxAgeHours: 0 }, signal),
    ).resolves.toEqual([])
    await expect(adminApi.industryScreen.mapNodes('水产', signal)).resolves.toEqual([])

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/industry-screen/map-nodes', { signal })
    expect(http.get).toHaveBeenNthCalledWith(
      2,
      '/api/industry-screen/map-nodes?baseId=3&maxAgeHours=0',
      { signal },
    )
    expect(http.get).toHaveBeenNthCalledWith(
      3,
      '/api/industry-screen/map-nodes?industry=%E6%B0%B4%E4%BA%A7',
      { signal },
    )
  })

  it('可控设备请求区分无筛选与产业筛选', async () => {
    vi.mocked(http.get).mockResolvedValue([])

    await deviceMonitoringApi.controlDevices()
    await screenApi.industryScreen.controlDevices('种业')

    expect(http.get).toHaveBeenNthCalledWith(1, '/api/industry-screen/control-devices', {})
    expect(http.get).toHaveBeenNthCalledWith(
      2,
      '/api/industry-screen/control-devices?industry=%E7%A7%8D%E4%B8%9A',
      {},
    )
  })

  it('历史请求使用默认窗口，保留响应守卫及原始请求错误', async () => {
    const signal = new AbortController().signal
    const history = { unit: '℃', points: [{ time: '2026-12-05T10:00:00', value: 22 }] }
    const failure = new Error('模拟请求失败')
    vi.mocked(http.get)
      .mockResolvedValueOnce(history)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(failure)

    expect(screenApi.industryScreen.sensorHistory).toBe(deviceMonitoringApi.sensorHistory)
    await expect(deviceMonitoringApi.sensorHistory(9, signal)).resolves.toBe(history)
    expect(http.get).toHaveBeenNthCalledWith(1, '/api/industry-screen/sensor-history?sensorId=9', {
      signal,
    })
    await expect(deviceMonitoringApi.sensorHistory(9)).rejects.toBeInstanceOf(ApiError)
    await expect(deviceMonitoringApi.sensorHistory(9)).rejects.toBe(failure)
  })

  it('阀门命令沿用动作和请求体，返回完整的生成契约结果', async () => {
    const result = { id: 9, state: 'pending', stateLabel: '待派发' }
    vi.mocked(http.post).mockResolvedValue(result)

    expect(screenApi.industryScreen.valveCommand).toBe(deviceMonitoringApi.valveCommand)
    await expect(deviceMonitoringApi.valveCommand(77, 'AC-OPEN')).resolves.toEqual(result)
    await expect(screenApi.industryScreen.valveCommand(77, 'AC-STOP')).resolves.toEqual(result)
    expect(http.post).toHaveBeenNthCalledWith(1, '/api/industry-screen/valve-command', {
      deviceId: 77,
      actOrder: 'AC-OPEN',
    })
    expect(http.post).toHaveBeenNthCalledWith(2, '/api/industry-screen/valve-command', {
      deviceId: 77,
      actOrder: 'AC-STOP',
    })
  })
})
