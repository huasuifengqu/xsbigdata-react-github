import { Tag } from 'antd'

/** 设备在线状态展示(Online 在线 / Alarm 报警 / Offline 离线;未知回退)。 */
const STATE_META: Record<string, { label: string; color?: 'success' | 'error' }> = {
  Online: { label: '在线', color: 'success' },
  Alarm: { label: '报警', color: 'error' },
  Offline: { label: '离线' },
}

export function OnlineStateChip({ state }: { state: unknown }) {
  const item = typeof state === 'string' ? STATE_META[state] : undefined
  if (!item) return <Tag>未知</Tag>
  // exactOptionalPropertyTypes:color 可选,条件展开代替显式 undefined
  return <Tag {...(item.color ? { color: item.color } : {})}>{item.label}</Tag>
}
