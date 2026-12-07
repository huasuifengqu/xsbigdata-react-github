import { deviceMonitoringApi } from '@/api/device-monitoring'
import { devicesApi } from '@/api/devices'

import { PERMS } from '@/api/perms'

import { Can } from '@/components/Can'

import { OnlineStateChip } from '@/components/OnlineStateChip'
import { QueryFailure } from '@/components/QueryFailure'

import { useHlsPlayer } from '@/hooks/useHlsPlayer'

import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'

import { PlayCircleOutlined } from '@ant-design/icons'

import { apiErrorMessage } from '@shared/api/http'

import { monitorKeys, screenKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'

import { formatDateTime } from '@shared/utils/format'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Alert, Button, Card, Flex, Modal, Select, Space, Table, Typography } from 'antd'

import { lazy, Suspense, useEffect, useMemo, useState } from 'react'

const HistoryChart = lazy(() => import('./HistoryChart').then((m) => ({ default: m.HistoryChart })))
const ValveStatusDialog = lazy(() =>
  import('./ValveStatusDialog').then((m) => ({ default: m.ValveStatusDialog })),
)

/** 摄像机拉取口径(L-x6):弹窗切换器需要全量清单,单页上限一次拉满。 */
const CAMERA_FETCH_PAGE_SIZE = 200

/**
 * 监控中心：视频监控、设备远程控制、实时读数及历史曲线。点击读数行切换历史曲线。
 * 读数来自 map-nodes 内嵌 latest(进入页面装载一次,不做轮询);
 * 历史曲线经 sensor-history(后端缺省 7 天窗口)。
 */
export function MonitorPage() {
  const canViewValveStatus = useAuthStore((state) =>
    state.me?.permissions.includes(PERMS.screen.view),
  )
  const nodes = useQuery({
    queryKey: monitorKeys.nodes(),
    queryFn: ({ signal }) => deviceMonitoringApi.mapNodes(undefined, signal),
  })
  const cameras = useQuery({
    queryKey: monitorKeys.cameras(),
    queryFn: ({ signal }) =>
      devicesApi.cameras.list({ page: 1, pageSize: CAMERA_FETCH_PAGE_SIZE }, signal),
  })
  const controllers = useQuery({
    queryKey: monitorKeys.ctrl(),
    queryFn: ({ signal }) => deviceMonitoringApi.controlDevices(undefined, signal),
  })

  const nodeList = useMemo(() => nodes.data ?? [], [nodes.data])
  // 默认选中:第一个有读数的节点 → 有在线传感器的 → 第一个
  const defaultNode = useMemo(() => {
    const withData =
      nodeList.find((n) => n.sensors.some((s) => s.latest != null)) ??
      nodeList.find((n) => n.sensors.some((s) => s.online === 'Online')) ??
      nodeList[0]
    return withData
  }, [nodeList])
  const [activeNode, setActiveNode] = useState<string | null>(null)
  const current = nodeList.find((n) => n.name === activeNode) ?? defaultNode

  // 打开中的摄像机按 id 记(L-x7):同名录像机不再互混,选中态/弹窗初值同源
  const [cameraOpen, setCameraOpen] = useState<number | null>(null)
  const playableCameras = (cameras.data?.items ?? []).filter((camera) => camera.videoUrl)
  const [historySensor, setHistorySensor] = useState<{ id: number; name: string } | null>(null)
  const [valveStatus, setValveStatus] = useState<{ id: number; name: string } | null>(null)
  // 阀门指令待确认项:物理动作必须二次确认(触屏误触即下发),确认后才真正 mutate
  const [pendingCmd, setPendingCmd] = useState<{ id: number; name: string; on: boolean } | null>(
    null,
  )

  const queryClient = useQueryClient()
  const sendCommand = useMutation({
    // 阀门开/关直发(三态 AC-STOP 弹窗仅大屏使用);确认弹窗落定后进入
    mutationFn: ({ id, on }: { id: number; name: string; on: boolean }) =>
      deviceMonitoringApi.valveCommand(id, on ? 'AC-OPEN' : 'AC-CLOSE'),
    onSuccess: (_, { id, name }) => {
      toast.success('控制命令已提交')
      setPendingCmd(null)
      void queryClient.invalidateQueries({ queryKey: monitorKeys.ctrl() })
      void queryClient.invalidateQueries({ queryKey: screenKeys.valve(id) })
      if (canViewValveStatus) setValveStatus({ id, name })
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
      {/* 三栏容器:横排/纵堆由 responsive-columns 类按 lg 断点(≥992px)翻转(样式即 CSS) */}
      <div
        className="responsive-columns"
        style={{ display: 'flex', gap: 16, alignItems: 'stretch' }}
      >
        {/* 左栏:视频 + 控制(固定宽落 monitor-side 类) */}
        <Flex vertical gap={16} className="monitor-side">
          <Card
            size="small"
            title="视频监控"
            styles={{ body: { maxHeight: 320, overflow: 'auto' } }}
          >
            <Flex vertical gap={4}>
              {cameras.isError && (
                <QueryFailure
                  title="摄像机列表加载失败"
                  retry={() => void cameras.refetch()}
                  retrying={cameras.isFetching}
                />
              )}
              {cameras.isPending && (
                <Typography.Text type="secondary" role="status">
                  摄像机加载中…
                </Typography.Text>
              )}
              {playableCameras.map((c) => (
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
              {cameras.isSuccess && playableCameras.length === 0 && (
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  暂无已配置拉流地址的摄像机
                </Typography.Text>
              )}
            </Flex>
          </Card>
          <Card size="small" title="设备远程控制">
            <Flex vertical gap={8}>
              {controllers.isError && (
                <QueryFailure
                  title="控制设备列表加载失败"
                  retry={() => void controllers.refetch()}
                  retrying={controllers.isFetching}
                />
              )}
              {controllers.isPending && (
                <Typography.Text type="secondary" role="status">
                  控制设备加载中…
                </Typography.Text>
              )}
              {(controllers.data ?? []).map((d) => (
                <Flex key={d.id} align="center" gap={8} wrap="wrap">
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
                      disabled={sendCommand.isPending || controllers.isError}
                      onClick={() => setPendingCmd({ id: d.id, name: d.name, on: true })}
                    >
                      开
                    </Button>
                    <Button
                      size="small"
                      color="gold"
                      variant={!d.onOff ? 'solid' : 'outlined'}
                      disabled={sendCommand.isPending || controllers.isError}
                      onClick={() => setPendingCmd({ id: d.id, name: d.name, on: false })}
                    >
                      关
                    </Button>
                  </Can>
                  {canViewValveStatus && (
                    <Button size="small" type="link" onClick={() => setValveStatus(d)}>
                      状态与历史
                    </Button>
                  )}
                </Flex>
              ))}
              {controllers.isSuccess && (controllers.data ?? []).length === 0 && (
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
        <Card
          size="small"
          style={{ flexGrow: 1, minWidth: 0 }}
          title="实时读数"
          extra={
            <Button
              size="small"
              aria-label="刷新读数"
              loading={nodes.isFetching}
              disabled={nodes.isFetching}
              onClick={() => void nodes.refetch()}
            >
              刷新读数
            </Button>
          }
        >
          <Typography.Text
            type="secondary"
            style={{ fontSize: 12, display: 'block', marginBottom: 8 }}
          >
            {nodes.dataUpdatedAt
              ? `最后刷新 ${formatDateTime(new Date(nodes.dataUpdatedAt).toISOString())} · `
              : ''}
            点击行查看该传感器历史曲线
          </Typography.Text>
          <Space size={[4, 4]} wrap style={{ marginBottom: 12 }}>
            {nodeList.map((n) => (
              // 节点页签为真按钮(原生 button):Tab 聚焦/Enter-Space 激活由原生承载,
              // 选中态用按钮配色模拟原 Tag 的 processing/default 观感
              <Button
                key={n.name}
                size="small"
                shape="round"
                color={current?.name === n.name ? 'blue' : 'default'}
                variant={current?.name === n.name ? 'solid' : 'outlined'}
                onClick={() => setActiveNode(n.name)}
              >
                {n.name}
              </Button>
            ))}
          </Space>
          {nodes.isError && (
            <QueryFailure
              title="节点读数加载失败"
              retry={() => void nodes.refetch()}
              retrying={nodes.isFetching}
            />
          )}
          {(!nodes.isError || nodes.data !== undefined) && (
            <Table
              size="small"
              loading={nodes.isPending}
              rowKey="id"
              pagination={false}
              columns={[
                {
                  title: '传感器',
                  render: (_, s) => (
                    <>
                      {/* 行内交互点落真按钮:键盘 Tab 可达 + Enter/Space 原生激活(替代整行手写 keydown) */}
                      <Button
                        type="link"
                        size="small"
                        style={{ padding: 0, height: 'auto' }}
                        onClick={() => setHistorySensor({ id: s.id, name: s.name })}
                      >
                        {s.name}
                      </Button>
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
                  render: (_, s) => <OnlineStateChip state={s.online} />,
                },
              ]}
              dataSource={current?.sensors ?? []}
              onRow={(s) => ({
                onClick: () => setHistorySensor({ id: s.id, name: s.name }),
                // 行选中态挂 aria-selected(tr 隐式 row 角色,语义合法);键盘入口收敛到行内传感器按钮
                'aria-selected': historySensor?.id === s.id,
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
            <HistoryPanel sensorId={historySensor.id} />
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
      {valveStatus && canViewValveStatus && (
        <Suspense fallback={<Typography.Text role="status">阀门状态加载中…</Typography.Text>}>
          <ValveStatusDialog
            key={valveStatus.id}
            deviceId={valveStatus.id}
            name={valveStatus.name}
            onClose={() => setValveStatus(null)}
          />
        </Suspense>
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
          onConfirm={() => sendCommand.mutate(pendingCmd)}
        />
      )}
    </Flex>
  )
}

function HistoryPanel({ sensorId }: { sensorId: number }) {
  // 请求和图表模块同时启动，并与大屏共用同一历史查询缓存。
  const history = useQuery({
    queryKey: screenKeys.sensorHistory(sensorId),
    queryFn: ({ signal }) => deviceMonitoringApi.sensorHistory(sensorId, signal),
  })
  const showChart = !history.isError && !!history.data?.points.length
  return (
    <div style={{ position: 'relative', height: 320 }}>
      <Suspense
        fallback={showChart && <Typography.Text role="status">图表加载中…</Typography.Text>}
      >
        <HistoryChart data={history.data ?? null} visible={showChart} />
      </Suspense>
      {!showChart && (
        <Flex align="center" justify="center" style={{ position: 'absolute', inset: 0 }}>
          {history.isError ? (
            <QueryFailure
              title="历史数据加载失败"
              retry={() => void history.refetch()}
              retrying={history.isFetching}
            />
          ) : history.isPending ? (
            <Typography.Text type="secondary" role="status">
              历史数据加载中…
            </Typography.Text>
          ) : (
            <Typography.Text type="secondary">暂无历史数据</Typography.Text>
          )}
        </Flex>
      )}
    </div>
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

/** 画中画概念图标(@ant-design/icons 无此图标):外框描边 + 右下实心小矩形。 */
function PipIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="1.5" />
      <rect x="12.5" y="11" width="7" height="6" rx="1" fill="currentColor" stroke="none" />
    </svg>
  )
}

function StreamPlayer({ url }: { url: string | null }) {
  const { videoRef, error, autoplayBlocked, resume } = useHlsPlayer(url)
  // 画中画渐进增强守卫:document 无 pictureInPictureEnabled(旧浏览器/被 Permissions-Policy
  // 禁用)不渲染按钮;video 端 disablePictureInPicture 未设——本组件 video 不带该属性
  // (静态代码事实,渲染期不读 ref),故只按 document 能力判
  const isPipSupported = 'pictureInPictureEnabled' in document
  const [isPipActive, setIsPipActive] = useState(false)

  // PiP 状态跟踪:enter/leavepictureinpicture({ signal })驱动按钮文案切换
  useEffect(() => {
    const video = videoRef.current
    if (!video || !isPipSupported) return
    const controller = new AbortController()
    video.addEventListener('enterpictureinpicture', () => setIsPipActive(true), {
      signal: controller.signal,
    })
    video.addEventListener('leavepictureinpicture', () => setIsPipActive(false), {
      signal: controller.signal,
    })
    return () => controller.abort()
  }, [videoRef, isPipSupported])

  const togglePip = (): void => {
    const video = videoRef.current
    if (!video) return
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture().catch(() => {})
    } else {
      // NotAllowedError 需用户手势——按钮点击即手势,满足;其余(流未就绪等)静默
      void video.requestPictureInPicture().catch(() => {})
    }
  }

  if (error) return <Alert type="warning" title={error} />
  return (
    <div>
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
            已阻止自动播放,点击播放视频
          </button>
        )}
      </div>
      {/* 画中画工具行(视频下方):兼容口径 Chrome 69+/Safari 13.1+/Firefox 153+(2026-07)三引擎已齐 */}
      {isPipSupported && (
        <Flex justify="flex-end" style={{ marginTop: 8 }}>
          <Button size="small" icon={<PipIcon />} onClick={togglePip}>
            {isPipActive ? '退出画中画' : '画中画'}
          </Button>
        </Flex>
      )}
    </div>
  )
}
