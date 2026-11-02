import { PERMS } from '@/api/perms'
import { screenApi, type ControlDevice, type MonitorNodeLike, type TrendRow } from '@/api/screen'
import { AutoScroll } from '@/components/AutoScroll'
import { Can } from '@/components/Can'
import { yieldBarOption } from '@/lib/industryCharts'
import { toast } from '@/stores/toast'
import { apiErrorMessage } from '@shared/api/http'
import { screenKeys } from '@shared/api/queries'
import { formatDateTime } from '@shared/utils/format'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { ChartBox, Centered, Panel } from '../parts'
import { smallBtnStyle, tdStyle, TH_STYLE } from './styles'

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
  onSelectSensor,
}: {
  industry: string
  isZy: boolean
  isLiangyou: boolean
  onSelectSensor: (s: { id: number; name: string; unit: string | null }) => void
}) {
  const mapNodes = useQuery({
    queryKey: screenKeys.nodes(industry),
    queryFn: ({ signal }) => screenApi.industryScreen.mapNodes({ industry }, signal),
  })
  const controlDevices = useQuery({
    queryKey: screenKeys.ctrl(industry),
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
  const trends = useQuery({
    queryKey: screenKeys.trends(industry),
    queryFn: ({ signal }) => screenApi.statistics.annualTrends(industry, signal),
    enabled: !isZy && !isLiangyou,
  })

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        width: '23.5%',
        flexShrink: 0,
        minHeight: 0,
      }}
    >
      {isLiangyou ? (
        <>
          <EnvTable
            title="环境实时数据(近 24h)"
            rows={environment.data ?? []}
            loading={environment.isPending}
          />
          <EnvTable
            title="水土数据月统计(本月)"
            rows={soilMonthly.data ?? []}
            loading={soilMonthly.isPending}
          />
          <ControlDevicesCard devices={controlDevices.data ?? []} threeState={false} />
        </>
      ) : (
        <>
          <ReadingsTable nodes={mapNodes.data ?? []} onSelect={onSelectSensor} />
          {!isZy && (
            <Panel title="品种产量预测(吨)">
              <YieldBar data={trends.data ?? []} />
            </Panel>
          )}
          <ControlDevicesCard devices={controlDevices.data ?? []} threeState={false} />
        </>
      )}
    </div>
  )
}

function ReadingsTable({
  nodes,
  onSelect,
}: {
  nodes: MonitorNodeLike[]
  onSelect: (s: { id: number; name: string; unit: string | null }) => void
}) {
  const rows = nodes.flatMap((n) =>
    n.sensors.filter((s) => s.latest != null).map((s) => ({ n, s })),
  )
  return (
    <Panel title="环境实时数据">
      <div style={{ position: 'absolute', inset: 0, overflow: 'auto', padding: 4 }}>
        {/* 紧凑原生表格:sticky 表头,行点击选择传感器 */}
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={TH_STYLE}>传感器</th>
              <th style={TH_STYLE}>数值</th>
              <th style={TH_STYLE}>单位</th>
              <th style={TH_STYLE}>时间</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s }) => (
              <tr
                key={s.id}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelect({ id: s.id, name: s.name, unit: s.unit })}
              >
                <td style={tdStyle('#bdeee0')}>{s.name}</td>
                <td style={tdStyle('#ffd76e')}>
                  {s.latest != null ? FMT_2DP.format(s.latest) : null}
                </td>
                <td style={tdStyle('#bdeee0')}>{s.unit ?? ''}</td>
                <td style={tdStyle('#8fd8c6')}>{formatDateTime(s.time)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Centered>暂无读数</Centered>}
      </div>
    </Panel>
  )
}

function EnvTable({ title, rows, loading }: { title: string; rows: EnvRow[]; loading: boolean }) {
  const num = (v: number | null) => (v != null ? FMT_MAX_2DP.format(v) : '-')
  return (
    <Panel title={title}>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            paddingLeft: 8,
            paddingRight: 8,
            paddingTop: 3.2,
            paddingBottom: 3.2,
            flexShrink: 0,
            color: '#8fd8c6',
            fontSize: 11,
            borderBottom: '1px solid #163f35',
          }}
        >
          <div style={{ flexGrow: 1, minWidth: 0 }}>名称</div>
          <div style={{ width: 52, textAlign: 'right' }}>最大</div>
          <div style={{ width: 48, textAlign: 'right' }}>最小</div>
          <div style={{ width: 56, textAlign: 'right' }}>均值</div>
          <div style={{ width: 48, textAlign: 'right' }}>实时</div>
        </div>
        {loading ? (
          <Centered>加载中…</Centered>
        ) : rows.length === 0 ? (
          <Centered>暂无数据</Centered>
        ) : (
          <AutoScroll style={{ flexGrow: 1, minHeight: 0 }}>
            {rows.map((r) => (
              <div
                key={r.name}
                style={{
                  display: 'flex',
                  paddingLeft: 8,
                  paddingRight: 8,
                  paddingTop: 3.2,
                  paddingBottom: 3.2,
                  color: '#bdeee0',
                  fontSize: 11,
                  borderBottom: '1px solid rgba(22,63,53,0.6)',
                }}
              >
                <div
                  style={{
                    flexGrow: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {r.name}
                </div>
                <div style={{ width: 52, textAlign: 'right', color: '#ffd76e' }}>{num(r.max)}</div>
                <div style={{ width: 48, textAlign: 'right', color: '#ffd76e' }}>{num(r.min)}</div>
                <div style={{ width: 56, textAlign: 'right' }}>{num(r.avg)}</div>
                <div style={{ width: 48, textAlign: 'right', color: '#ffd76e' }}>
                  {num(r.latest)}
                </div>
              </div>
            ))}
          </AutoScroll>
        )}
      </div>
    </Panel>
  )
}

function YieldBar({ data }: { data: TrendRow[] }) {
  const option = useMemo(() => yieldBarOption(data), [data])
  return <ChartBox option={option} />
}

function ControlDevicesCard({
  devices,
  threeState,
}: {
  devices: ControlDevice[]
  threeState: boolean
}) {
  const cmd = useMutation({
    mutationFn: ({ id, order }: { id: number; order: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP' }) =>
      screenApi.industryScreen.valveCommand(id, order),
    onSuccess: () => {
      toast.success('控制命令已提交')
    },
    onError: (e) => toast.error(apiErrorMessage(e, '下发失败')),
  })
  return (
    <Panel title="设备远程控制">
      <Can permission={PERMS.controller.control}>
        {/* 滚动条弱化:细滚动条,半透明青绿滑块 */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'auto',
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            scrollbarWidth: 'thin',
            scrollbarColor: 'rgba(69,224,176,0.28) transparent',
          }}
        >
          {devices.length === 0 && <Centered>暂无可控设备</Centered>}
          {devices.map((d) => (
            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flexGrow: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    color: '#bdeee0',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {d.name}
                </div>
                <div
                  style={{
                    fontSize: 10,
                    color: '#8fd8c6',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {d.plotName}
                </div>
              </div>
              {/* 开/关按钮:当前态实心(绿/橙语义色),另一态描边;禁用降透明度。
                  大屏保留一键直发是裁定(R6 复审):投屏场景要求操作快,防误触依赖
                  pending 禁用 + 服务端幂等仲裁 + 5s 轮询回显;二次确认仅监控中心有 */}
              <button
                type="button"
                disabled={cmd.isPending}
                onClick={() => void cmd.mutateAsync({ id: d.id, order: 'AC-OPEN' })}
                style={{
                  ...smallBtnStyle(d.onOff, '#2e7d32'),
                  ...(cmd.isPending ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                }}
              >
                开
              </button>
              <button
                type="button"
                disabled={cmd.isPending}
                onClick={() => void cmd.mutateAsync({ id: d.id, order: 'AC-CLOSE' })}
                style={{
                  ...smallBtnStyle(!d.onOff, '#ed6c02'),
                  ...(cmd.isPending ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                }}
              >
                关
              </button>
              {threeState && (
                <button
                  type="button"
                  disabled={cmd.isPending}
                  onClick={() => void cmd.mutateAsync({ id: d.id, order: 'AC-STOP' })}
                  style={{
                    ...smallBtnStyle(false, 'rgba(0,0,0,0.87)', 'rgba(0,0,0,0.23)'),
                    ...(cmd.isPending ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
                  }}
                >
                  停
                </button>
              )}
            </div>
          ))}
        </div>
      </Can>
    </Panel>
  )
}
