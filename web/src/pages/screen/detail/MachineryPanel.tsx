import { screenApi } from '@/api/screen'
import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { Centered } from '../parts'
import { smallBtnStyle } from './styles'

/**
 * 无人农机代登整幅嵌入(R3-4 拆解自 IndustryDetailScreen.tsx,逐字段搬运):
 * 粮油 agri 页签整幅 iframe;沙箱按域动态计算。
 */
export function MachineryPanel() {
  const view = useQuery({
    queryKey: screenKeys.machineryViewUrl(),
    queryFn: ({ signal }) => screenApi.machinery.viewUrl(signal),
    retry: false,
  })
  const [reloadFlag, setReloadFlag] = useState(0)
  // 最后一道闸:仅放行 http(s)(代登地址来自外部平台,配置污染时挡住 javascript:/data: 伪协议)
  const rawUrl = view.data?.url
  const url = rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : null
  const sandbox =
    url && new URL(url, window.location.origin).origin !== window.location.origin
      ? 'allow-scripts allow-same-origin allow-forms'
      : 'allow-scripts allow-forms'
  return (
    <div style={{ position: 'relative', flexGrow: 1 }}>
      <button
        type="button"
        onClick={() => setReloadFlag((n) => n + 1)}
        style={{
          ...smallBtnStyle(false, '#bdeee0', '#2c6e5c'),
          position: 'absolute',
          top: 8,
          right: 8,
          zIndex: 5,
        }}
      >
        刷新
      </button>
      {view.isError ? (
        <Centered>无人农机平台暂不可用,请稍后重试</Centered>
      ) : !url ? (
        <Centered>正在获取代登地址…</Centered>
      ) : (
        <iframe
          key={reloadFlag}
          src={url}
          title="无人农机监控"
          sandbox={sandbox}
          allow="fullscreen"
          referrerPolicy="no-referrer"
          loading="lazy"
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block',
            background: '#000',
          }}
        />
      )}
    </div>
  )
}
