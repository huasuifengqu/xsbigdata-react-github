import { screenKeys } from '@shared/api/queries'
import { useQuery } from '@tanstack/react-query'
import { screenApi } from '../../api/screen'

// 温度固定一位小数(模块级缓存,等价原 toFixed(1);locale 钉 en-US 保持"."小数点)
const FMT_1DP = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/**
 * 大屏天气条:放在各屏内容流首行(非 absolute),
 * 30 分钟自刷新,失败静默(不渲染)。
 */
export function ScreenWeatherBar() {
  const weather = useQuery({
    queryKey: screenKeys.weather(),
    queryFn: ({ signal }) => screenApi.weather(signal),
    refetchInterval: 30 * 60_000,
    retry: false,
  })
  const w = weather.data
  if (!w) return null
  // 类型声明为 number,但来源接口缺字段时运行期会是 undefined,先落回 0 防 toFixed 崩溃
  const temperature = Number(w.temperature ?? 0)
  const humidity = Number(w.humidity ?? 0)
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: 2,
        flexShrink: 0,
      }}
    >
      {/* 标题单行省略:overflow/ellipsis/nowrap */}
      <div
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontFamily: 'cursive',
          fontWeight: 600,
          color: '#fdf9cc',
          fontSize: 20,
          lineHeight: 1.2,
        }}
      >
        移动5G+智慧农业
      </div>
      <div
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontSize: 13,
          lineHeight: 1.2,
          color: 'rgba(209,250,229,0.8)',
        }}
      >
        {w.city} {w.text} {FMT_1DP.format(temperature)}°C · 湿度{humidity}% · {w.wind}
      </div>
    </div>
  )
}
