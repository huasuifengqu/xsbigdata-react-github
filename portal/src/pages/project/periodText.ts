import { formatDate } from '@shared/utils/format'

export const periodText = (s: string | null, e: string | null) =>
  `${formatDate(s, '不限')} ~ ${formatDate(e, '不限')}`
