import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { StatsPage } from './index'

import { muteUnhandledRejection } from '../../../test/processGuard'
import { renderPage } from '../../../test/ui'

// 保存失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 产业统计页(四页签配置驱动)直测:
 * 年度统计页签的列表/新增载荷(数值空档折 null)/删除确认标签,
 * 产业面积页签切换与无分页形态,保存失败 toast。
 */

const mocks = vi.hoisted(() => ({
  annualList: vi.fn(),
  annualSave: vi.fn(),
  annualRemove: vi.fn(),
  areasList: vi.fn(),
  areasSave: vi.fn(),
  areasRemove: vi.fn(),
  landsList: vi.fn(),
  ranksList: vi.fn(),
  geoTree: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/census', () => ({
  censusApi: {
    stats: {
      annual: { list: mocks.annualList, save: mocks.annualSave, remove: mocks.annualRemove },
      areas: { list: mocks.areasList, save: mocks.areasSave, remove: mocks.areasRemove },
      lands: { list: mocks.landsList, save: vi.fn(), remove: vi.fn() },
      ranks: { list: mocks.ranksList, save: vi.fn(), remove: vi.fn() },
    },
    geographies: { tree: mocks.geoTree },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.annualList.mockResolvedValue({
    items: [
      {
        id: 61,
        geographyId: 3,
        geographyName: '城东片',
        industry: '蔬菜',
        year: 2025,
        area: 1200,
        yield: 660,
        outputValue: 180,
        memo: null,
      },
    ],
    total: 1,
  })
  mocks.areasList.mockResolvedValue({
    items: [
      { id: 62, geographyId: 3, geographyName: '城东片', industry: '蔬菜', area: 900, memo: null },
    ],
    total: 1,
  })
  mocks.geoTree.mockResolvedValue([{ id: 3, name: '城东片', children: [] }])
  mocks.annualSave.mockResolvedValue(null)
})

describe('产业统计页:年度统计页签', () => {
  it('列表渲染地理域/产业/年度', async () => {
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })

    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())
    expect(screen.getByText('蔬菜')).toBeTruthy()
    expect(screen.getByText('2025')).toBeTruthy()
  })

  it('新增:产业必填拦截;地理域下拉注入树选项', async () => {
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新\s*增/ }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    expect(await screen.findByText('产业不能为空')).toBeTruthy()
    expect(mocks.annualSave).not.toHaveBeenCalled()

    // 地理域下拉(字段序第一个)注入 tree 选项
    fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[0]!)
    expect(await screen.findByTitle('城东片')).toBeTruthy()
  })

  it('新增保存:数值留空折算 null,产业必填通过后按白名单提交', async () => {
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新\s*增/ }))
    const dialog = await screen.findByRole('dialog')
    // 产业下拉(字段序:地理域/产业/年度/…)选"蔬菜"
    fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[1]!)
    await userEvent.click(await screen.findByTitle('蔬菜'))
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.annualSave).toHaveBeenCalled())
    expect(mocks.annualSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 0,
        geographyId: null,
        industry: '蔬菜',
        year: 2025,
        area: null,
        yield: null,
        outputValue: null,
        memo: '',
      }),
    )
    expect(mocks.success).toHaveBeenCalledWith('保存成功')
  })

  it('删除确认标签为「产业-年度」,确认后按 id 提交', async () => {
    mocks.annualRemove.mockResolvedValue(null)
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]!)
    expect(await screen.findByText('确认删除「蔬菜-2025」?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /删\s*除/ }),
    )
    await waitFor(() => expect(mocks.annualRemove).toHaveBeenCalledWith(61))
    expect(mocks.success).toHaveBeenCalledWith('删除成功')
  })

  it('保存失败:错误以弹窗内 Alert 呈现(保存无 onError,失败弹窗保持打开)', async () => {
    mocks.annualSave.mockRejectedValue(new Error('boom'))
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新\s*增/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[1]!)
    await userEvent.click(await screen.findByTitle('蔬菜'))
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    // 普通 Error 折算为兜底文案;弹窗不因失败自动关闭
    expect(await screen.findByText('操作失败,请重试')).toBeTruthy()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})

describe('产业统计页:页签切换', () => {
  it('切到产业面积页签后按其配置取数', async () => {
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getByRole('tab', { name: '产业面积' }))
    await waitFor(() => expect(mocks.areasList).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('900')).toBeTruthy())
  })

  it('切到产值排行页签后按其配置取数', async () => {
    mocks.ranksList.mockResolvedValue({
      items: [{ id: 63, industry: '蔬菜', outputValue: 1800, sortOrder: 0, memo: null }],
      total: 1,
    })
    renderPage(<StatsPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('城东片')).toBeTruthy())

    await userEvent.click(screen.getByRole('tab', { name: '产值排行' }))
    await waitFor(() => expect(mocks.ranksList).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByText('1800')).toBeTruthy())
  })
})
