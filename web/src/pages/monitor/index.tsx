import { devicesApi } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { Can } from '@/components/Can'

import { useChart } from '@/hooks/useChart'

import { useHlsPlayer } from '@/hooks/useHlsPlayer'

import { toast } from '@/stores/toast'

import { PlayCircleOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { monitorKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'

import { keyActivator } from '@shared/utils/a11y'

import { formatDateTime } from '@shared/utils/format'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Grid, Modal, Select, Space, Table, Tag, Typography } from 'antd'

import { useMemo, useState } from 'react'

/** 摄像机拉取口径(L-x6):弹窗切换器需要全量清单,单页上限一次拉满。 */
const CAMERA_FETCH_PAGE_SIZE = 200

/**
 * 监控中心:左(视频监控 + 设备远程控制)/ 中(实时读数,节点切换)/ 右(24h 历史曲线,行点击联动)。
 * 读数来自 map-nodes 内嵌 latest(进入页面装载一次,不做轮询);
 * 历史曲线经 sensor-history(后端缺省 7 天窗口)。
 */
export function MonitorPage() {
  const nodes = useQuery({
    queryKey: monitorKeys.nodes(),
    queryFn: ({ signal }) => devicesApi.screen.mapNodes(signal),
  })
  const cameras = useQuery({
    queryKey: monitorKeys.cameras(),
    queryFn: ({ signal }) =>
      devicesApi.cameras.list({ page: 1, pageSize: CAMERA_FETCH_PAGE_SIZE }, signal),
  })
  const controllers = useQuery({
    queryKey: monitorKeys.ctrl(),
    queryFn: ({ signal }) => devicesApi.screen.controlDevices(signal),
  })

  const nodeList = useMemo(() => nodes.data ?? [], [nodes.data])
  // 默认选中:第一个有读数的节点 → 有在线传感器的 → 第一个
  const defaultNode = useMemo(() => {
    const withData =
      nodeList.find((n) => n.sensors.some((s) => s.latest != null)) ??
      nodeList.find((n) => n.sensors.some((s) => s.online)) ??
      nodeList[0]
    return withData
  }, [nodeList])
  const [activeNode, setActiveNode] = useState<string | null>(null)
  const current = nodeList.find((n) => n.name === activeNode) ?? defaultNode

  // 打开中的摄像机按 id 记(L-x7):同名录像机不再互混,选中态/弹窗初值同源
  const [cameraOpen, setCameraOpen] = useState<number | null>(null)
  const [historySensor, setHistorySensor] = useState<{ id: number; name: string } | null>(null)
  // 阀门指令待确认项:物理动作必须二次确认(触屏误触即下发),确认后才真正 mutate
  const [pendingCmd, setPendingCmd] = useState<{ id: number; name: string; on: boolean } | null>(
    null,
  )

  // lg 断点三栏,以下纵向堆叠
  const screens = Grid.useBreakpoint()
  const wide = !!screens.lg

  const queryClient = useQueryClient()
  const sendCommand = useMutation({
    // 阀门开/关直发(三态 AC-STOP 弹窗仅大屏使用);确认弹窗落定后进入
    mutationFn: ({ id, on }: { id: number; on: boolean }) =>
      devicesApi.screen.valveCommand(id, on ? 'AC-OPEN' : 'AC-CLOSE'),
    onSuccess: () => {
      toast.success('控制命令已提交')
      setPendingCmd(null)
      void queryClient.invalidateQueries({ queryKey: monitorKeys.ctrl() })
    },
  })

  return (
    <Flex vertical gap={16}>
      <Typography.Title level={5} style={{ margin: 0 }}>
        监控中心
        <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 4 }}>
          点击摄像机播放视频流;点击读数行查看历史曲线
        </Typography.Text>
      </Typography.Title>
      <div
        style={{
          display: 'flex',
          flexDirection: wide ? 'row' : 'column',
          gap: 16,
          alignItems: 'stretch',
        }}
      >
        {/* 左栏:视频 + 控制 */}
        <Flex vertical gap={16} style={{ width: 300, flexShrink: 0 }}>
          <Card
            size="small"
            title="视频监控"
            styles={{ body: { maxHeight: 320, overflow: 'auto' } }}
          >
            <Flex vertical gap={4}>
              {(cameras.data?.items ?? [])
                .filter((c) => c.videoUrl)
                .map((c) => (
                  <Button
                    key={c.id}
                    size="small"
                    icon={<PlayCircleOutlined />}
                    type={cameraOpen === c.id ? 'primary' : 'text'}
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => setCameraOpen(c.id)}
                  >
                    {c.name}
                  </Button>
                ))}
              {(cameras.data?.items ?? []).filter((c) => c.videoUrl).length === 0 && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  暂无已配置拉流地址的摄像机
                </Typography.Text>
              )}
            </Flex>
          </Card>
          <Card size="small" title="设备远程控制">
            <Flex vertical gap={8}>
              {(controllers.data ?? []).map((d) => (
                <Flex key={d.id} align="center" gap={8}>
                  <Flex vertical style={{ flexGrow: 1, minWidth: 0 }}>
                    <Typography.Text ellipsis>{d.name}</Typography.Text>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }} ellipsis>
                      {d.plotName ?? ''}
                    </Typography.Text>
                  </Flex>
                  <Can permission={PERMS.controller.control}>
                    <Button
                      size="small"
                      color="green"
                      variant={d.onOff ? 'solid' : 'outlined'}
                      disabled={sendCommand.isPending}
                      onClick={() => setPendingCmd({ id: d.id, name: d.name, on: true })}
                    >
                      开
                    </Button>
                    <Button
                      size="small"
                      color="gold"
                      variant={!d.onOff ? 'solid' : 'outlined'}
                      disabled={sendCommand.isPending}
                      onClick={() => setPendingCmd({ id: d.id, name: d.name, on: false })}
                    >
                      关
                    </Button>
                  </Can>
                </Flex>
              ))}
              {(controllers.data ?? []).length === 0 && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  暂无可控设备
                </Typography.Text>
              )}
              {sendCommand.isError && (
                <Alert type="error" title={apiErrorMessage(sendCommand.error)} />
              )}
            </Flex>
          </Card>
        </Flex>

        {/* 中栏:实时读数 */}
        <Card size="small" style={{ flexGrow: 1, minWidth: 0 }} title="实时读数">
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, display: 'block', marginBottom: 8 }}
          >
            点击行查看该传感器历史曲线
          </Typography.Text>
          <Space size={[4, 4]} wrap style={{ marginBottom: 12 }}>
            {nodeList.map((n) => (
              // 键盘可达(M-X1,仓内 keyActivator 口径):Tag 本是 span,补 role/tabIndex/Enter-Space 激活
              <Tag
                key={n.name}
                color={current?.name === n.name ? 'processing' : 'default'}
                style={{ cursor: 'pointer' }}
                role="button"
                tabIndex={0}
                onClick={() => setActiveNode(n.name)}
                onKeyDown={keyActivator(() => setActiveNode(n.name))}
              >
                {n.name}
              </Tag>
            ))}
          </Space>
          {nodes.isError ? (
            <Alert type="error" title="节点读数加载失败" />
          ) : (
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              columns={[
                {
                  title: '传感器',
                  render: (_, s) => (
                    <>
                      {s.name}
                      <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 2 }}>
                        {s.className ?? ''}
                      </Typography.Text>
                    </>
                  ),
                },
                {
                  title: '上报数值',
                  render: (_, s) => (s.latest != null ? s.latest.toFixed(2) : '-'),
                },
                { title: '单位', render: (_, s) => s.unit ?? '' },
                { title: '上报时间', render: (_, s) => formatDateTime(s.time) },
                {
                  title: '状态',
                  render: (_, s) => (
                    <Tag color={s.online ? 'success' : 'default'}>{s.online ? '在线' : '离线'}</Tag>
                  ),
                },
              ]}
              dataSource={current?.sensors ?? []}
              onRow={(s) => ({
                onClick: () => setHistorySensor({ id: s.id, name: s.name }),
                // 键盘可达(M-X1):tr 保留原生 row 语义(不覆写 role),Tab 聚焦后 Enter/Space 触发联动
                tabIndex: 0,
                onKeyDown: keyActivator(() => setHistorySensor({ id: s.id, name: s.name })),
                style: { cursor: 'pointer' },
              })}
              scroll={{ y: 480 }}
            />
          )}
        </Card>

        {/* 右栏:历史曲线 */}
        <Card
          size="small"
          style={{ width: 420, flexShrink: 0 }}
          title={historySensor ? `历史曲线:${historySensor.name}` : '历史曲线'}
        >
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, display: 'block', marginBottom: 8 }}
          >
            点击中栏读数行联动;窗口为近 7 天
          </Typography.Text>
          {historySensor ? (
            <HistoryChart sensorId={historySensor.id} />
          ) : (
            <Typography.Text
              type="secondary"
              style={{ display: 'block', textAlign: 'center', paddingBlock: 48 }}
            >
              点击左侧读数行查看曲线
            </Typography.Text>
          )}
        </Card>
      </div>

      {cameraOpen !== null && (
        <CameraStreamDialog
          cameras={cameras.data?.items ?? []}
          initial={cameraOpen}
          onClose={() => setCameraOpen(null)}
        />
      )}
      {pendingCmd && (
        <ConfirmDialog
          open
          title="设备远程控制"
          message={`确认向「${pendingCmd.name}」下发${pendingCmd.on ? '开阀' : '关阀'}指令?\n该指令将直接控制现场设备动作。`}
          confirmText={pendingCmd.on ? '确认开阀' : '确认关阀'}
          confirmColor={pendingCmd.on ? 'primary' : 'warning'}
          busy={sendCommand.isPending}
          error={sendCommand.isError ? apiErrorMessage(sendCommand.error) : null}
          onClose={() => {
            // 失败残留的错误态随弹窗关闭复位,避免下次打开串显上一条的旧错误
            sendCommand.reset()
            setPendingCmd(null)
          }}
          // mutate(非 mutateAsync):失败反馈走弹窗内错误 Alert(页面级 Alert 会被 Modal 遮挡),不产生逃逸 rejection
          onConfirm={() => sendCommand.mutate({ id: pendingCmd.id, on: pendingCmd.on })}
        />
      )}
    </Flex>
  )
}

/** 视频流弹窗:同批摄像机可切换(按 id 选中,同名互混免疫);播放地址即台账 videoUrl(HLS)。 */
function CameraStreamDialog({
  cameras,
  initial,
  onClose,
}: {
  cameras: { id: number; name: string; videoUrl: string | null }[]
  initial: number
  onClose: () => void
}) {
  const [selected, setSelected] = useState(initial)
  const current = cameras.find((c) => c.id === selected)
  return (
    <Modal
      open
      width={960}
      onCancel={onClose}
      footer={null}
      destroyOnHidden
      title={
        <Flex align="center" gap={16}>
          <span>实时视频</span>
          <Select
            size="small"
            style={{ width: 220 }}
            value={selected}
            onChange={(v) => setSelected(v)}
            options={cameras.map((c) => ({ value: c.id, label: c.name, disabled: !c.videoUrl }))}
          />
        </Flex>
      }
    >
      {/* key = URL:切换摄像机即重挂播放器,错误状态随之复位(见 useHlsPlayer 说明) */}
      <StreamPlayer key={current?.videoUrl ?? 'none'} url={current?.videoUrl ?? null} />
    </Modal>
  )
}

function StreamPlayer({ url }: { url: string | null }) {
  const { videoRef, error, autoplayBlocked, resume } = useHlsPlayer(url)
  if (error) return <Alert type="warning" title={error} />
  return (
    <div style={{ position: 'relative' }}>
      <video
        ref={videoRef}
        muted
        autoPlay
        playsInline
        controls
        style={{ width: '100%', backgroundColor: '#000' }}
      />
      {/* 自动播放被拦截:覆盖层保留画面,点击带手势播放——不可把 video 换出成提示,
          否则画面不存在、"点击播放"成为死路 */}
      {autoplayBlocked && (
        <button
          type="button"
          onClick={resume}
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.45)',
            border: 'none',
            cursor: 'pointer',
            color: '#fff',
            fontSize: 16,
          }}
        >
          浏览器拦截了自动播放,点击播放
        </button>
      )}
    </div>
  )
}

/** 24h(实际 7 天窗口)历史曲线:单 series 平滑折线 + 渐变面积。 */
function HistoryChart({ sensorId }: { sensorId: number }) {
  const history = useQuery({
    queryKey: monitorKeys.history(sensorId),
    queryFn: ({ signal }) => devicesApi.screen.sensorHistory(sensorId, signal),
  })

  const option = useMemo(() => {
    const points = history.data?.points ?? []
    if (points.length === 0) return null
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 48, right: 16, top: 32, bottom: 48 },
      xAxis: { type: 'category', data: points.map((p) => p.time) },
      yAxis: { type: 'value', scale: true, name: history.data?.unit ?? '' },
      series: [
        {
          type: 'line',
          data: points.map((p) => p.value),
          smooth: true,
          symbol: 'none',
          lineStyle: { color: '#39d0a4', width: 1.6 },
          areaStyle: { color: 'rgba(57,208,164,0.1)' },
        },
      ],
    }
  }, [history.data])

  const { containerRef } = useChart(option)
  if (history.isError) return <Alert type="error" title="历史数据加载失败" />
  if (!option) {
    return (
      <Typography.Text
        type="secondary"
        style={{ display: 'block', textAlign: 'center', paddingBlock: 48 }}
      >
        暂无历史数据
      </Typography.Text>
    )
  }
  return <div ref={containerRef} style={{ width: '100%', height: 320 }} />
}
