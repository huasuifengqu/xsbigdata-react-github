/**
 * 七大产业字典单点(R3-2):名称清单、贴图标定白名单、产业子页路径码三张表同源于此,
 * 与老系统 YF-PRO 口径一致(普查/统计/产业屏通用)。原 perms.ts INDUSTRIES、
 * admin.ts FARMLAND_INDUSTRIES、screen.ts INDUSTRY_META 三份手写退役为别名。
 * domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 七大产业名称(业务口径的"产业"主键)。 */
export const INDUSTRY_NAMES = ['粮油', '蔬菜', '茶果', '花卉', '水产', '种业', '中药'] as const

export type IndustryName = (typeof INDUSTRY_NAMES)[number]

/** 产业子页路径码(产业屏子页 path 段):code → 中文名。 */
export const INDUSTRY_META: Record<string, string> = {
  liangyou: '粮油',
  shucai: '蔬菜',
  chaguo: '茶果',
  huahui: '花卉',
  shuichan: '水产',
  zhongye: '种业',
  zhongcaoyao: '中药',
}

/** 中文名 → 路径码反查(由 INDUSTRY_META 派生,键的穷尽性由 Record<IndustryName> 编译期约束)。 */
export const INDUSTRY_CODE_BY_NAME = Object.fromEntries(
  Object.entries(INDUSTRY_META).map(([code, name]) => [name, code]),
) as Record<IndustryName, string>
