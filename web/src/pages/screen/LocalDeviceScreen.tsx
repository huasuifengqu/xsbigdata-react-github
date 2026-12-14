import { PERMS } from '@/api/perms'
import { Can } from '@/components/Can'
import { Modal, Table } from 'antd'
import { localDeviceApi as api } from '@/api/local-device'
import { screenKeys } from '@shared/api/queries'
import { formatDateTime } from '@shared/utils/format'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useState } from 'react'
import { ChartBox, Centered, Panel } from './parts'
import { ScreenWeatherBar } from './ScreenWeatherBar'
import './LocalDeviceScreen.css'

const refresh = 60000
const key = screenKeys.localDevice
export function LocalDeviceScreen() {
  const [base, setBase] = useState('')
  const [picked, setPicked] = useState<number>()
  const [date, setDate] = useState('')
  const overview = useQuery({
    queryKey: key('overview'),
    queryFn: ({ signal }) => api.overview(signal),
    refetchInterval: refresh,
  })
  const devices = useQuery({
    queryKey: key('devices'),
    queryFn: ({ signal }) => api.devices(signal),
    refetchInterval: refresh,
  })
  const all = devices.data ?? []
  const rows = all.filter((r) => !base || r.baseName === base)
  const selected =
    rows.find((r) => r.id === picked) ??
    rows.find((r) => !r.latestTime.startsWith('0001')) ??
    rows[0]
  const stats = overview.data
  return (
    <div className="local-devices">
      <div style={{ position: 'absolute', left: '1vw', top: '1.6vh' }}>
        <ScreenWeatherBar />
      </div>
      <div className="local-tools">
        <strong>本地设备</strong>
        <select value={base} aria-label="选择基地" onChange={(e) => setBase(e.target.value)}>
          <option value="">全部基地</option>
          {[...new Set(all.map((r) => r.baseName))].map(
            (name) => name && <option key={name}>{name}</option>,
          )}
        </select>
        {stats ? (
          <span>
            共 {stats.total} 台　在线 {stats.online}　离线 {stats.offline}　报警 {stats.alarm}　停用{' '}
            {stats.disabled}
          </span>
        ) : overview.isError ? (
          '设备统计加载失败'
        ) : (
          '加载中'
        )}
        <span style={{ marginLeft: 'auto' }}>
          {stats?.syncHint}　最新数据{' '}
          {stats?.latestDataTime ? formatDateTime(stats.latestDataTime) : '—'}
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(320px,34%) 1fr',
          gap: 12,
          minHeight: 0,
          flex: 1,
          gridTemplateRows: '100%',
        }}
      >
        <Panel title={`设备读数 · ${rows.length} 台`}>
          <div style={{ height: '100%', overflowY: 'auto', padding: '0 10px' }}>
            {rows.map((r) => {
              const missing = r.latestTime.startsWith('0001')
              return (
                <button
                  type="button"
                  className="local-row"
                  key={r.id}
                  aria-pressed={r.id === selected?.id}
                  onClick={() => setPicked(r.id)}
                >
                  <span>
                    {r.name} · {r.code}
                  </span>
                  <b>{missing ? '近24小时无读数' : `${r.latestValue} ${r.unit ?? ''}`}</b>
                  <small>
                    {[r.baseName, r.plotName].filter(Boolean).join(' / ') || '未关联基地'}
                  </small>
                  <small>{!missing && formatDateTime(r.latestTime)}</small>
                </button>
              )
            })}
            {!rows.length && (
              <Centered>
                {devices.isError ? '读取设备失败' : devices.isPending ? '加载中' : '暂无可见设备'}
              </Centered>
            )}
          </div>
        </Panel>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, minWidth: 0 }}
        >
          <div className="local-tools">
            <strong>
              {selected?.name}　{selected?.code}
            </strong>
            <label style={{ marginLeft: 'auto' }}>
              历史日期　
              <input
                aria-label="历史日期"
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
            <button type="button" onClick={() => setDate('')}>
              近24小时
            </button>
          </div>
          {selected && <DeviceHistory id={selected.id} unit={selected.unit ?? ''} date={date} />}
        </div>
      </div>
    </div>
  )
}

function DeviceHistory({ id, unit, date }: { id: number; unit: string; date: string }) {
  const period = date
    ? dayjs(date)
    : dayjs(new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }))
  const detail = useQuery({
    queryKey: key('detail', id),
    queryFn: ({ signal }) => api.detail(id, signal),
    refetchInterval: date ? false : refresh,
  })
  const history = useQuery({
    queryKey: key('day', id, date),
    enabled: !!date,
    queryFn: ({ signal }) =>
      api.readings(
        id,
        date + 'T00:00:00',
        period.add(1, 'day').format('YYYY-MM-DD') + 'T00:00:00',
        signal,
      ),
    refetchInterval: refresh,
  })
  const month = useQuery({
    queryKey: key('month', id, period.format('YYYY-MM')),
    queryFn: ({ signal }) => api.month(id, period.year(), period.month() + 1, signal),
    refetchInterval: refresh,
  })
  const [show, setShow] = useState(false)
  const query = date ? history : detail
  const points = query.data?.points ?? []
  const m = month.data?.[0]
  return (
    <>
      <div className="local-tools">
        <span>
          {detail.data?.className}　{detail.data?.plotName}
        </span>
        <span>
          下限 {detail.data?.downLimit ?? '—'}　上限 {detail.data?.upLimit ?? '—'} {unit}
        </span>
        <span>
          {query.data?.total ?? 0} 条读数 {query.data?.sampled ? '（曲线已抽样）' : ''}
          <Can permission={PERMS.sensorReading.list}>
            　
            <button type="button" onClick={() => setShow(true)}>
              原始流水
            </button>
          </Can>
        </span>
      </div>
      <Can permission={PERMS.sensorReading.list}>
        {show && (
          <RawList key={id + date} id={id} date={date} unit={unit} close={() => setShow(false)} />
        )}
      </Can>
      <Panel title={`${date || '近24小时'} · 历史数据曲线 ${unit}`}>
        {points.length ? (
          <ChartBox
            option={{
              grid: { left: 65, right: 35, bottom: 48, top: 32 },
              tooltip: { trigger: 'axis', renderMode: 'richText' },
              xAxis: {
                type: 'category',
                data: points.map((p) => formatDateTime(p.time).slice(5)),
                axisLabel: { color: '#a3ddcd' },
              },
              yAxis: {
                type: 'value',
                scale: true,
                axisLabel: { color: '#a3ddcd' },
                splitLine: { lineStyle: { color: '#214c42' } },
              },
              series: [
                {
                  type: 'line',
                  data: points.map((p) => p.value),
                  showSymbol: points.length === 1,
                  itemStyle: { color: '#4ee1ae' },
                },
              ],
            }}
          />
        ) : (
          <Centered>
            {query.isError ? '曲线读取失败' : query.isPending ? '加载中' : '所选时段暂无读数'}
          </Centered>
        )}
      </Panel>
      <Panel title={period.format('YYYY 年 MM 月') + ' · 月度统计'} style={{ flex: '0 0 16%' }}>
        <div className="local-month">
          {m ? (
            <>
              <strong>{m.samples} 条</strong>
              <span>
                均值 {Number(m.avg.toFixed(3))} {unit}
              </span>
              <span>
                最低 {m.min} {unit}
              </span>
              <span>
                最高 {m.max} {unit}
              </span>
            </>
          ) : month.isError ? (
            '月度统计读取失败'
          ) : month.isPending ? (
            '加载中'
          ) : (
            '本月暂无数据'
          )}
        </div>
      </Panel>
    </>
  )
}
function RawList({
  id,
  unit,
  date,
  close,
}: {
  id: number
  unit: string
  date: string
  close: () => void
}) {
  const [page, setPage] = useState(1)
  // 打开时固定窗口，翻页时起止时间不变。
  const [range] = useState(() => {
    const end = date
      ? dayjs(date).add(1, 'day')
      : dayjs(new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Shanghai' }))
    return [
      end.subtract(1, 'day').format('YYYY-MM-DDTHH:mm:ss'),
      end.format('YYYY-MM-DDTHH:mm:ss'),
    ] as const
  })
  const result = useQuery({
    queryKey: key('raw', id, range[1] + '-' + page),
    queryFn: ({ signal }) => api.raw(id, page, range[0], range[1], signal),
  })
  return (
    <Modal title={`原始流水 · ${date || '近24小时'}`} open onCancel={close} footer={null}>
      {result.isError ? (
        '流水读取失败'
      ) : (
        <Table
          size="small"
          rowKey="id"
          scroll={{ y: '50vh' }}
          loading={result.isPending}
          dataSource={result.data?.items ?? []}
          pagination={{
            current: page,
            total: result.data?.total ?? 0,
            pageSize: 20,
            showSizeChanger: false,
            onChange: setPage,
          }}
          columns={[
            {
              title: '采集时间',
              dataIndex: 'recordedAt',
              render: (v: string) => v.replace('T', ' '),
            },
            { title: `读数 ${unit}`, dataIndex: 'value' },
          ]}
        />
      )}
    </Modal>
  )
}
