import type { MyApplyItem } from '@shared/api/contracts/guards/portal.guards'
import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { formatDate } from '@shared/utils/format'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Alert, Button, Card, Empty, Flex, Pagination, Skeleton, Tag, Typography } from 'antd'
import { useState } from 'react'
import { APPLY_STATUS_META, portalApi } from '../../api/portal'
import { toast } from '../../stores/toast'

/** 我的申报 + 我的验收。 */
export function MyProjectView() {
  const queryClient = useQueryClient()
  const applies = usePagedQuery<MyApplyItem, Record<string, never>>({
    queryKey: portalKeys.myApplies.all,
    initialFilters: {},
    fetch: (q, signal) =>
      portalApi.projects.myApplies({ page: q.page, pageSize: q.pageSize }, signal),
  })
  const acceptances = useQuery({
    queryKey: portalKeys.myAcceptances(),
    queryFn: ({ signal }) => portalApi.projects.myAcceptances(signal),
  })
  const withdraw = useMutation({
    mutationFn: (id: number) => portalApi.projects.withdraw(id),
    onSuccess: () => {
      toast.success('已撤回')
      void queryClient.invalidateQueries({ queryKey: portalKeys.myApplies.all })
    },
    onError: (e) => toast.error(apiErrorMessage(e)),
  })
  // 申报撤回需确认:撤回后退出审核队列,管理员不再审核(P3)
  const [withdrawTarget, setWithdrawTarget] = useState<MyApplyItem | null>(null)

  return (
    <Flex vertical gap={24}>
      <Card styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          我的申报
        </Typography.Title>
        <Flex vertical gap={8}>
          {applies.rows.map((a) => {
            const meta = APPLY_STATUS_META[a.status]
            return (
              <Card key={a.id} size="small" styles={{ body: { padding: 12 } }}>
                <Flex align="center" gap={8} wrap="wrap">
                  <Flex vertical style={{ flex: 1, minWidth: 0 }}>
                    <Link
                      to="/projects/$id"
                      params={{ id: String(a.publicityId) }}
                      style={{ textDecoration: 'none', color: 'inherit' }}
                    >
                      <Typography.Text style={{ fontSize: 16 }}>{a.title}</Typography.Text>
                    </Link>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {a.publicityTitle}
                    </Typography.Text>
                  </Flex>
                  <Tag color={meta && meta.color !== 'info' ? meta.color : 'default'}>
                    {meta?.label ?? a.status}
                  </Tag>
                  <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                    {formatDate(a.createTime)}
                  </Typography.Text>
                  {a.status === 'Pending' && (
                    <Button size="small" color="orange" onClick={() => setWithdrawTarget(a)}>
                      撤回
                    </Button>
                  )}
                </Flex>
                {a.acceptanceDigest && (
                  <Typography.Text
                    type="secondary"
                    style={{ display: 'block', fontSize: 12, marginTop: 4 }}
                  >
                    验收:{a.acceptancePassed ? '通过' : '不通过'} · {a.acceptanceDigest}
                  </Typography.Text>
                )}
              </Card>
            )
          })}
        </Flex>
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12 }}>
          <Pagination
            size="small"
            total={applies.total}
            pageSize={10}
            current={applies.page}
            onChange={(p) => applies.setPage(p)}
            showSizeChanger={false}
          />
        </div>
      </Card>

      <Card styles={{ body: { padding: 16 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          我的验收
        </Typography.Title>
        {acceptances.isPending ? (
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
        ) : acceptances.isError ? (
          <Alert
            type="error"
            title="验收记录加载失败,请稍后重试"
            action={
              <Button size="small" onClick={() => void acceptances.refetch()}>
                重试
              </Button>
            }
          />
        ) : (acceptances.data ?? []).length === 0 ? (
          <Empty description="暂无验收记录" />
        ) : (
          <Flex vertical gap={8}>
            {(acceptances.data ?? []).map((a) => (
              <Card key={a.id} size="small" styles={{ body: { padding: 12 } }}>
                <Flex align="center" gap={8}>
                  <Tag color={a.passed ? 'success' : 'error'}>
                    {a.passed ? '验收通过' : '验收不通过'}
                  </Tag>
                  <Typography.Text style={{ flex: 1, minWidth: 0 }}>{a.applyTitle}</Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                    {formatDate(a.createTime)}
                  </Typography.Text>
                </Flex>
                <Typography.Text
                  type="secondary"
                  style={{ display: 'block', fontSize: 12, marginTop: 4 }}
                >
                  {a.digest}
                </Typography.Text>
              </Card>
            ))}
          </Flex>
        )}
      </Card>

      {withdrawTarget && (
        <ConfirmDialog
          open
          title="撤回申报"
          message={`确认撤回「${withdrawTarget.title}」的申报?撤回后该申报将退出审核队列,管理员不再审核。`}
          confirmText="确定"
          confirmColor="warning"
          busy={withdraw.isPending}
          onClose={() => setWithdrawTarget(null)}
          onConfirm={() => {
            if (!withdrawTarget) return
            void withdraw
              .mutateAsync(withdrawTarget.id)
              .catch(() => undefined)
              .finally(() => setWithdrawTarget(null))
          }}
        />
      )}
    </Flex>
  )
}
