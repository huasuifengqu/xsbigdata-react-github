// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 视图层窄化助手：所有域 guards 模块的 type 导出都经 Narrowed 投影类型层产物。


/** STJ 的 OpenAPI 导出器把 int32/int64/double/decimal 一律导成 `number | string` 保守联合
 * （防 IEEE-754 精度损失），而本仓运行期序列化恒为 JSON number（未开数字转字符串）。
 * 叶子处把该联合收窄回 number，与手写时代的 z.number() 类型口径一致；
 * 纯 string / string|null 等不含数字档的联合原样保留。 */
export type NormNum<T> = [number] extends [T] ? Exclude<T, string> : T

/** 深度窄化：对象是同态映射，readonly 属性修饰自动保留，`-?` 把类型层对"未声明 required 的
 * 实体 schema"给出的可选属性收回必填（后端未配 DefaultIgnoreCondition，null 恒序列化，
 * 响应属性运行期一律在场）；叶子走 NormNum。数组投影成**可变**数组：视图类型要流入
 * useState/antd dataSource 等可变槽位（手写时代即如此），只读纪律由类型层
 * （schema.d.ts 的 readonly 产物）承担，不在视图层复述。
 * 判档一律用 [T] 元组形式关掉分布律：number|string 必须作为整份联合送进 NormNum
 * 才能判出"含数字档"，逐成员分布会把 string 档原样放行，收窄就此失效。
 * `X | null` 形的属性（可空对象/数组）先剥 null 档、窄化其余、再拼回——
 * 不剥的话整份联合进不了数组/对象分支，可空字段的内层就原样漏过。 */
export type Narrowed<T> =
  [T] extends [readonly (infer U)[]] ? Narrowed<U>[] :
  [null] extends [T] ? Narrowed<Exclude<T, null>> | null :
  [T] extends [object] ? { [K in keyof T]-?: Narrowed<T[K]> } :
  NormNum<T>

/** 在场宽容视图：O 指定的字段改成可缺省（键类型由生成器按字段 schema 展开，跨 schema
 * 的引用走各模块别名——别名自身的在场宽容随引用传递），其余字段保持 Narrowed 形状。
 * 仅供生成器的 presence-loose 白名单使用——守卫对这些字段放过"整个键缺席"，视图类型
 * 必须同侧放宽，谓词与类型才不互相说谎。键映射的分支仍是同态映射，
 * 非 O 字段的 readonly 修饰原样保留。 */
export type Loose<T, O> = {
  [K2 in keyof T as K2 extends keyof O ? never : K2]-?: T[K2]
} & {
  [K2 in keyof O]?: O[K2]
}
