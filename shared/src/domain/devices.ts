import type { FormValues } from './formValues'

/**
 * 设备台账提交映射单点(R3-3):CrudListPage 泛型站的 toBody 配置收敛到 domain——
 * 传感器台账的表单字段与写体字段一一对应(无转换、无附加键),映射即浅拷贝,
 * 逐字搬运自 web/src/pages/device/sensor/index.tsx 的 `toBody={(values) => ({ ...values })}`
 * (零行为变化)。domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 传感器表单值 → 保存写请求体(浅拷贝:保持与原内联展开同款的"新对象、同键值"语义)。 */
export function toSensorBody(values: FormValues): FormValues {
  return { ...values }
}
