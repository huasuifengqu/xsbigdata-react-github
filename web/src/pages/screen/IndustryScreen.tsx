import { censusApi, type EntityRow } from '@/api/census'
import { useAuthStore } from '@/stores/auth'
import { Table, Modal } from 'antd'
import { INDUSTRIES, PERMS } from '@/api/perms'

import { INDUSTRY_META, screenApi } from '@/api/screen'

import { AutoScroll } from '@/components/AutoScroll'

import { registerXishanMap } from '@/lib/xishanMap'

import { censusKeys, screenKeys } from '@shared/api/queries'

import { PauseCircleOutlined, PlayCircleOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'

import { useEffect, useMemo, useState, type CSSProperties } from 'react'

import { ChartBox, Centered, Panel } from './parts'

import { ScreenWeatherBar } from './ScreenWeatherBar'
import './IndustryEntities.css'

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

const filterStyle: CSSProperties = {
  background: 'rgba(8,35,29,0.9)',
  color: '#bdeee0',
  border: '1px solid #2c6e5c',
  borderRadius: 4,
  padding: '2px 6px',
  fontSize: 'clamp(12px, 0.8vw, 18px)',
}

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
  const regions = overview.data?.areaRegions ?? []
  const [region, setRegion] = useState<number>()
  const defaultId = regions[0]?.geographyId
  const regionId = regions.find((r) => r.geographyId === region)?.geographyId ?? defaultId
  const useDefaultArea = regionId === defaultId
  const regionAreas = useQuery({
    queryKey: screenKeys.regionAreas(regionId),
    queryFn: ({ signal }) => screenApi.statistics.industryAreas(signal, regionId),
    enabled: !useDefaultArea,
  })
  const areaData = useDefaultArea ? overview.data?.industryAreas : regionAreas.data
  const yieldTrend = useQuery({
    queryKey: screenKeys.industryYield(yieldIndustry),
    queryFn: ({ signal }) => screenApi.statistics.industryYields(yieldIndustry, signal),
  })
  const unit = yieldTrend.data?.[0]?.unit
  const rankings = overview.data?.outputRankings ?? []
  const rankingYear = rankings[0]?.year
  const yearLabel =
    rankingYear && rankings.every((r) => r.year === rankingYear) ? `${rankingYear}年` : ''

  return (
    <div
      style={{
        position: 'relative',
        height: '100%',
        // border-box:否则竖向 padding(8.9vh+1.6vh)会叠加在 100% 之外,把底部产业图标条顶出视口
        boxSizing: 'border-box',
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
          <LandPie data={overview.data?.landProportions ?? []} />
        </Panel>
        <Panel
          title="产业面积(亩)"
          style={{ height: '34%', flexGrow: 0 }}
          extra={
            regions.length > 0 && (
              <select
                aria-label="产业面积地区"
                value={regionId}
                onChange={(e) => setRegion(Number(e.target.value))}
                style={filterStyle}
              >
                {regions.map((r) => (
                  <option key={r.geographyId} value={r.geographyId}>
                    {r.name}
                  </option>
                ))}
              </select>
            )
          }
        >
          {(useDefaultArea ? overview.isError : regionAreas.isError) ? (
            <Centered>产业面积加载失败</Centered>
          ) : (
            <IndustryAreasBar data={areaData ?? []} />
          )}
        </Panel>
        <Panel
          title={unit ? `产业产量(${unit})` : '产业产量'}
          style={{ flexGrow: 1, minHeight: 0 }}
          extra={
            <select
              aria-label="产业产量分类"
              value={yieldIndustry}
              onChange={(e) => setYieldIndustry(e.target.value)}
              style={filterStyle}
            >
              {INDUSTRIES.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          }
        >
          {yieldTrend.isError ? (
            <Centered>产业产量加载失败</Centered>
          ) : yieldTrend.isPending ? (
            <Centered>加载中…</Centered>
          ) : (
            <YieldLine data={yieldTrend.data} unit={unit ?? ''} />
          )}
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
            // 路由入口用 Link(渲染原生 <a href>):中键/新标签打开/复制链接/焦点环免费,
            // 键盘激活由原生锚点承载,无需 role/tabIndex/手写键盘激活
            <Link
              key={code}
              to="/screen/industry/$type"
              params={{ type: code }}
              title={`${name}产业详情`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
                textDecoration: 'none',
              }}
            >
              <HoverImg
                src={INDUSTRY_ICON_SRC[code] ?? ''}
                alt={name}
                style={{ height: '10vh', width: '10vh' }}
              />
              <div style={{ fontSize: 'clamp(14px, 1.6vh, 24px)', color: 'rgba(209,250,229,0.9)' }}>
                {name}
              </div>
            </Link>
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
        <Panel title={`${yearLabel}产业产值排行(万元)`} style={{ flexGrow: 1 }}>
          <OutputRankBar data={rankings} />
        </Panel>
      </div>
    </div>
  )
}

function LandPie({ data }: { data: { town: string; area: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'item', formatter: '{b}:{c} 亩({d}%)' },
      series: [
        {
          type: 'pie',
          radius: '64%',
          startAngle: 145,
          labelLine: { length: 8, length2: 6 },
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
      tooltip: { trigger: 'axis', formatter: '{b0}: {c0} 亩' },
      grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: data.map((d) => d.industry),
        axisLabel: { color: '#8fd8c6', fontSize: 11, interval: 0 },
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

function YieldLine({ data, unit }: { data: { year: number; yield: number }[]; unit: string }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: {
        trigger: 'axis',
        renderMode: 'richText' as const,
        formatter: `{b0}年 {c0} ${unit}`,
      },
      grid: { left: 8, right: 12, top: 36, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: data.map((d) => String(d.year)),
        axisLabel: { color: '#8fd8c6', fontSize: 11, interval: 0 },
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
          smooth: false,
          data: data.map((d) => d.yield),
          lineStyle: { color: '#45e0b0', width: 2 },
          itemStyle: { color: '#45e0b0' },
        },
      ],
    }
  }, [data, unit])
  return <ChartBox option={option} />
}

function OutputRankBar({ data }: { data: { industry: string; outputValue: number }[] }) {
  const option = useMemo(() => {
    if (data.length === 0) return null
    return {
      tooltip: { trigger: 'axis', formatter: '{b0}: {c0} 万元' },
      grid: { left: 12, right: 72, top: 10, bottom: 8, containLabel: true },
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
          label: { show: true, position: 'right', color: '#ffd76e', formatter: '{c} 万元' },
        },
      ],
    }
  }, [data])
  return <ChartBox option={option} />
}

// 老库 YF-COMPANY 字典。接口也可能直接返回中文名称。
const ENTITY_CARDS = [
  ['COMPANY1', '高新企业'],
  ['COMPANY2', '龙头企业'],
  ['COMPANY3', '家庭农场'],
  ['COMPANY4', '农业合作社'],
  ['COMPANY5', '绿色食品'],
  ['COMPANY6', '有机认证'],
] as const

type EntitySelection = { label: string } & (
  | { entityType: string }
  | { industry: string; geographyId: number }
)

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
  const canList = useAuthStore((s) => s.me?.permissions.includes(PERMS.censusEntity.list))
  const [selection, setSelection] = useState<EntitySelection | null>(null)
  const [focused, setFocused] = useState(false)
  const dist = data?.entitiesDistribution
  // 老版只展示有名称的产业、地区。没有镇域的档案仍保留在下方分类统计中。
  const groups = useMemo(
    () =>
      INDUSTRIES.map((industry) => ({
        industry,
        rows: dist?.byGeography.filter((row) => row.industry === industry && row.name.trim()) ?? [],
      })).filter((group) => group.rows.length > 0),
    [dist],
  )
  const [hovering, setHovering] = useState(false)
  const [paused, setPaused] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => setPaused(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  if (!dist) return <Centered>加载中…</Centered>
  const action = paused ? '播放经营主体信息' : '暂停经营主体信息'
  return (
    <>
      <button
        type="button"
        aria-label={action}
        title={action}
        onClick={() => setPaused(!paused)}
        style={{
          position: 'absolute',
          right: 2,
          top: -28,
          zIndex: 2,
          background: 'transparent',
          color: '#8fd8c6',
          fontSize: 18,
          width: 30,
          height: 28,
          border: 0,
          cursor: 'pointer',
        }}
      >
        {paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
      </button>
      <div className="entity-board">
        <div
          className="entity-ticker"
          onMouseEnter={() => setHovering(true)}
          onMouseLeave={() => setHovering(false)}
          onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
          }}
        >
          {groups.length ? (
            <AutoScroll
              speed={12.5}
              playback={paused || hovering || focused || selection ? 'paused' : 'running'}
              style={{ position: 'absolute', inset: 0 }}
            >
              {(copy: boolean) =>
                groups.map(({ industry, rows }) => (
                  <section className="entity-category" key={industry}>
                    <h3>
                      <span>{industry}</span>
                    </h3>
                    <div className="entity-town-grid">
                      {rows.map(({ geographyId, name, count }) => (
                        <button
                          key={geographyId}
                          type="button"
                          disabled={!canList}
                          tabIndex={copy ? -1 : undefined}
                          title={`${industry} · ${name} ${count}`}
                          onClick={() =>
                            setSelection({ industry, geographyId, label: `${industry} · ${name}` })
                          }
                        >
                          <span>{name}</span>
                          <strong>{count}</strong>
                        </button>
                      ))}
                    </div>
                  </section>
                ))
              }
            </AutoScroll>
          ) : (
            <Centered>暂无经营主体分布</Centered>
          )}
        </div>
        <div role="group" aria-label="经营主体分类汇总" className="entity-totals">
          {ENTITY_CARDS.map(([code, label]) => {
            const item = data?.entitiesStats.find(
              (s) => s.entityType === code || s.entityType === label,
            )
            return (
              <button
                type="button"
                key={code}
                disabled={!canList}
                onClick={() => setSelection({ entityType: item?.entityType ?? code, label })}
              >
                <span>{label}</span>
                <strong>{item?.count ?? 0}</strong>
                <span>{code === 'COMPANY6' ? '项' : '家'}</span>
              </button>
            )
          })}
        </div>
      </div>
      {selection && canList && (
        <EntityList selection={selection} onClose={() => setSelection(null)} />
      )}
    </>
  )
}

function EntityList({ selection, onClose }: { selection: EntitySelection; onClose: () => void }) {
  const [page, setPage] = useState(1)
  const { label, ...filters } = selection
  const list = useQuery({
    queryKey: [...censusKeys.entities(), 'screen', filters, page],
    queryFn: ({ signal }) =>
      censusApi.entities.list({ page, pageSize: 10, state: true, ...filters }, signal),
  })
  return (
    <Modal
      title={label + ' · 经营主体明细'}
      open
      width="min(950px, 90vw)"
      onCancel={onClose}
      footer={null}
    >
      {list.isError ? (
        '经营主体列表加载失败'
      ) : (
        <Table<EntityRow>
          loading={list.isPending}
          rowKey="id"
          size="small"
          dataSource={list.data?.items ?? []}
          scroll={{ y: '55vh' }}
          pagination={{
            current: page,
            pageSize: 10,
            showSizeChanger: false,
            total: list.data?.total ?? 0,
            onChange: setPage,
          }}
          columns={[
            { title: '主体名称', dataIndex: 'name' },
            { title: '镇街', dataIndex: 'geographyName' },
            { title: '品种', dataIndex: 'varieties' },
            { title: '品牌', dataIndex: 'brand' },
            { title: '级别', dataIndex: 'level' },
          ]}
        />
      )}
    </Modal>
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
