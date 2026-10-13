import { adminApi, type MapNode } from '@/api/admin'

import { useChart } from '@/hooks/useChart'

import {
  applyCalibratePreview,
  boundsFromCorners,
  calibrateBaseOption,
  camerasFromPoints,
  farmlandImageUrl,
  probeFarmlandImageSize,
  type FarmlandCornerInput,
  type FarmlandImgSize,
} from '@/lib/farmland'
import { registerXishanMap } from '@/lib/xishanMap'

import { apiErrorMessage } from '@shared/api/http'

import { Card, Flex, Typography } from 'antd'

import { useCallback, useEffect, useMemo, useState } from 'react'

import { AnchorListPanel, BoundsPanel, type CalibrateNotice } from './panels'

/** 产业子页与标定页共用的视野适配宽度比。 */
const FIT_WIDTH_RATIO = 0.8

/**
 * 贴图标定:调整各产业底图投影范围 bounds,使园区图上的建筑/塘位对准真实设备点位;
 * 保存即写 settings 键 farmland.{产业}.bounds(保存后产业子页刷新生效)。
 * 换算与 option 构建全部在 lib/farmland.ts(applyCalibratePreview 三步:fitView → 贴图 → 锚点),
 * 本组件只做取数、状态与 setOption 编排。
 */
export function FarmlandCalibratePage() {
  const [industry, setIndustry] = useState<string>('蔬菜')
  const [bounds, setBounds] = useState<FarmlandCornerInput>({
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
  const [notice, setNotice] = useState<CalibrateNotice | null>(null)

  // ECharts geo 基座(xishan 地图注册完成后挂载图表)
  const baseOption = useMemo(() => (mapReady ? calibrateBaseOption() : null), [mapReady])
  const { containerRef, chartRef } = useChart(baseOption, { notMerge: false })

  // 注册地图(模块级一次注册,全应用共享)
  useEffect(() => {
    let alive = true
    registerXishanMap()
      .then(() => {
        if (alive) setMapReady(true)
      })
      .catch((e: unknown) => {
        if (alive) setNotice({ severity: 'error', text: apiErrorMessage(e, '地图数据加载失败') })
      })
    return () => {
      alive = false
    }
  }, [])

  // 装载产业配置 + 锚点(产业切换时重新拉取)
  useEffect(() => {
    if (!mapReady) return
    let alive = true
    // 持有控制器实例,cleanup 时真正 abort 在途请求(alive 标志保留作状态落 DOM 的双保险)
    const controller = new AbortController()
    void Promise.all([
      adminApi.industryScreen.farmlandConfig.get(industry, controller.signal),
      adminApi.industryScreen.mapNodes(industry, controller.signal),
      adminApi.industryScreen.mapPoints(industry, controller.signal),
    ])
      .then(([cfg, nodeList, pointList]) => {
        if (!alive) return
        const b = cfg?.bounds
        if (b && b.length === 4) {
          setBounds({ swLng: b[0], swLat: b[1], neLng: b[2], neLat: b[3] })
        }
        setNodes(nodeList ?? [])
        setCameras(camerasFromPoints(pointList ?? []))
        if (cfg?.image) {
          void probeFarmlandImageSize(cfg.image).then((size) => {
            if (alive) setImgSize(size)
          })
        } else {
          setImgSize(null)
        }
      })
      .catch((e: unknown) => {
        // cleanup 主动 abort 的取消拒绝就地吸收(StrictMode 双挂载必经),真实错误维持原有可见性
        if (!controller.signal.aborted) throw e
      })
    return () => {
      alive = false
      controller.abort()
    }
  }, [industry, mapReady])

  /** 预览三步(依赖四角输入的当前值;保存/输入变化/resize 后重算)。 */
  const refreshPreview = useCallback(() => {
    const instance = chartRef.current
    const b = boundsFromCorners(bounds)
    if (!instance || !b) return
    applyCalibratePreview(instance, {
      bounds: b,
      imageUrl: farmlandImageUrl(industry),
      imgSize,
      nodes,
      cameras,
      containerWidth: instance.getWidth(),
      fitWidthRatio: FIT_WIDTH_RATIO,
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
    const b = boundsFromCorners(bounds)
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

  return (
    <Flex gap={16} wrap="wrap">
      {/* 左:参数卡 */}
      <BoundsPanel
        industry={industry}
        onIndustryChange={setIndustry}
        bounds={bounds}
        onCornerChange={(key, v) => setBounds({ ...bounds, [key]: v })}
        saving={saving}
        notice={notice}
        onSave={() => void save()}
        onRefresh={refreshPreview}
      />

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
      <AnchorListPanel nodes={nodes} cameras={cameras} />
    </Flex>
  )
}
