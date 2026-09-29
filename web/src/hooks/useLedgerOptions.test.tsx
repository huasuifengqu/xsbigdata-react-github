import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useLedgerOptions } from './useLedgerOptions'

/**
 * 台账下拉选项统一装载 hook 直测:按用途启用查询、选项映射与共享空数组兜底。
 * devicesApi/archivesApi 桩替,零网络。
 */

const mocks = vi.hoisted(() => ({
  modelItems: vi.fn(),
  commItems: vi.fn(),
  plotItems: vi.fn(),
  baseItems: vi.fn(),
  dvrItems: vi.fn(),
}))

vi.mock('../api/devices', () => ({
  devicesApi: {
    deviceModels: { items: mocks.modelItems },
    comms: { items: mocks.commItems },
    plots: { items: mocks.plotItems },
    dvrs: { items: mocks.dvrItems },
  },
}))

vi.mock('../api/archives', () => ({
  archivesApi: { bases: { items: mocks.baseItems } },
}))

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.modelItems.mockResolvedValue([
    { id: 1, name: '土壤传感器A' },
    { id: 2, name: '水泵B' },
  ])
  mocks.commItems.mockResolvedValue([{ id: 5, name: '通讯机C', baseId: 1 }])
  mocks.plotItems.mockResolvedValue([{ id: 6, name: '东园一号地', baseId: 1 }])
  mocks.baseItems.mockResolvedValue([{ id: 7, name: '东园' }])
  mocks.dvrItems.mockResolvedValue([{ id: 8, name: '录像机D', baseId: 1 }])
})

describe('useLedgerOptions', () => {
  it('仅声明 models 用途:型号按用途取数并映射,其余不启用、选项为空数组', async () => {
    const { result } = renderHook(() => useLedgerOptions({ models: '传感器' }), { wrapper })

    await waitFor(() => expect(result.current.modelOptions).toHaveLength(2))
    expect(mocks.modelItems).toHaveBeenCalledWith('传感器', expect.anything())
    expect(result.current.modelOptions[0]).toEqual({ value: 1, label: '土壤传感器A' })
    expect(mocks.commItems).not.toHaveBeenCalled()
    expect(mocks.plotItems).not.toHaveBeenCalled()
    expect(mocks.baseItems).not.toHaveBeenCalled()
    expect(mocks.dvrItems).not.toHaveBeenCalled()
    expect(result.current.commOptions).toEqual([])
  })

  it('全量启用:五类选项就位', async () => {
    const { result } = renderHook(
      () => useLedgerOptions({ comms: true, plots: true, bases: true, dvrs: true }),
      { wrapper },
    )

    await waitFor(() => expect(result.current.dvrOptions).toHaveLength(1))
    expect(result.current.commOptions).toEqual([{ value: 5, label: '通讯机C' }])
    expect(result.current.plotOptions).toEqual([{ value: 6, label: '东园一号地' }])
    expect(result.current.baseOptions).toEqual([{ value: 7, label: '东园' }])
    expect(result.current.dvrOptions).toEqual([{ value: 8, label: '录像机D' }])
    // models 未启用:型号查询不发起
    expect(mocks.modelItems).not.toHaveBeenCalled()
  })
})
