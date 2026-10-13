import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { formatDate } from '@shared/utils/format'
import { supplyRowActions, useSupplyRowActions } from '@shared/vm/portal'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Pagination,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { useState } from 'react'

import {
  portalApi,
  SUPPLY_CATEGORY_LABELS,
  SUPPLY_STATUS_META,
  supplyStatusLabel,
  type MySupplyDetail,
} from '../../api/portal'
import { toast } from '../../stores/toast'
import { MySupplyDetailModal } from './MySupplyDetailModal'

/** 状态角标内件:状态 Tag,带驳回原因时外挂 Tooltip。 */
function TooltipedStatus({
  status,
  reason,
}: {
  status: keyof typeof SUPPLY_STATUS_META
  reason: string | null
}) {
  const meta = SUPPLY_STATUS_META[status]
  const tag = (
    <Tag color={meta && meta.color !== 'info' ? meta.color : 'default'}>
      {supplyStatusLabel(status)}
    </Tag>
  )
  return reason ? <Tooltip title={reason}>{tag}</Tooltip> : tag
}

/** 我的供需:状态流转(修改/撤回/删除)+ 详情弹窗。 */
export function MySupplyView() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  // list 段与编辑详情(detail 段)拆开:二者数据形状不同,同 key 会互相污染缓存
  const list = useQuery({
    queryKey: portalKeys.mySupply.list(page),
    queryFn: ({ signal }) => portalApi.supply.myList({ page, pageSize: 10 }, signal),
  })
  const [detail, setDetail] = useState<MySupplyDetail | null>(null)
  // 破坏性操作确认(物理删除不可恢复 / 撤回改变公开可见性):open + busy + mutateAsync 三件套
  const [confirm, setConfirm] = useState<{
    kind: 'withdraw' | 'remove'
    id: number
    title: string
  } | null>(null)

  // 撤回/删除动作收口在 @shared/vm/portal(R5-3):成功整域失效;toast 留在皮层
  const { withdraw, remove } = useSupplyRowActions(portalApi.supply)

  // 详情打开失败要有响应(P10):兜底文案经 apiErrorMessage,服务端口径可见。
  // 审查修复 M-X3:改经 queryClient.ensureQueryData 走 react-query 缓存(与发布页编辑段
  // 同 mySupply.detail 键族,重复打开/修改回跳复用缓存),不再绕过缓存直发请求。
  // 失败面是瞬态 toast(toast 契约不带动作位),内嵌重试按钮无处挂——重走「详情」入口即重试
  const openDetail = async (id: number) => {
    try {
      const d = await queryClient.ensureQueryData({
        queryKey: portalKeys.mySupply.detail(id),
        queryFn: ({ signal }) => portalApi.supply.myDetail(id, signal),
      })
      if (d) setDetail(d)
    } catch (e) {
      toast.error(apiErrorMessage(e, '详情加载失败,请稍后重试'))
    }
  }

  // 确认后执行:成功/失败都有 toast,弹窗落定关闭(busy 期由 ConfirmDialog 守卫误关)
  const onConfirm = () => {
    if (!confirm) return
    const run =
      confirm.kind === 'remove'
        ? remove.mutateAsync(confirm.id).then(() => toast.success('已删除'))
        : withdraw.mutateAsync(confirm.id).then(() => toast.success('已撤回'))
    void run.catch((e) => toast.error(apiErrorMessage(e))).finally(() => setConfirm(null))
  }

  return (
    <Flex vertical gap={16}>
      <Flex align="center">
        <Typography.Title level={4} style={{ margin: 0, flex: 1 }}>
          我的供需
        </Typography.Title>
        <Button type="primary" onClick={() => void navigate({ to: '/supply/publish' })}>
          {(list.data?.items ?? []).length > 0 ? '发布供需' : '发布第一条'}
        </Button>
      </Flex>
      {list.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 64, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 64, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
        </Flex>
      ) : list.isError ? (
        <Alert
          type="error"
          title="列表加载失败,请稍后重试"
          action={
            <Button size="small" onClick={() => void list.refetch()}>
              重试
            </Button>
          }
        />
      ) : (list.data?.items ?? []).length === 0 ? (
        <Empty description="暂无供需信息" />
      ) : (
        (list.data?.items ?? []).map((s) => {
          // 行操作可见性走 vm 判据(R5-3):状态 × 动作矩阵双端同源
          const actions = supplyRowActions(s.status)
          return (
            <Card key={s.id} size="small" styles={{ body: { padding: 12 } }}>
              <Flex align="center" gap={8} wrap="wrap">
                <Tag>{SUPPLY_CATEGORY_LABELS[s.category]}</Tag>
                {s.status === 'Published' ? (
                  <Link
                    to="/supply/$id"
                    params={{ id: String(s.id) }}
                    style={{ flex: 1, minWidth: 0, textDecoration: 'none', color: 'inherit' }}
                  >
                    <Typography.Text style={{ fontSize: 16 }}>{s.title}</Typography.Text>
                  </Link>
                ) : (
                  // 非公开态标题也是详情入口:原生 button 承载(可聚焦、Enter/Space 激活),
                  // 弱化样式贴近原 Typography.Text 观感,删掉"仅靠鼠标"的手写点击
                  <button
                    type="button"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: 0,
                      border: 'none',
                      background: 'none',
                      cursor: 'pointer',
                      textAlign: 'left',
                      font: 'inherit',
                      color: 'inherit',
                    }}
                    onClick={() => void openDetail(s.id)}
                  >
                    <Typography.Text style={{ fontSize: 16 }}>{s.title}</Typography.Text>
                  </button>
                )}
                <TooltipedStatus status={s.status} reason={s.rejectReason} />
                <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                  {formatDate(s.createTime)}
                </Typography.Text>
                <Button size="small" onClick={() => void openDetail(s.id)}>
                  详情
                </Button>
                {actions.canEdit && (
                  <Button
                    size="small"
                    onClick={() =>
                      void navigate({ to: '/supply/$id/edit', params: { id: String(s.id) } })
                    }
                  >
                    修改
                  </Button>
                )}
                {actions.canWithdraw && (
                  <Button
                    size="small"
                    color="orange"
                    onClick={() => setConfirm({ kind: 'withdraw', id: s.id, title: s.title })}
                  >
                    撤回
                  </Button>
                )}
                {actions.canRemove && (
                  <Button
                    size="small"
                    color="danger"
                    onClick={() => setConfirm({ kind: 'remove', id: s.id, title: s.title })}
                  >
                    删除
                  </Button>
                )}
              </Flex>
            </Card>
          )
        })
      )}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <Pagination
          size="small"
          total={list.data?.total ?? 0}
          pageSize={10}
          current={page}
          onChange={(p) => setPage(p)}
          showSizeChanger={false}
        />
      </div>

      {confirm && (
        <ConfirmDialog
          open
          title={confirm.kind === 'remove' ? '删除供需' : '撤回供需'}
          message={
            confirm.kind === 'remove'
              ? `确认删除「${confirm.title}」?删除为物理删除,记录不可恢复。`
              : `确认撤回「${confirm.title}」?撤回后将退出审核并从公开列表下架,他人不可再查看。`
          }
          confirmText={confirm.kind === 'remove' ? '删除' : '确定'}
          confirmColor={confirm.kind === 'remove' ? 'error' : 'warning'}
          busy={confirm.kind === 'remove' ? remove.isPending : withdraw.isPending}
          onClose={() => setConfirm(null)}
          onConfirm={onConfirm}
        />
      )}

      <MySupplyDetailModal detail={detail} onClose={() => setDetail(null)} />
    </Flex>
  )
}
