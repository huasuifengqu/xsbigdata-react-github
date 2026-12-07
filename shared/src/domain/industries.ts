/**
 * 七大产业字典单点(R3-2):名称清单、贴图标定白名单、产业子页路径码三张表同源于此,
 * 与老系统 YF-PRO 口径一致(普查/统计/产业屏通用)。原 perms.ts INDUSTRIES、
 * admin.ts FARMLAND_INDUSTRIES、screen.ts INDUSTRY_META 三份手写退役为别名。
 * domain 层红线:零 UI 库 import、零 IO(由守卫脚本钉死)。
 */

/** 七大产业名称(业务口径的"产业"主键)。 */
export const INDUSTRY_NAMES = Object.freeze([
  '粮油',
  '蔬菜',
  '茶果',
  '花卉',
  '水产',
  '种业',
  '中药',
] as const)

export type IndustryName = (typeof INDUSTRY_NAMES)[number]

/** 每个产业的子页路径码，由 Record 检查产业名是否齐全。 */
export const INDUSTRY_CODE_BY_NAME = Object.freeze({
  粮油: 'liangyou',
  蔬菜: 'shucai',
  茶果: 'chaguo',
  花卉: 'huahui',
  水产: 'shuichan',
  种业: 'zhongye',
  中药: 'zhongcaoyao',
} satisfies Record<IndustryName, string>)

/** 按产业屏路由参数查找中文名，迭代顺序沿用产业名称清单。 */
export const INDUSTRY_META: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(INDUSTRY_NAMES.map((name) => [INDUSTRY_CODE_BY_NAME[name], name] as const)),
)
