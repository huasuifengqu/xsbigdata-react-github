/**
 * 展示格式化(原生 Intl,零依赖):解析用 new Date,Number.isNaN(getTime()) 判非法回落
 * 占位符(与原实现 isValid 口径一致);Intl 缺省即本地时区,与原实现缺省格式化一致,
 * 不传 timeZone。DateTimeFormat / RelativeTimeFormat 实例均模块级缓存(实例化较重,
 * 避免每次调用重建);DateTimeFormat 字段值经 formatToParts 按类型取用,
 * 不依赖 CLDR 的字段拼接顺序。
 */

// en-CA 的年月日为补零形态;小时配 h23 档(缺省 h12 会混入 dayPeriod 字段且 0 点有歧义)
const dateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** 规范字段集(各值均为补零字符串)。 */
interface DateParts {
  readonly year: string
  readonly month: string
  readonly day: string
  readonly hour: string
  readonly minute: string
}

/** 解析并按字段类型取值;非法串返回 null,由调用方回落占位符。 */
function toDateParts(value: string | Date): DateParts | null {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  const parts = dateTimeFormatter.formatToParts(date)
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? ''
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  }
}

/** 展示用日期(2026-09-19);空值(后端可为 null/'')显示占位符。 */
export function formatDate(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const p = toDateParts(value)
  return p ? `${p.year}-${p.month}-${p.day}` : placeholder
}

/** 展示用日期时间(2026-09-19 08:30)。 */
export function formatDateTime(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const p = toDateParts(value)
  return p ? `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` : placeholder
}

/** 短格式日期时间(MM-DD HH:mm,IM 会话流用)。 */
export function formatShortDateTime(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const p = toDateParts(value)
  return p ? `${p.month}-${p.day} ${p.hour}:${p.minute}` : placeholder
}

// zh-CN 相对时间实例(numeric:'auto':-1/-2 天折叠为「昨天/前天」等自然形态);
// 实例化较重,与上方 DateTimeFormat 同一套模块级缓存口径
const relativeTimeFormatter = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'auto' })

// 相对时间分档阈值(毫秒):1 分钟内出「刚刚」,分钟/小时/天逐档,≥7 天回落绝对日期
const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000
const DAY_MS = 86_400_000
const WEEK_MS = 7 * DAY_MS

/**
 * 展示用相对时间(刚刚/5分钟前/3小时前/前天/3天前),≥7 天回落 YYYY-MM-DD 日期定式。
 * 差值带符号交给 RelativeTimeFormat:过去出「N 前」,未来时刻自然出「N 后」;
 * 档位用绝对值判、数值用 Math.trunc 取整(不四舍五入,防 59.6 分钟档出「60分钟前」)。
 */
export function formatRelativeTime(value: string | number | Date, placeholder = '-'): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return placeholder
  const diffMs = date.getTime() - Date.now()
  const absMs = Math.abs(diffMs)
  if (absMs < MINUTE_MS) return '刚刚'
  if (absMs < HOUR_MS) {
    return relativeTimeFormatter.format(Math.trunc(diffMs / MINUTE_MS), 'minute')
  }
  if (absMs < DAY_MS) {
    return relativeTimeFormatter.format(Math.trunc(diffMs / HOUR_MS), 'hour')
  }
  if (absMs < WEEK_MS) {
    return relativeTimeFormatter.format(Math.trunc(diffMs / DAY_MS), 'day')
  }
  const parts = toDateParts(date)
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : placeholder
}
