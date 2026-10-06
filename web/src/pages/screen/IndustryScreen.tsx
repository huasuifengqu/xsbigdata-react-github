import { INDUSTRIES } from '@/api/perms'

import { INDUSTRY_META, screenApi } from '@/api/screen'

import { AutoScroll } from '@/components/AutoScroll'

import { registerXishanMap } from '@/lib/xishanMap'

import { screenKeys } from '@shared/api/queries'

import { keyActivator } from '@shared/utils/a11y'

import { useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'

import { ChartBox, Centered, Panel } from './parts'

import { ScreenWeatherBar } from './ScreenWeatherBar'

/** 七产业入口图标(种业为 webp,其余 avif)。 */
const INDUSTRY_ICON_SRC: Record<string, string> = {
  liangyou: '/img/screen/liangyou.avif',
  shucai: '/img/screen/shucai.avif',
  chaguo: '/img/screen/chaguo.avif',
  huahui: '/img/screen/huahui.avif',
  shuichan: '/img/screen/shuichan.avif',
  zhongye: '/img/screen/zhongye.webp',
  zhongcaoyao: '/img/screen/zhongcaoyao.avif',
}

/** 大屏色板(AntV 系)。 */
const PALETTE = [
  '#5B8FF9',
  '#5AD8A6',
  '#F6BD16',
  '#E8684A',
  '#6DC8EC',
  '#9270CA',
  '#FF9D4D',
  '#5D7092',
  '#269A99',
]
const TOWN_PALETTE = [
  '#2fbf8f',
  '#45e0b0',
  '#39d0a4',
  '#2c9e77',
  '#5ad8a6',
  '#269a99',
  '#34c78f',
  '#1f8a68',
  '#4ad9a8',
]
const PARK_PALETTE = [
  '#5B8FF9',
  '#F6BD16',
  '#E8684A',
  '#6DC8EC',
  '#9270CA',
  '#FF9D4D',
  '#5D7092',
  '#f2c9a0',
]

const isTown = (name: string) => !(name.includes('园') || name.includes('示范区'))

/** 大屏图标悬停放大:hover 时 scale(1.1),0.15s 过渡。 */
function HoverImg({
  src,
  alt,
  title,
  onClick,
  style,
}: {
  src: string
  alt: string
  title?: string
  onClick?: () => void
  style?: CSSProperties
}) {
  const [hover, setHover] = useState(false)
  const img = (
    <img
      src={src}
      alt={alt}
      title={title}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        objectFit: 'contain',
        transition: 'transform 0.15s',
        transform: hover ? 'scale(1.1)' : 'none',
        ...style,
      }}
    />
  )
  if (!onClick) return img
  return (
    <button
      type="button"
      onClick={onClick}
      onKeyDown={keyActivator(onClick)}
      style={{
        padding: 0,
        border: 'none',
        background: 'none',
        cursor: 'pointer',
        display: 'inline-flex',
      }}
    >
      {img}
    </button>
  )
}

/** 产业大屏主页:左(农用地/产业面积/产业产量)中(geo 地图 + 屏入口)右(主体信息/产值排行),底部七产业入口。 */
export function IndustryScreen() {
  const navigate = useNavigate()
  const overview = useQuery({
    queryKey: screenKeys.overview(),
    queryFn: ({ signal }) => screenApi.statistics.screenOverview(signal),
  })
  const [yieldIndustry, setYieldIndustry] = useState('粮油')
  const yieldTrend = useQuery({
    queryKey: screenKeys.industryYield(yieldIndustry),
    queryFn: ({ signal }) => screenApi.statistics.annualTrends(yieldIndustry, signal),
  })

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        display: 'flex',
        gap: '0.65vw',
        padding: '8.9vh 0.8vw 1.6vh',
      }}
    >
      {/* 左上角天气条:绝对定位于 padding 区,不占栏空间 */}
      <div style={{ position: 'absolute', left: '1vw', top: '1.6vh', zIndex: 10 }}>
        <ScreenWeatherBar />
      </div>

      {/* 左栏:农用地分布 / 产业面积 / 产业产量 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '23.5%',
          flexShrink: 0,
          gap: '0.9vh',
        }}
      >
        <Panel title="农用地分布(亩)" style={{ height: '31%', flexGrow: 0 }}>
          <LandRose data={overview.data?.landProportions ?? []} />
        </Panel>
        <Panel title="产业面积(亩)" style={{ height: '34%', flexGrow: 0 }}>
          <IndustryAreasBar data={overview.data?.industryAreas ?? []} />
        </Panel>
        <Panel
          title="产业产量(吨)"
          style={{ flexGrow: 1, minHeight: 0 }}
          extra={
            <select
              value={yieldIndustry}
              onChange={(e) => setYieldIndustry(e.target.value)}
              style={{
                background: 'rgba(8,35,29,0.9)',
                color: '#bdeee0',
                border: '1px solid #2c6e5c',
                borderRadius: 4,
                padding: '2px 6px',
              }}
            >
              {INDUSTRIES.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          }
        >
          <YieldLine data={yieldTrend.data ?? []} />
        </Panel>
      </div>

      {/* 中栏:分镇地图(自适应)+ 产业图标栏(13vh 条带) */}
      <div
        style={{ display: 'flex', flexDirection: 'column', minWidth: 0, flexGrow: 1, gap: '0.9vh' }}
      >
        <div style={{ position: 'relative', flexGrow: 1, minHeight: 0 }}>
          {/* 右上角工具入口 */}
          <div
            style={{
              position: 'absolute',
              top: 12,
              right: 16,
              zIndex: 10,
              display: 'flex',
              gap: 20,
            }}
          >
            <HoverImg
              src="/img/screen/entry-device.svg"
              alt="设备信息"
              title="设备信息大屏"
              onClick={() => void navigate({ to: '/screen/device' })}
              style={{ height: '6.5vh', filter: 'drop-shadow(0 0 5px rgba(69,224,176,0.4))' }}
            />
            <HoverImg
              src="/img/screen/entry-power.svg"
              alt="综合用电"
              title="综合用电大屏"
              onClick={() => void navigate({ to: '/screen/power' })}
              style={{ height: '6.5vh', filter: 'drop-shadow(0 0 5px rgba(69,224,176,0.4))' }}
            />
          </div>
          <ScreenMap />
        </div>
        <div
          style={{
            height: '13vh',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-around',
          }}
        >
          {Object.entries(INDUSTRY_META).map(([code, name]) => (
            <div
              key={code}
              role="button"
              tabIndex={0}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
              }}
              title={`${name}产业详情`}
              onClick={() =>
                void navigate({ to: '/screen/industry/$type', params: { type: code } })
              }
              onKeyDown={keyActivator(() => {
                void navigate({ to: '/screen/industry/$type', params: { type: code } })
              })}
            >
              <HoverImg
                src={INDUSTRY_ICON_SRC[code] ?? ''}
                alt={name}
                style={{ height: '10vh', width: '10vh' }}
              />
              <div style={{ fontSize: 'clamp(14px, 1.6vh, 24px)', color: 'rgba(209,250,229,0.9)' }}>
                {name}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 右栏:经营主体信息 / 产业产值排行 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '23.5%',
          flexShrink: 0,
          gap: '0.9vh',
        }}
      >
        <Panel title="经营主体信息" style={{ height: '57%', flexGrow: 0 }}>
          <EntitiesPanel data={overview.data} />
        </Panel>
        <Panel title="产业产值排行(万)" style={{ flexGrow: 1 }}>
          <OutputRankBar data={overview.data?.outputRankings ?? []} />
        </Panel>
      </div>
    </div>
  )
}

function LandRose({ data }: { data: { town: string; area: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'item', formatter: '{b}:{c} 亩({d}%)' },
      series: [
        {
          type: 'pie',
          roseType: 'radius',
          radius: ['28%', '70%'],
          data: data.map((d, i) => ({
            name: d.town,
            value: d.area,
            itemStyle: { color: PALETTE[i % PALETTE.length] },
          })),
          label: { color: '#8fd8c6', fontSize: 11 },
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} />
}

function IndustryAreasBar({ data }: { data: { industry: string; area: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b0}: {c0}' },
      grid: { left: 40, right: 12, top: 20, bottom: 24 },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.industry),
        axisLabel: { color: '#8fd8c6', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: '#8fd8c6', fontSize: 10 },
        splitLine: { lineStyle: { color: '#163f35' } },
      },
      series: [
        {
          type: 'bar',
          data: data.map((d, i) => ({
            value: d.area,
            itemStyle: { color: PALETTE[i % PALETTE.length] },
          })),
          barMaxWidth: 22,
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} />
}

function YieldLine({ data }: { data: { year: number; yield: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b0}: {c0} 吨' },
      grid: { left: 40, right: 12, top: 20, bottom: 24 },
      xAxis: {
        type: 'category',
        data: data.map((d) => String(d.year)),
        axisLabel: { color: '#8fd8c6', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        scale: true,
        axisLabel: { color: '#8fd8c6', fontSize: 10 },
        splitLine: { lineStyle: { color: '#163f35' } },
      },
      series: [
        {
          type: 'line',
          smooth: true,
          data: data.map((d) => d.yield),
          lineStyle: { color: '#45e0b0', width: 2 },
          itemStyle: { color: '#45e0b0' },
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} />
}

function OutputRankBar({ data }: { data: { industry: string; outputValue: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b0}: {c0}' },
      grid: { left: 70, right: 50, top: 10, bottom: 16 },
      xAxis: {
        type: 'value',
        axisLabel: { color: '#8fd8c6', fontSize: 10 },
        splitLine: { lineStyle: { color: '#163f35' } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: data.map((d) => d.industry),
        axisLabel: { color: '#bdeee0', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          data: data.map((d) => d.outputValue),
          itemStyle: { color: '#45e0b0', borderRadius: [0, 8, 8, 0] },
          barMaxWidth: 14,
          label: { show: true, position: 'right', color: '#ffd76e', formatter: '{c} 万' },
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} />
}

function EntitiesPanel({
  data,
}: {
  data:
    | {
        entitiesDistribution: {
          byIndustry: { industry: string; count: number }[]
          byGeography: { geographyId: number; name: string; industry: string; count: number }[]
        }
        entitiesStats: { entityType: string; count: number }[]
      }
    | null
    | undefined
}) {
  const dist = data?.entitiesDistribution
  if (!dist) return <Centered>加载中…</Centered>
  return (
    <AutoScroll style={{ position: 'absolute', inset: 0, padding: 8 }}>
      {dist.byIndustry.map((g) => (
        <div key={g.industry}>
          <div style={{ fontSize: 12, fontWeight: 600, color: '#45e0b0', marginBottom: 4 }}>
            {g.industry}({g.count})
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }}>
            {dist.byGeography
              .filter((b) => b.industry === g.industry)
              .map((b) => (
                <div
                  key={`${b.geographyId}-${b.industry}`}
                  style={{ fontSize: 11, color: '#bdeee0' }}
                >
                  {b.name} <span style={{ color: '#ffd76e' }}>{b.count}</span>
                </div>
              ))}
          </div>
        </div>
      ))}
      <div
        style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, paddingTop: 8 }}
      >
        {['高新企业', '龙头企业', '家庭农场', '农业合作社', '绿色食品', '有机认证'].map((label) => (
          <div
            key={label}
            style={{
              textAlign: 'center',
              backgroundColor: 'rgba(44,110,92,0.35)',
              borderRadius: 4,
              padding: '4px 0',
            }}
          >
            <div style={{ fontSize: 11, color: '#bdeee0' }}>{label}(家)</div>
            <div style={{ fontSize: 18, color: '#ffd76e' }}>
              {data?.entitiesStats.find((s) => s.entityType === label)?.count ?? 0}
            </div>
          </div>
        ))}
      </div>
    </AutoScroll>
  )
}

/** 中栏 geo 地图:单层渲染全量 17 feature,镇绿系/园区彩色,特殊标签错位。 */
function ScreenMap() {
  const [features, setFeatures] = useState<{ name: string }[] | null>(null)
  useEffect(() => {
    let alive = true
    registerXishanMap()
      .then((geoJson) => {
        if (alive) setFeatures(geoJson.features.map((f) => ({ name: f.properties.name })))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const option = useMemo(() => {
    if (!features) return null
    return {
      geo: {
        map: 'xishan',
        roam: false,
        layoutCenter: ['50%', '48%'],
        layoutSize: '82%',
        label: {
          show: true,
          color: '#d7fff2',
          fontSize: 13,
          textBorderColor: '#08231d',
          textBorderWidth: 2,
          layout: { hideOverlap: true },
        },
        itemStyle: {
          areaColor: 'rgba(24,122,94,0.25)',
          borderColor: '#39d0a4',
          borderWidth: 1.5,
          shadowColor: 'rgba(57,208,164,0.5)',
          shadowBlur: 12,
        },
        // 镇用绿系 40% 透明、园区彩色;特殊示范区标签错位
        regions: features.map((f, i) => ({
          name: f.name,
          itemStyle: {
            areaColor: isTown(f.name)
              ? `${TOWN_PALETTE[i % TOWN_PALETTE.length]}66`
              : PARK_PALETTE[i % PARK_PALETTE.length],
          },
          label: {
            offset:
              f.name === '翠屏山农业示范区'
                ? [0, 18]
                : f.name === '种子种苗示范区'
                  ? [0, -10]
                  : [0, 0],
          },
        })),
        emphasis: { disabled: true },
      },
      series: [],
    }
  }, [features])

  return <ChartBox option={option} loadingText="地图加载中…" />
}
