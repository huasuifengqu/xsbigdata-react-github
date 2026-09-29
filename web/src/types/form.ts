/**
 * 表单值的中立类型(独立于组件/API 层,两侧均可安全导入):
 * 限定为表单控件可产出的基本形态,可安全字符串化/JSON 序列化。
 */
export type FormValue = string | number | boolean | null | (string | number)[]
export type FormValues = Record<string, FormValue>
