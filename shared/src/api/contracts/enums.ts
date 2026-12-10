// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 枚举单源：components.schemas 全部枚举 schema（外加生成器 ENUM_FALLBACKS 兜底条目）的档位清单与联合类型。

/** 后端 C# 枚举经 JsonStringEnumConverter（无命名策略）按 .NET 枚举名 PascalCase 直出，
 * 档位清单以此处为准；消费侧 Record<枚举, …> 穷尽映射表随新增档位自动编译报错。
 * 标注“兜底”的条目来自生成器 ENUM_FALLBACKS（openapi 暂缺该取值面的 enum 标注），
 * 后端补标注后即回归文档直出。 */

export const AlertNotifyStateValues = ["Pending", "Sent", "Failed", "Skipped"] as const

export type AlertNotifyState = (typeof AlertNotifyStateValues)[number]

export const AlertTargetTypeValues = ["Sensor", "Controller", "Camera", "AgriMachine", "Sync"] as const

export type AlertTargetType = (typeof AlertTargetTypeValues)[number]

export const AlertTypeValues = ["OverUpper", "BelowLower", "Offline", "Fault"] as const

export type AlertType = (typeof AlertTypeValues)[number]

export const DeviceCategoryValues = ["Sensor", "Controller", "Comm", "Dvr", "Camera"] as const

export type DeviceCategory = (typeof DeviceCategoryValues)[number]

export const DeviceOnlineStateValues = ["Online", "Alarm", "Offline"] as const

export type DeviceOnlineState = (typeof DeviceOnlineStateValues)[number]

export const DeviceScreenFreshnessStatusValues = ["Fresh", "Stale", "NoRecentData", "NeverReported", "NoDevice"] as const

export type DeviceScreenFreshnessStatus = (typeof DeviceScreenFreshnessStatusValues)[number]

export const MenuTypeValues = ["Directory", "Page", "Button"] as const

export type MenuType = (typeof MenuTypeValues)[number]

export const PortalMessageSenderValues = ["User", "Staff", "Expert"] as const

export type PortalMessageSender = (typeof PortalMessageSenderValues)[number]

export const PortalProjectItemStatusValues = ["Pending", "Approved", "Withdrawn", "Rejected"] as const

export type PortalProjectItemStatus = (typeof PortalProjectItemStatusValues)[number]

export const PortalSupplyCategoryValues = ["Land", "FarmInput", "Product", "Logistics", "Labor", "Machinery", "Other"] as const

export type PortalSupplyCategory = (typeof PortalSupplyCategoryValues)[number]

export const PortalSupplyStatusValues = ["PendingReview", "Published", "Rejected", "Withdrawn"] as const

export type PortalSupplyStatus = (typeof PortalSupplyStatusValues)[number]

export const PortalUserLevelValues = ["Enterprise", "Personal", "Expert"] as const

export type PortalUserLevel = (typeof PortalUserLevelValues)[number]

export const PortalUserStatusValues = ["Pending", "Approved", "Rejected"] as const

export type PortalUserStatus = (typeof PortalUserStatusValues)[number]
