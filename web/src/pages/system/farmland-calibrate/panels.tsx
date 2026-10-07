import { FARMLAND_INDUSTRIES, type MapNode } from '@/api/admin'

import type { FarmlandCornerInput } from '@/lib/farmland'

import { Alert, Button, Card, Flex, InputNumber, Select, Typography } from 'antd'

/**
 * 贴图标定页侧栏面板件族(左:四角参数卡;右:设备锚点清单卡):
 * 纯展示组件,状态与动作全部由页面注入;与 index.tsx 的编排逻辑分离(M-A1 拆分)。
 */

/** 保存/校验结果提示(页面级单一 notice 位)。 */
export interface CalibrateNotice {
  severity: 'success' | 'error' | 'warning'
  text: string
}

/** 四角输入字段与中文标签(渲染顺序即表单顺序)。 */
const CORNER_FIELDS: { key: keyof FarmlandCornerInput; label: string }[] = [
  { key: 'swLng', label: '西南经度' },
  { key: 'swLat', label: '西南纬度' },
  { key: 'neLng', label: '东北经度' },
  { key: 'neLat', label: '东北纬度' },
]

/** 左栏:产业选择 + 四角经纬度输入 + 保存/适配按钮 + 提示位。 */
export function BoundsPanel({
  industry,
  onIndustryChange,
  bounds,
  onCornerChange,
  saving,
  notice,
  onSave,
  onRefresh,
}: {
  industry: string
  onIndustryChange: (v: string) => void
  bounds: FarmlandCornerInput
  onCornerChange: (key: keyof FarmlandCornerInput, v: number | null) => void
  saving: boolean
  notice: CalibrateNotice | null
  onSave: () => void
  onRefresh: () => void
}) {
  return (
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
            onChange={onIndustryChange}
            options={FARMLAND_INDUSTRIES.map((ind) => ({ value: ind, label: ind }))}
          />
        </div>
        {CORNER_FIELDS.map((f) => (
          <div key={f.key}>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>{f.label}</Typography.Text>
            </div>
            {/* InputNumber 值为 number|null:未填角点即 null,保存前经 boundsFromCorners 校验完整性 */}
            <InputNumber
              size="small"
              style={{ width: '100%' }}
              step={0.0001}
              value={bounds[f.key]}
              onChange={(v) => onCornerChange(f.key, v)}
            />
          </div>
        ))}
        <Flex gap={8}>
          <Button type="primary" loading={saving} onClick={onSave}>
            保存
          </Button>
          <Button onClick={onRefresh}>适配视野</Button>
        </Flex>
        {notice && <Alert type={notice.severity} title={notice.text} />}
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          调整四角即可平移/缩放底图;点位(青点=节点、黄三角=摄像机)是固定参照,让底图上的地物对准对应点位即为标定完成。
        </Typography.Text>
      </Flex>
    </Card>
  )
}

/** 右栏:设备锚点清单(青点=节点带传感器计数、黄三角=摄像机);无锚点给空态文案。 */
export function AnchorListPanel({
  nodes,
  cameras,
}: {
  nodes: MapNode[]
  cameras: { name: string; lng: number; lat: number }[]
}) {
  return (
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
  )
}
