import type { FormValues } from './formValues'

/**
 * 普查域提交映射单点(R3-3):品种普查/品种库 upsert 表单值 → 保存请求体的纯函数,
 * 逐字段搬运自 web/src/pages/census/variety/index.tsx 两个页签的内联组装(零行为变化)。
 * domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 品种普查保存体(VarietySurveyRow upsert):id=0 表示新增,行 id 表示编辑。
 * 返回形状为对象字面量类型(可隐式获得索引签名),直接流入 censusApi.surveys.save(FormValues)。 */
export function toVarietySurveyBody(values: FormValues, id: number) {
  return {
    id,
    geographyId: values.geographyId || null,
    plantItemId: values.plantItemId || null,
    industry: String(values.industry ?? ''),
    year: Number(values.year ?? 0),
    area: Number(values.area ?? 0),
    yield: Number(values.yield ?? 0),
    outputValue: Number(values.outputValue ?? 0),
    sortOrder: 0,
    memo: String(values.memo ?? ''),
  } satisfies Record<string, FormValues[string]>
}

/** 品种库保存体(PlantItemRow upsert):id=0 表示新增,行 id 表示编辑。
 * 边界口径:year/outputValue/yield 为 null 或空串时存 null(数值可空档),
 * 其余值(含 undefined)原样进 Number——与页面内联三元逐字等同。 */
export function toVarietyPlantBody(values: FormValues, id: number) {
  return {
    id,
    name: String(values.name ?? ''),
    year: values.year === null || values.year === '' ? null : Number(values.year),
    outputValue:
      values.outputValue === null || values.outputValue === '' ? null : Number(values.outputValue),
    yield: values.yield === null || values.yield === '' ? null : Number(values.yield),
    categoryId: Number(values.categoryId ?? 0),
    unitYield: String(values.unitYield ?? ''),
    unitValue: String(values.unitValue ?? ''),
    sortOrder: Number(values.sortOrder ?? 0),
    memo: String(values.memo ?? ''),
  } satisfies Record<string, FormValues[string]>
}
