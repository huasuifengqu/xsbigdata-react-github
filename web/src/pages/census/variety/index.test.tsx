import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderPage } from '../../../test/ui'

import { VarietyPage } from './index'

/**
 * 品种管理页(双页签)直测:
 * 品种普查页签的列表/删除/必填拦截/保存体(经 @shared/domain/census 组装),
 * 品种库页签的关键词提交与新增。
 */

const mocks = vi.hoisted(() => ({
  surveysList: vi.fn(),
  surveysSave: vi.fn(),
  surveysRemove: vi.fn(),
  plantsList: vi.fn(),
  plantsSave: vi.fn(),
  plantsRemove: vi.fn(),
  geoTree: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
}))

vi.mock('@/api/census', () => ({
  censusApi: {
    surveys: {
      list: mocks.surveysList,
      save: mocks.surveysSave,
      remove: mocks.surveysRemove,
    },
    categories: {
      list: async () => [{ id: 1, name: '蔬菜', parentId: null, isLeaf: true, sortOrder: 1 }],
    },
    plants: {
      list: mocks.plantsList,
      save: mocks.plantsSave,
      remove: mocks.plantsRemove,
    },
    geographies: { tree: mocks.geoTree },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: mocks.success, warning: mocks.warning, error: mocks.error },
}))

beforeEach(() => {
  vi.clearAllMocks()
  mocks.surveysList.mockResolvedValue({
    items: [
      {
        id: 21,
        geographyId: 3,
        geographyName: '城东片',
        plantItemId: 9,
        plantItemName: '苏秀9号',
        industry: '蔬菜',
        year: 2025,
        area: 120,
        yield: 66,
        outputValue: 18,
        memo: null,
      },
    ],
    total: 1,
  })
  mocks.plantsList.mockResolvedValue({
    items: [
      {
        id: 9,
        name: '苏秀9号',
        categoryId: 1,
        categoryName: '蔬菜',
        unitValue: '万元',
        unitYield: '斤',
        sortOrder: 3,
        year: 2025,
        outputValue: 18,
        yield: 66,
        memo: '主栽品种',
      },
    ],
    total: 1,
  })
  mocks.geoTree.mockResolvedValue([{ id: 3, name: '城东片', children: [] }])
  mocks.surveysSave.mockResolvedValue(null)
  mocks.plantsSave.mockResolvedValue(null)
})

describe('品种管理页:品种普查页签', () => {
  it('列表渲染地理域/品种/产业/年度', async () => {
    renderPage(<VarietyPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })

    await waitFor(() => expect(screen.getByText('苏秀9号')).toBeTruthy())
    expect(screen.getByText('城东片')).toBeTruthy()
    expect(screen.getByText('蔬菜')).toBeTruthy()
    expect(screen.getByText('2025')).toBeTruthy()
  })

  it('产业必填:留空拦截不发请求', async () => {
    renderPage(<VarietyPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('苏秀9号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增品种普查/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    expect(await screen.findByText('产业不能为空')).toBeTruthy()
    expect(mocks.surveysSave).not.toHaveBeenCalled()
  })

  it('新增普查:保存体经共享组装(id=0 新增),成功后清窗', async () => {
    renderPage(<VarietyPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('苏秀9号')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /新增品种普查/ }))
    const dialog = await screen.findByRole('dialog')
    // 产业是必选下拉(字段序:地理域/品种/产业),打开后选"蔬菜";选项挂在 body 门户
    fireEvent.mouseDown(within(dialog).getAllByRole('combobox')[2]!)
    await userEvent.click(await screen.findByTitle('蔬菜'))
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))

    await waitFor(() => expect(mocks.surveysSave).toHaveBeenCalled())
    expect(mocks.surveysSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: 0, industry: '蔬菜', year: 2025 }),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(mocks.success).toHaveBeenCalledWith('保存成功')
  })

  it('删除确认文案回退链:品种名优先', async () => {
    renderPage(<VarietyPage />, {
      permissions: ['censusSurvey:add', 'censusSurvey:edit', 'censusSurvey:delete'],
    })
    await waitFor(() => expect(screen.getByText('苏秀9号')).toBeTruthy())

    await userEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]!)
    expect(await screen.findByText('确认删除「苏秀9号」?')).toBeTruthy()
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /删\s*除/ }),
    )
    await waitFor(() => expect(mocks.surveysRemove).toHaveBeenCalledWith(21))
    expect(mocks.success).toHaveBeenCalledWith('删除成功')
  })
})

describe('品种管理页:品种库页签', () => {
  async function gotoPlantTab() {
    renderPage(<VarietyPage />, {
      permissions: [
        'censusCatalog:list',
        'censusCatalog:add',
        'censusCatalog:edit',
        'censusCatalog:delete',
      ],
    })
    await waitFor(() => expect(screen.getByText('苏秀9号')).toBeTruthy())
    await userEvent.click(screen.getByRole('tab', { name: '品种库' }))
    await screen.findByText('主栽品种')
  }

  it('关键词输入随查询提交', async () => {
    await gotoPlantTab()

    await userEvent.type(screen.getByPlaceholderText('品种名称'), '苏秀')
    await userEvent.click(screen.getByRole('button', { name: /查\s*询/ }))
    await waitFor(() =>
      expect(mocks.plantsList).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyword: '苏秀' }),
        expect.anything(),
      ),
    )
  })

  it('品种编辑保留类别、单位和排序，类别管理可达', async () => {
    await gotoPlantTab()
    await userEvent.click(screen.getByRole('button', { name: /编\s*辑/ }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() =>
      expect(mocks.plantsSave).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryId: 1,
          unitValue: '万元',
          unitYield: '斤',
          sortOrder: 3,
        }),
      ),
    )
    await userEvent.click(screen.getByRole('tab', { name: '品种类别' }))
    expect(await screen.findByText('新增类别')).toBeTruthy()
  })
  it('新增品种:名称必填,保存体空数值折算 null', async () => {
    await gotoPlantTab()

    await userEvent.click(screen.getByRole('button', { name: /新增品种/ }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    expect(await screen.findByText('品种名称不能为空')).toBeTruthy()
    expect(mocks.plantsSave).not.toHaveBeenCalled()

    await userEvent.type(within(dialog).getAllByRole('textbox')[0]!, '南粳46')
    await userEvent.click(within(dialog).getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(mocks.plantsSave).toHaveBeenCalled())
    expect(mocks.plantsSave).toHaveBeenCalledWith({
      id: 0,
      name: '南粳46',
      year: null,
      outputValue: null,
      yield: null,
      categoryId: 0,
      unitValue: '',
      unitYield: '',
      sortOrder: 0,
      memo: '',
    })
  })
})
