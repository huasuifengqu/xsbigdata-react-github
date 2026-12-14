import { describe, expect, it } from 'vitest'

import { toVarietyPlantBody, toVarietySurveyBody } from './census'

/**
 * 品种普查/品种库提交映射单测(R3-3):钉住空值(undefined/null/空串)与
 * 数值强制转换的边界——与页面原内联三元逐字等同,口径漂移先在这里红。
 */

describe('toVarietySurveyBody', () => {
  it('新增(id=0)且空表单:可空外键落 null,数值档落 0,文本档落空串', () => {
    expect(toVarietySurveyBody({}, 0)).toEqual({
      id: 0,
      geographyId: null,
      plantItemId: null,
      industry: '',
      year: 0,
      area: 0,
      yield: 0,
      outputValue: 0,
      sortOrder: 0,
      memo: '',
    })
  })

  it('编辑(id=行 id)且全字段:逐字段落值', () => {
    expect(
      toVarietySurveyBody(
        {
          geographyId: 3,
          plantItemId: 9,
          industry: '粮油',
          year: 2025,
          area: 120.5,
          yield: 80,
          outputValue: 240,
          memo: '示范田',
        },
        17,
      ),
    ).toEqual({
      id: 17,
      geographyId: 3,
      plantItemId: 9,
      industry: '粮油',
      year: 2025,
      area: 120.5,
      yield: 80,
      outputValue: 240,
      sortOrder: 0,
      memo: '示范田',
    })
  })

  it('空串外键折叠为 null(与页面 `values.geographyId || null` 同口径)', () => {
    const body = toVarietySurveyBody({ geographyId: '', plantItemId: '' }, 0)
    expect(body.geographyId).toBeNull()
    expect(body.plantItemId).toBeNull()
  })
})

describe('toVarietyPlantBody', () => {
  it('新增(id=0)且表单空档(name 空串/数值档 null):name/memo 落空串,数值可空档落 null', () => {
    expect(
      toVarietyPlantBody({ name: '', year: null, outputValue: null, yield: null, memo: '' }, 0),
    ).toEqual({
      id: 0,
      name: '',
      year: null,
      outputValue: null,
      yield: null,
      categoryId: 0,
      unitYield: '',
      unitValue: '',
      sortOrder: 0,
      memo: '',
    })
  })

  it('编辑(id=行 id)且全字段:逐字段落值', () => {
    expect(
      toVarietyPlantBody(
        {
          name: '南粳46',
          year: 2024,
          outputValue: 55.5,
          yield: 600,
          memo: '主栽品种',
          categoryId: 12,
          unitYield: '吨',
          unitValue: '万元',
          sortOrder: 8,
        },
        8,
      ),
    ).toEqual({
      id: 8,
      name: '南粳46',
      year: 2024,
      outputValue: 55.5,
      yield: 600,
      categoryId: 12,
      unitYield: '吨',
      unitValue: '万元',
      sortOrder: 8,
      memo: '主栽品种',
    })
  })

  it('空串与 null 等同处理:数值可空档折叠为 null', () => {
    const body = toVarietyPlantBody({ name: 'X', year: '', outputValue: null, yield: '' }, 1)
    expect(body.year).toBeNull()
    expect(body.outputValue).toBeNull()
    expect(body.yield).toBeNull()
  })

  it('undefined 不在原三元射程:进 Number() 落 NaN(忠实保留页面原行为,零行为变化)', () => {
    const body = toVarietyPlantBody({ name: 'X' }, 1)
    expect(Number.isNaN(body.year as number)).toBe(true)
    expect(Number.isNaN(body.outputValue as number)).toBe(true)
    expect(Number.isNaN(body.yield as number)).toBe(true)
  })
})
