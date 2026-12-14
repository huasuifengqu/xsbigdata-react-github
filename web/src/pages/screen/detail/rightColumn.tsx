import { vrLink } from './vrLink'
import { ICON_VALVE_ON, ICON_VALVE_OFF } from '@/lib/industryCharts'
import { PERMS } from '@/api/perms'
import {
  screenApi,
  type ControlDevice,
  type MapPoint,
  type MonitorNodeLike,
  type YieldRow,
} from '@/api/screen'
import { AutoScroll } from '@/components/AutoScroll'
import { useAuthStore } from '@/stores/auth'
import { useHlsPlayer } from '@/hooks/useHlsPlayer'
import { yieldBarOption } from '@/lib/industryCharts'
import { toast } from '@/stores/toast'
import { apiErrorMessage } from '@shared/api/http'
import { screenKeys } from '@shared/api/queries'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo, useState, useRef, useEffect } from 'react'

import { ChartBox, Centered, Panel } from '../parts'

/** 环境统计行(SensorStatRow 的表视角最小形状,@/api/screen 行型结构兼容)。 */
interface EnvRow {
  name: string
  unit: string | null
  latest: number | null
  max: number | null
  min: number | null
  avg: number | null
}

// 数值格式化统一走模块级缓存的 Intl.NumberFormat(审查 §3.8 收口散落 toFixed/Math.round):
// locale 钉 en-US 保证小数点恒为"."与原 toFixed 输出逐字节一致;NaN 双方都输出"NaN",兜底同语义
/** 固定两位小数(等价原 toFixed(2))。 */
const FMT_2DP = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
/** 最多两位小数(等价原 Math.round(v*100)/100)。 */
const FMT_MAX_2DP = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })

/**
 * 详情右栏(R3-4 拆解自 IndustryDetailScreen.tsx):粮油支线为环境/水土双表 + 远程控制,
 * 通用支线为实时读数表(行点击选中传感器)+ 品种产量预测 + 远程控制;自取数。
 */
export function DetailRightColumn({
  industry,
  isZy,
  isLiangyou,
  children,
  onCamera,
}: {
  industry: string
  isZy: boolean
  isLiangyou: boolean
  children?: React.ReactNode
  onCamera: (point: MapPoint) => void
}) {
  const points = useQuery({
    queryKey: screenKeys.points(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.mapPoints(industry, signal),
    enabled: !isZy && !isLiangyou,
  })
  const cameras = points.data?.filter((p) => p.category === 'camera') ?? []
  const controlDevices = useQuery({
    queryKey: screenKeys.ctrl(industry),
    refetchInterval: 15000,
    queryFn: ({ signal }) => screenApi.industryScreen.controlDevices(industry, signal),
  })
  const environment = useQuery({
    queryKey: screenKeys.environment(),
    queryFn: ({ signal }) => screenApi.industryScreen.environment(signal),
    enabled: isLiangyou,
  })
  const soilMonthly = useQuery({
    queryKey: screenKeys.soilMonthly(),
    queryFn: ({ signal }) => screenApi.industryScreen.soilMonthly(signal),
    enabled: isLiangyou,
  })
  const forecast = useQuery({
    queryKey: screenKeys.forecast(industry),
    queryFn: ({ signal }) => screenApi.statistics.industryYields(industry, signal, true),
    enabled: !isZy && !isLiangyou,
  })

  return (
    <div className="industry-side">
      {isLiangyou ? (
        <>
          <EnvTable
            title="环境实时数据"
            rows={environment.data ?? []}
            loading={environment.isPending}
          />
          <EnvTable
            title="水土数据月统计"
            rows={soilMonthly.data ?? []}
            loading={soilMonthly.isPending}
          />
          <ControlDevicesCard
            devices={controlDevices.data ?? []}
            type="rice"
            failed={controlDevices.isError}
            loading={controlDevices.isPending}
          />
        </>
      ) : (
        <>
          {children}
          {!isZy && (
            <CameraPanel
              cameras={cameras}
              failed={points.isError}
              loading={points.isPending}
              onCamera={onCamera}
            />
          )}
          {!isZy && (
            <Panel title="品种产量预测">
              {forecast.isError ? (
                <Centered>产量预测加载失败</Centered>
              ) : forecast.isPending ? (
                <Centered>加载中…</Centered>
              ) : (
                <YieldBar data={forecast.data} />
              )}
            </Panel>
          )}
          <ControlDevicesCard
            type={isZy ? 'greenhouse' : 'table'}
            devices={controlDevices.data ?? []}
            failed={controlDevices.isError}
            loading={controlDevices.isPending}
          />
        </>
      )}
    </div>
  )
}

function CameraPanel({
  cameras,
  failed,
  loading,
  onCamera,
}: {
  cameras: MapPoint[]
  failed: boolean
  loading: boolean
  onCamera: (p: MapPoint) => void
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  const playable = (p?: MapPoint) => !!p?.value?.trim().match(/^https?:\/\/[^?#]+\.m3u8(?:[?#]|$)/i)
  const preferred = playable(cameras[1]) ? 1 : Math.max(0, cameras.findIndex(playable))
  const index = chosen != null && cameras[chosen] ? chosen : preferred
  const camera = cameras[index]
  return (
    <Panel title="区域视频监控">
      {camera ? (
        <div className="region-video">
          <div className="video-chooser">
            <select
              aria-label="区域摄像机"
              value={index}
              onChange={(e) => setChosen(Number(e.target.value))}
            >
              {cameras.map((p, i) => (
                <option key={i} value={i}>
                  {p.name}
                </option>
              ))}
            </select>
            {vrLink(camera) ? null : (
              <button type="button" disabled={!camera.value} onClick={() => onCamera(camera)}>
                放大查看
              </button>
            )}
          </div>
          <div className="region-view">
            {vrLink(camera) ? (
              <Centered>
                <button type="button" onClick={() => onCamera(camera)}>
                  查看 VR 全景
                </button>
              </Centered>
            ) : (
              <LivePreview key={index + String(camera.value)} camera={camera} />
            )}
          </div>
        </div>
      ) : (
        <Centered>{failed ? '监控加载失败' : loading ? '加载中…' : '暂无监控点位'}</Centered>
      )}
    </Panel>
  )
}

function LivePreview({ camera }: { camera: MapPoint }) {
  const { videoRef, error, autoplayBlocked, resume } = useHlsPlayer(camera.value)
  if (error)
    return (
      <Centered>
        <span className="video-error">
          {error.startsWith('监控流播放失败')
            ? '暂时无法播放，请检查设备是否在线或切换机位。'
            : error}
        </span>
      </Centered>
    )
  return (
    <>
      <video ref={videoRef} aria-label={camera.name} controls muted autoPlay playsInline />
      {autoplayBlocked && (
        <Centered>
          <button type="button" onClick={resume}>
            点击播放
          </button>
        </Centered>
      )}
    </>
  )
}

export function ReadingsTable({
  nodes,
  node,
  activeId,
  loading,
  failed,
  onNode,
  onSelect,
}: {
  nodes: MonitorNodeLike[]
  node: MonitorNodeLike | undefined
  activeId: number | undefined
  loading: boolean
  failed: boolean
  onNode: (name: string) => void
  onSelect: (id: number) => void
}) {
  return (
    <Panel
      title={
        <div className="reading-title">
          <span>环境实时数据</span>
          {node && (
            <select
              aria-label="监测节点"
              value={node.name}
              onChange={(event) => onNode(event.target.value)}
            >
              {nodes.map((n, i) => (
                <option key={i} value={n.name}>
                  {n.name}
                </option>
              ))}
            </select>
          )}
        </div>
      }
    >
      {node?.sensors.length ? (
        <ReadingRows key={node.name} node={node} activeId={activeId} onSelect={onSelect} />
      ) : (
        <Centered>{failed ? '节点加载失败' : loading ? '加载中…' : '暂无读数'}</Centered>
      )}
    </Panel>
  )
}

/** 表头固定，只有内容超出可视区才滚动，操作时保留当前行。 */
function ReadingRows({
  node,
  activeId,
  onSelect,
}: {
  node: MonitorNodeLike
  activeId: number | undefined
  onSelect: (id: number) => void
}) {
  const scroll = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = scroll.current
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let dwell = 36
    const timer = window.setInterval(() => {
      if (el.scrollHeight <= el.clientHeight || el.matches(':hover,:focus-within')) return
      if (dwell > 0) {
        dwell--
        return
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
        el.scrollTop = 0
        dwell = 36
        return
      }
      el.scrollTop++
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) dwell = 36
    }, 55)
    return () => window.clearInterval(timer)
  }, [])
  return (
    <div ref={scroll} className="industry-list">
      <table className="readings">
        <thead>
          <tr>
            <th>传感器</th>
            <th>上报数值</th>
            <th>单位</th>
            <th>上报时间</th>
          </tr>
        </thead>
        <tbody>
          {node.sensors.map((s) => {
            const time = s.time ? formatDateTime(s.time) : null
            return (
              <tr
                key={s.id}
                className={activeId === s.id ? 'selected' : ''}
                onClick={() => onSelect(s.id)}
              >
                <td>
                  <button type="button" aria-pressed={activeId === s.id}>
                    {s.name}
                  </button>
                </td>
                <td>{s.latest == null ? '—' : FMT_2DP.format(s.latest)}</td>
                <td>{s.unit || '—'}</td>
                <td title={time ?? '近24小时无上报'}>
                  {time ? (
                    <>
                      {time.slice(0, 10)}
                      <br />
                      {s.time?.slice(11, 19) || time.slice(11)}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function EnvTable({ title, rows, loading }: { title: string; rows: EnvRow[]; loading: boolean }) {
  const num = (v: number | null) => (v == null ? '—' : FMT_MAX_2DP.format(v))
  return (
    <Panel title={title}>
      <div
        style={{
          position: 'absolute',
          inset: '3px 6px 6px',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="stat-row stat-head">
          <span>名称</span>
          <span>最大值</span>
          <span>最小值</span>
          <span>均值</span>
          <span>实时值</span>
        </div>
        {loading ? (
          <Centered>加载中…</Centered>
        ) : !rows.length ? (
          <Centered>暂无数据</Centered>
        ) : (
          <AutoScroll style={{ flexGrow: 1, minHeight: 0 }}>
            {rows.map((r, i) => (
              <div key={r.name + i} className="stat-row" title={r.name + ' ' + (r.unit ?? '')}>
                <span>{r.name}</span>
                {[r.max, r.min, r.avg, r.latest].map((v, j) => (
                  <span key={j} title={num(v) + (r.unit ?? '')}>
                    {num(v)}
                  </span>
                ))}
              </div>
            ))}
          </AutoScroll>
        )}
      </div>
    </Panel>
  )
}

function YieldBar({ data }: { data: YieldRow[] }) {
  const option = useMemo(() => yieldBarOption(data), [data])
  return <ChartBox option={option} />
}

function controlImage(d: ControlDevice) {
  const kind = /卷膜|内网|外网|保温|遮阳/.test(d.name)
    ? 'roller'
    : /风机|循环/.test(d.name)
      ? 'fan'
      : /水墙|湿帘/.test(d.name)
        ? 'curtain'
        : null
  return kind
    ? '/img/screen/farmland/legacy-' + kind + (d.onOff ? '-on' : '-off') + '.png'
    : d.onOff
      ? ICON_VALVE_ON
      : ICON_VALVE_OFF
}
function ControlDevicesCard({
  type,
  devices,
  loading,
  failed,
}: {
  type: 'rice' | 'greenhouse' | 'table'
  devices: ControlDevice[]
  loading: boolean
  failed: boolean
}) {
  const canControl = useAuthStore((s) => s.me?.permissions.includes(PERMS.controller.control))
  const cmd = useMutation({
    mutationFn: ({ id, order }: { id: number; order: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP' }) =>
      screenApi.industryScreen.valveCommand(id, order),
    onSuccess: () => toast.success('控制命令已提交'),
    onError: (e) => toast.error(apiErrorMessage(e, '下发失败')),
  })
  return (
    <Panel title="设备远程控制">
      {devices.length === 0 ? (
        <Centered>{failed ? '设备加载失败' : loading ? '加载中…' : '暂无可控设备'}</Centered>
      ) : type !== 'table' ? (
        <div className="industry-list control-grid">
          {[...devices]
            .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
            .map((d) => (
              <div key={d.id} className="control-tile">
                <div title={d.name}>
                  <img width={28} height={28} alt={d.onOff ? '开' : '关'} src={controlImage(d)} />
                  <span>{d.name}</span>
                </div>
                <div>
                  {canControl ? (
                    <>
                      <button
                        type="button"
                        className={d.onOff ? 'active' : ''}
                        disabled={cmd.isPending}
                        onClick={() => cmd.mutate({ id: d.id, order: 'AC-OPEN' })}
                      >
                        开
                      </button>
                      <button
                        type="button"
                        className={!d.onOff ? 'active' : ''}
                        disabled={cmd.isPending}
                        onClick={() => cmd.mutate({ id: d.id, order: 'AC-CLOSE' })}
                      >
                        关
                      </button>
                      {type === 'rice' && (
                        <button
                          type="button"
                          disabled={cmd.isPending}
                          onClick={() => cmd.mutate({ id: d.id, order: 'AC-STOP' })}
                        >
                          停
                        </button>
                      )}
                    </>
                  ) : (
                    <span>{d.onOff ? '开' : '关'}（只读）</span>
                  )}
                </div>
              </div>
            ))}
        </div>
      ) : (
        <div className="industry-list">
          <table className="controls">
            <thead>
              <tr>
                <th>设备名称</th>
                <th>状态</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {[...devices]
                .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
                .map((d) => (
                  <tr key={d.id}>
                    <td title={d.plotName ?? undefined}>{d.name}</td>
                    <td className={d.onOff ? 'device-on' : ''}>{d.onOff ? '开' : '关'}</td>
                    <td>
                      {canControl ? (
                        <>
                          <button
                            type="button"
                            disabled={cmd.isPending}
                            onClick={() => cmd.mutate({ id: d.id, order: 'AC-OPEN' })}
                          >
                            打开
                          </button>
                          <button
                            type="button"
                            disabled={cmd.isPending}
                            onClick={() => cmd.mutate({ id: d.id, order: 'AC-CLOSE' })}
                          >
                            关闭
                          </button>
                        </>
                      ) : (
                        '只读'
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
