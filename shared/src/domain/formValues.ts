/**
 * 配置驱动表单值的中立类型(R3-3):web 端 EntityFormDialog/CrudListPage 的 FormValues
 * (web/src/types/form.ts)在 domain 层的同构镜像——domain 不反向 import 皮层源码,
 * 结构等价即可互换。提交映射纯函数(输入表单值,输出写请求体)以此为入参形状。
 */

/** 表单控件可产出的基本形态(可安全字符串化/JSON 序列化)。 */
export type FormValue = string | number | boolean | null | (string | number)[]

/** 表单值的键值袋形态。 */
export type FormValues = Record<string, FormValue>
