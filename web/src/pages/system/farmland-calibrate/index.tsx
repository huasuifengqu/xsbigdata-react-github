import { adminApi, FARMLAND_INDUSTRIES, type MapNode } from '@/api/admin'

import { useChart } from '@/hooks/useChart'

import {
  farmlandOverlayRect,
  fitFarmlandViewOption,
  pointIconOffsets,
  probeFarmlandImageSize,
  type FarmlandImgSize,
} from '@/lib/farmland'
import { registerXishanMap } from '@/lib/xishanMap'

import { apiErrorMessage } from '@shared/api/http'

import { Alert, Button, Card, Flex, InputNumber, Select, Typography } from 'antd'

import { useCallback, useEffect, useMemo, useState } from 'react'

/** 数值输入可空语义:空串显示为 null(提交前校验完整性)。 */
type Corner = number | null

interface BoundsInput {
  swLng: Corner
  swLat: Corner
  neLng: Corner
  neLat: Corner
}

const boundsOf = (b: BoundsInput): [number, number, number, number] | null => {
  const values = [b.swLng, b.swLat, b.neLng, b.neLat]
  if (values.some((v) => v === null || !Number.isFinite(v))) return null
  return values as [number, number, number, number]
}

/** 产业子页与标定页共用的视野适配宽度比。 */
const FIT_WIDTH_RATIO = 0.8

/** 各产业底图 URL(约定端点;config.image 为 null 时该产业无底图,不画贴图)。 */
const imageUrls = new Map<string, string>(
  FARMLAND_INDUSTRIES.map((i) => [
    i,
    `/api/industry-screen/farmland-image/${encodeURIComponent(i)}`,
  ]),
)

/**
 * 贴图标定:调整各产业底图投影范围 bounds,使园区图上的建筑/塘位对准真实设备点位;
 * 保存即写 settings 键 farmland.{产业}.bounds(保存后产业子页刷新生效)。
 * 预览三步:fitView(两趟标定)→ applyOverlay(保比例贴图)→ renderAnchors(重合避让)。
 */
export function FarmlandCalibratePage() {
  const [industry, setIndustry] = useState<string>('蔬菜')
  const [bounds, setBounds] = useState<BoundsInput>({
    swLng: null,
    swLat: null,
    neLng: null,
    neLat: null,
  })
  const [imgSize, setImgSize] = useState<FarmlandImgSize | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [nodes, setNodes] = useState<MapNode[]>([])
  const [cameras, setCameras] = useState<{ name: string; lng: number; lat: number }[]>([])
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{
    severity: 'success' | 'error' | 'warning'
    text: string
  } | null>(null)

  // ECharts geo 初始配置(xishan 地图注册完成后挂载图表)
  const baseOption = useMemo(
    () =>
      mapReady
        ? {
            geo: {
              map: 'xishan',
              roam: false,
              layoutCenter: ['50%', '50%'],
              layoutSize: '85%',
              aspectScale: 0.851,
              itemStyle: { areaColor: '#0c2b2f', borderColor: '#1f5e63' },
            },
            series: [],
          }
        : null,
    [mapReady],
  )

  const { containerRef, chartRef } = useChart(baseOption, { notMerge: false })

  // 注册地图(模块级一次注册,全应用共享)
  useEffect(() => {
    let alive = true
    registerXishanMap()
      .then(() => {
        if (alive) setMapReady(true)
      })
      .catch((e: unknown) => {
        if (alive)
          setNotice({
            severity: 'error',
            text: e instanceof Error ? e.message : '地图数据加载失败',
          })
      })
    return () => {
      alive = false
    }
  }, [])

  // 装载产业配置 + 锚点(产业切换时重新拉取)
  useEffect(() => {
    if (!mapReady) return
    let alive = true
    const signal = new AbortController().signal
    void Promise.all([
      adminApi.industryScreen.farmlandConfig.get(industry, signal),
      adminApi.industryScreen.mapNodes(industry, signal),
      adminApi.industryScreen.mapPoints(industry, signal),
    ]).then(([cfg, nodeList, pointList]) => {
      if (!alive) return
      const b = cfg?.bounds
      if (b && b.length === 4) {
        setBounds({ swLng: b[0], swLat: b[1], neLng: b[2], neLat: b[3] })
      }
      setNodes(nodeList ?? [])
      setCameras(
        (pointList ?? [])
          .filter((p) => p.category === 'camera')
          .map(({ name, lng, lat }) => ({ name, lng, lat })),
      )
      if (cfg?.image) {
        void probeFarmlandImageSize(cfg.image).then((size) => {
          if (alive) setImgSize(size)
        })
      } else {
        setImgSize(null)
      }
    })
    return () => {
      alive = false
    }
  }, [industry, mapReady])

  /** 预览三步(依赖四角输入的当前值;保存/输入变化/resize 后重算)。 */
  const refreshPreview = useCallback(() => {
    const instance = chartRef.current
    const b = boundsOf(bounds)
    if (!instance || !b) return
    // 1) 视野标定(两趟绝对换算,中心取贴图自身中心)
    const fit = fitFarmlandViewOption(instance, b, instance.getWidth(), FIT_WIDTH_RATIO, imgSize)
    if (!fit) return
    instance.setOption({ geo: { zoom: fit.zoom, center: fit.center } })
    // 2) 贴图像素矩形(西/北缘对齐,保比例)
    const sw = instance.convertToPixel({ geoIndex: 0 }, [b[0], b[1]])
    const ne = instance.convertToPixel({ geoIndex: 0 }, [b[2], b[3]])
    const cfgImage = imageUrls.get(industry)
    if (cfgImage) {
      const rect = farmlandOverlayRect(sw as [number, number], ne as [number, number], imgSize)
      if (rect) {
        instance.setOption({
          graphic: [
            {
              id: 'calibrate-image',
              type: 'image',
              left: rect.left,
              top: rect.top,
              z: 2,
              silent: true,
              style: { image: cfgImage, width: rect.width, height: rect.height },
            },
          ],
        })
      }
    }
    // 3) 锚点散点(节点青点/摄像机黄三角,重合同杆对称横让)
    const { nodeOffsets, cameraOffsets } = pointIconOffsets(nodes, cameras, 12, 0)
    instance.setOption({
      series: [
        {
          type: 'scatter',
          coordinateSystem: 'geo',
          data: nodes.map((n, i) => ({
            name: n.name,
            value: [n.lng, n.lat],
            symbolOffset: nodeOffsets[i],
          })),
          symbolSize: 12,
          itemStyle: { color: '#39d0a4' },
          label: {
            show: true,
            position: 'right',
            fontSize: 10,
            color: '#9fe8d4',
            formatter: '{b}',
          },
        },
        {
          type: 'scatter',
          coordinateSystem: 'geo',
          data: cameras.map((c, i) => ({
            name: c.name,
            value: [c.lng, c.lat],
            symbolOffset: cameraOffsets[i],
          })),
          symbol: 'triangle',
          symbolSize: 10,
          itemStyle: { color: '#ffd76e' },
          label: {
            show: true,
            position: 'bottom',
            fontSize: 10,
            color: '#ffd76e',
            formatter: '{b}',
          },
        },
      ],
    })
  }, [bounds, cameras, chartRef, imgSize, industry, nodes])

  // 输入/图片尺寸变化后重算预览(geo 布局完成后的首帧也依赖此处)
  useEffect(() => {
    refreshPreview()
  }, [refreshPreview, mapReady])

  // 容器尺寸变化重算(resize 后视野标定的基准宽变了)
  useEffect(() => {
    const onResize = () => refreshPreview()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [refreshPreview])

  const save = async () => {
    const b = boundsOf(bounds)
    if (!b) {
      setNotice({ severity: 'warning', text: '请先填写完整的四角经纬度' })
      return
    }
    setSaving(true)
    setNotice(null)
    try {
      await adminApi.industryScreen.farmlandConfig.save({ industry, bounds: b })
      setNotice({ severity: 'success', text: '已保存,刷新产业子页即可看到效果' })
    } catch (e) {
      setNotice({ severity: 'error', text: apiErrorMessage(e) })
    } finally {
      setSaving(false)
    }
  }

  const cornerFields: { key: keyof BoundsInput; label: string }[] = [
    { key: 'swLng', label: '西南经度' },
    { key: 'swLat', label: '西南纬度' },
    { key: 'neLng', label: '东北经度' },
    { key: 'neLat', label: '东北纬度' },
  ]

  return (
    <Flex gap={16} wrap="wrap">
      {/* 左:参数卡 */}
      <Card
        size="small"
        title="底图投影范围"
        style={{ width: 300, flexShrink: 0, alignSelf: 'flex-start' }}
      >
        <Flex vertical gap={16}>
          <div>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>产业</Typography.Text>
            </div>
            <Select
              size="small"
              style={{ width: '100%' }}
              value={industry}
              onChange={(v) => setIndustry(v)}
              options={FARMLAND_INDUSTRIES.map((ind) => ({ value: ind, label: ind }))}
            />
          </div>
          {cornerFields.map((f) => (
            <div key={f.key}>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>{f.label}</Typography.Text>
              </div>
              {/* InputNumber 值为 number|null:未填角点即 null,保存前经 boundsOf 校验完整性 */}
              <InputNumber
                size="small"
                style={{ width: '100%' }}
                step={0.0001}
                value={bounds[f.key]}
                onChange={(v) => setBounds({ ...bounds, [f.key]: v })}
              />
            </div>
          ))}
          <Flex gap={8}>
            <Button type="primary" loading={saving} onClick={() => void save()}>
              保存
            </Button>
            <Button onClick={refreshPreview}>适配视野</Button>
          </Flex>
          {notice && <Alert type={notice.severity} title={notice.text} />}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            调整四角即可平移/缩放底图;点位(青点=节点、黄三角=摄像机)是固定参照,让底图上的地物对准对应点位即为标定完成。
          </Typography.Text>
        </Flex>
      </Card>

      {/* 中:预览 */}
      <Card
        size="small"
        style={{ flexGrow: 1, minWidth: 0 }}
        title={
          <Flex vertical gap={2}>
            <span>园区预览</span>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              拖动四角经纬度,使园区图上的建筑/塘位对准设备锚点;保存后产业子页立即生效(当前:
              {industry})
            </Typography.Text>
          </Flex>
        }
      >
        <div ref={containerRef} style={{ width: '100%', height: 560 }} />
      </Card>

      {/* 右:锚点清单 */}
      <Card
        size="small"
        title="设备锚点"
        style={{ width: 260, flexShrink: 0, alignSelf: 'flex-start' }}
      >
        {nodes.length === 0 && cameras.length === 0 ? (
          <Typography.Text type="secondary">该产业暂无设备锚点</Typography.Text>
        ) : (
          <Flex vertical gap={4}>
            {nodes.map((n) => (
              <Flex key={`n-${n.name}`} justify="space-between">
                <Typography.Text style={{ color: '#14b789' }}>● {n.name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {n.sensors?.length ?? 0} 传感器
                </Typography.Text>
              </Flex>
            ))}
            {cameras.map((c) => (
              <Flex key={`c-${c.name}`} justify="space-between">
                <Typography.Text style={{ color: '#e6a23c' }}>▲ {c.name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  摄像机
                </Typography.Text>
              </Flex>
            ))}
          </Flex>
        )}
      </Card>
    </Flex>
  )
}
