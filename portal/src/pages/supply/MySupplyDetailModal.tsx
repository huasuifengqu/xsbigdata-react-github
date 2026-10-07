import { Alert, Button, Flex, Modal, Typography } from 'antd'

import { SUPPLY_CATEGORY_LABELS, SUPPLY_STATUS_META, type MySupplyDetail } from '../../api/portal'

/** 详情字段行内件(label 定宽 + 值 pre-line 直出)。 */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <Flex gap={8}>
      <Typography.Text type="secondary" style={{ width: 72, flexShrink: 0 }}>
        {label}
      </Typography.Text>
      <div style={{ whiteSpace: 'pre-line' }}>{value}</div>
    </Flex>
  )
}

/** 我的供需详情弹窗(审查修复 M-A1 自 MySupplyView 拆出的展示内件)。 */
export function MySupplyDetailModal({
  detail,
  onClose,
}: {
  detail: MySupplyDetail | null
  onClose: () => void
}) {
  return (
    <Modal
      open={!!detail}
      title="供需详情"
      width={560}
      onCancel={onClose}
      footer={[
        <Button key="close" onClick={onClose}>
          关闭
        </Button>,
      ]}
    >
      {detail && (
        <Flex vertical gap={8}>
          {detail.rejectReason && (
            <Alert type="error" title={`审核未通过:${detail.rejectReason}`} />
          )}
          <DetailRow label="分类" value={SUPPLY_CATEGORY_LABELS[detail.category]} />
          <DetailRow label="标题" value={detail.title} />
          <DetailRow label="描述" value={detail.content} />
          <DetailRow label="联系人" value={detail.contactName ?? '—'} />
          <DetailRow label="联系电话" value={detail.contactPhone} />
          <DetailRow
            label="状态"
            value={SUPPLY_STATUS_META[detail.status]?.label ?? detail.status}
          />
          <DetailRow label="发布时间" value={detail.createTime.slice(0, 19).replace('T', ' ')} />
        </Flex>
      )}
    </Modal>
  )
}
