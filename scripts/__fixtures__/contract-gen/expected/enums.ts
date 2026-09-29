// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 枚举单源：components.schemas 全部枚举 schema（外加生成器 ENUM_FALLBACKS 兜底条目）的档位清单与联合类型。

/** 后端 C# 枚举经 JsonStringEnumConverter（无命名策略）按 .NET 枚举名 PascalCase 直出，
 * 档位清单以此处为准；消费侧 Record<枚举, …> 穷尽映射表随新增档位自动编译报错。
 * 标注“兜底”的条目来自生成器 ENUM_FALLBACKS（openapi 暂缺该取值面的 enum 标注），
 * 后端补标注后即回归文档直出。 */

export const ActorKindValues = ["system", "employee"] as const

export type ActorKind = (typeof ActorKindValues)[number]

/** 类别码:由后端枚举经 JsonStringEnumConverter 序列化而来 */
export const PlotCategoryValues = ["official", "workOrder12345"] as const

export type PlotCategory = (typeof PlotCategoryValues)[number]

export const RenderEnumNullableValues = ["a", "b"] as const

export type RenderEnumNullable = (typeof RenderEnumNullableValues)[number]

export const ReviewStateValues = ["draft", "approving", "approved", "rejected"] as const

export type ReviewState = (typeof ReviewStateValues)[number]
