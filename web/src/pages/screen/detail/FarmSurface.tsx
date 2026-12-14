import { vrLink } from './vrLink'
import type { MapPoint, MonitorNodeLike } from '@/api/screen'
import {
  createFarmMap,
  farmViewport,
  iconDelta,
  separatePins,
  loadBaidu,
  localFarmViewport,
  type FarmBounds,
  type FarmMap,
} from '@/lib/baiduFarmland'
import { pointIconOffsets, type BlockLine, type FarmlandImgSize } from '@/lib/farmland'
import { ICON_CAMERA, ICON_VALVE_OFF, ICON_VALVE_ON, nodeIconFor } from '@/lib/industryCharts'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { PointTabKey } from './PointTabBar'
import { Centered } from '../parts'

interface Props {
  ak: string | null
  industry: string
  image: string
  bounds: FarmBounds
  size: FarmlandImgSize
  blocks: BlockLine[]
  tab: PointTabKey | undefined
  nodes: MonitorNodeLike[]
  points: MapPoint[]
  onCamera: (camera: MapPoint) => void
  onValve: (valve: MapPoint) => void
  onNode: (node: MonitorNodeLike, x: number, y: number) => void
  onFailed: (value: boolean) => void
}

type Scene = ReturnType<typeof localFarmViewport>

/** 自有园区图和可选的百度底图共用同一层设备标记。 */
export function FarmSurface({ ak, image, bounds, size, onFailed, ...props }: Props) {
  const outer = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [sdkScene, setScene] = useState<Scene | null>(null)
  const scene = useMemo(() => {
    if (ak) return sdkScene
    try {
      return localFarmViewport(bounds, size)
    } catch {
      return null
    }
  }, [ak, bounds, size, sdkScene])
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const frame = outer.current
    if (!frame || !scene) return
    const resize = new ResizeObserver(() =>
      setScale(
        Math.min(frame.clientWidth / scene.view.width, frame.clientHeight / scene.view.height),
      ),
    )
    resize.observe(frame)
    return () => resize.disconnect()
  }, [scene])
  useEffect(() => {
    const el = host.current
    if (!el || !ak) return
    let disposed = false
    let map: FarmMap | undefined
    void loadBaidu(ak)
      .then((api) => {
        if (disposed) return
        const view = farmViewport(api, bounds, size)
        const surface = document.createElement('div')
        surface.style.width = view.width + 'px'
        surface.style.height = view.height + 'px'
        el.replaceChildren(surface)
        const instance = createFarmMap(surface, api, bounds, image, view)
        map = instance
        setScene({ view, pixel: (lng, lat) => instance.pointToPixel(new api.Point(lng, lat)) })
      })
      .catch(() => {
        if (!disposed) onFailed(true)
      })
    return () => {
      disposed = true
      map?.clearOverlays()
      el.replaceChildren()
    }
  }, [ak, bounds, image, onFailed, size])

  if (!ak && !scene) return <Centered>请检查园区图片尺寸和坐标范围</Centered>
  return (
    <div
      ref={outer}
      data-farm-map={ak ? 'baidu' : 'local'}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#003132' }}
    >
      {!scene && <Centered>园区底图加载中…</Centered>}
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: scene?.view.width,
          height: scene?.view.height,
          transform: `translate(-50%,-50%) scale(${scale})`,
          isolation: 'isolate',
        }}
      >
        <div ref={host} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
        {!ak && scene && (
          <img
            alt={props.industry + '园区图'}
            src={image}
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%,-50%)',
              width: scene.view.imageWidth,
              height: scene.view.imageHeight,
              pointerEvents: 'none',
            }}
          />
        )}
        {scene && <Devices {...props} scene={scene} />}
      </div>
    </div>
  )
}

type DeviceProps = Omit<Props, 'ak' | 'image' | 'bounds' | 'size' | 'onFailed'> & { scene: Scene }

// GroundOverlay 的内部层级可能高于百度默认 Marker。使用同一张地图的 pointToPixel，独立承载点击区。
function Devices({
  scene,
  industry,
  tab,
  nodes,
  points,
  blocks,
  onNode,
  onCamera,
  onValve,
}: DeviceProps) {
  const { pixel } = scene
  const valid = (p: MonitorNodeLike | MapPoint) => Number.isFinite(p.lng) && Number.isFinite(p.lat)
  const cameras =
    tab && tab !== 'camera' ? [] : points.filter((p) => p.category === 'camera' && valid(p))
  const visibleNodes = tab && tab !== 'sensor' ? [] : nodes.filter(valid)
  const { nodeOffsets, cameraOffsets } = pointIconOffsets(visibleNodes, cameras, 46, 0)
  const controls =
    tab === 'control' ? points.filter((p) => p.category === 'control' && valid(p)) : []
  const pinFor = (category: 'sensor' | 'camera' | 'control', offsets?: [number, number][]) => {
    const [dx, dy] = iconDelta(industry, category, scene.view.zoom)
    return (p: MonitorNodeLike | MapPoint, i: number) => {
      const point = pixel(p.lng + dx, p.lat + dy)
      return { x: point.x + (offsets?.[i]?.[0] ?? 0), y: point.y }
    }
  }
  const pins = separatePins(
    [
      ...visibleNodes.map(pinFor('sensor', nodeOffsets)),
      ...cameras.map(pinFor('camera', cameraOffsets)),
    ],
    64,
  )
  const valvePins = separatePins(controls.map(pinFor('control')), 36)
  function device(
    row: MonitorNodeLike | MapPoint,
    category: 'sensor' | 'camera' | 'control',
    icon: string,
    index: number,
    click: (x: number, y: number) => void,
  ) {
    const { lng, lat, name } = row
    const dot = pixel(lng, lat)
    const valve = category === 'control'
    const pin = valve
      ? valvePins[index]
      : pins[category === 'camera' ? visibleNodes.length + index : index]
    if (!pin) return null
    return (
      <Fragment key={category + index}>
        <img
          alt=""
          src="/img/screen/farmland/icon-location.png"
          width={14}
          height={7}
          style={{ position: 'absolute', left: dot.x - 7, top: dot.y - 3.5, pointerEvents: 'none' }}
        />
        <button
          type="button"
          data-device={category}
          aria-label={name}
          title={name}
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            const frame = event.currentTarget.closest('[data-farm-map]')!.getBoundingClientRect()
            click(rect.right - frame.left, rect.top - frame.top)
          }}
          style={{
            position: 'absolute',
            left: pin.x,
            top: pin.y,
            transform: 'translate(-50%, -50%)',
            width: valve ? 36 : 92,
            height: valve ? 36 : 81,
            clipPath: valve ? undefined : 'polygon(0 0, 100% 0, 56% 100%, 44% 100%)',
            background: 'transparent',
            border: 0,
            padding: 0,
            cursor: 'pointer',
          }}
        >
          <img
            alt=""
            draggable={false}
            src={icon}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        </button>
      </Fragment>
    )
  }
  return (
    <>
      {blocks.length > 0 && (
        <svg
          width="100%"
          height="100%"
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        >
          {blocks.map((line, i) => (
            <polyline
              key={i}
              fill="none"
              stroke="#ffdf73"
              strokeWidth={1.5}
              points={line.coords
                .map(([x, y]) => {
                  const p = pixel(x, y)
                  return p.x + ',' + p.y
                })
                .join(' ')}
            />
          ))}
        </svg>
      )}
      {visibleNodes.map((n, i) =>
        device(
          n,
          'sensor',
          industry === '粮油' ? nodeIconFor(n.nodeType) : '/img/screen/farmland/legacy-cabinet.png',
          i,
          (x, y) => onNode(n, x, y),
        ),
      )}
      {cameras.map((c, i) =>
        device(
          c,
          'camera',
          vrLink(c)
            ? '/img/screen/farmland/legacy-vr.png'
            : industry === '粮油'
              ? ICON_CAMERA
              : '/img/screen/farmland/legacy-bullet.png',
          i,
          () => onCamera(c),
        ),
      )}
      {controls.map((v, i) =>
        device(v, 'control', v.onOff ? ICON_VALVE_ON : ICON_VALVE_OFF, i, () => {
          if (v.deviceId) onValve(v)
        }),
      )}
    </>
  )
}
