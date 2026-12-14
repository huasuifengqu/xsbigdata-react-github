import type { MapPoint } from '@/api/screen'

/** 老站的全景机位是外部播放页，不是 HLS 流。只接受已使用的 HTTPS 播放站。 */
export function vrLink(p: MapPoint) {
  if (p.category !== 'camera' || !p.value) return null
  try {
    const url = new URL(p.value.trim())
    return url.origin === 'https://wx.vzan.com' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}
