import dayjs from 'dayjs'

/** 展示用日期(2026-09-19);空值(后端可为 null/'')显示占位符。 */
export function formatDate(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const d = dayjs(value)
  return d.isValid() ? d.format('YYYY-MM-DD') : placeholder
}

/** 展示用日期时间(2026-09-19 08:30)。 */
export function formatDateTime(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const d = dayjs(value)
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm') : placeholder
}

/** 短格式日期时间(MM-DD HH:mm,IM 会话流用)。 */
export function formatShortDateTime(value: string | null | undefined, placeholder = '-'): string {
  if (!value) return placeholder
  const d = dayjs(value)
  return d.isValid() ? d.format('MM-DD HH:mm') : placeholder
}
