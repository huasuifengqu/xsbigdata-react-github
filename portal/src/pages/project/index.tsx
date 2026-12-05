import { valibotResolver } from '@hookform/resolvers/valibot'

import { apiErrorMessage } from '@shared/api/http'

import { portalKeys } from '@shared/api/queries'

import { ConfirmDialog } from '@shared/components/ConfirmDialog'

import { toApplyBody } from '@shared/domain/apply'

import type { MyApplyItem, PublicityListItem } from '@shared/api/contracts/guards/portal.guards'

import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'

import { usePagedQuery } from '@shared/hooks/usePagedQuery'

import { portalApplySchema, type PortalApplyForm } from '@shared/schema/portal'

import { formatDate } from '@shared/utils/format'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { Link, useNavigate } from '@tanstack/react-router'

import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Input,
  Pagination,
  Skeleton,
  Tag,
  Typography,
} from 'antd'

import { useEffect, useRef, useState } from 'react'

import { Controller, useForm } from 'react-hook-form'

import { APPLY_STATUS_META, portalApi } from '../../api/portal'

import { toast } from '../../stores/toast'

/** 附件上传上限:单个 10MB(前端前置拦截,与表单提示文案一致)。 */
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

const periodText = (s: string | null, e: string | null) =>
  `${formatDate(s, '不限')} ~ ${formatDate(e, '不限')}`

/** 项目申报列表(进行中)。 */
export function ProjectListView() {
  const list = usePagedQuery<PublicityListItem, Record<string, never>>({
    queryKey: portalKeys.projects.all,
    initialFilters: {},
    fetch: (q, signal) => portalApi.projects.list({ page: q.page, pageSize: q.pageSize }, signal),
  })
  return (
    <Flex vertical gap={16}>
      <Typography.Title level={4} style={{ margin: 0 }}>
        项目申报
      </Typography.Title>
      {list.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 96, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 96, width: '100%' }}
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
      ) : list.rows.length === 0 ? (
        <Empty description="暂无申报事项" />
      ) : (
        <>
          {list.rows.map((p) => (
            <Link
              key={p.id}
              to="/projects/$id"
              params={{ id: String(p.id) }}
              style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
            >
              <Card size="small" styles={{ body: { padding: 16 } }}>
                <Flex align="center" gap={8}>
                  <Typography.Text strong style={{ fontSize: 16, flex: 1, minWidth: 0 }}>
                    {p.title}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12, flexShrink: 0 }}>
                    申报期:{periodText(p.startDate, p.endDate)}
                  </Typography.Text>
                </Flex>
                {p.digest && (
                  <Typography.Text
                    type="secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {p.digest}
                  </Typography.Text>
                )}
              </Card>
            </Link>
          ))}
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Pagination
              size="small"
              total={list.total}
              pageSize={10}
              current={list.page}
              onChange={(p) => list.setPage(p)}
              showSizeChanger={false}
            />
          </div>
        </>
      )}
    </Flex>
  )
}

/** 项目详情(contentHtml 服务端消毒契约)+ 我要申报入口。 */
export function ProjectDetailView({ id }: { id: string }) {
  const detailId = Number(id)
  const navigate = useNavigate()
  // React Compiler purity:渲染期不得调用 new Date(),挂载时取一次时间快照即可
  const [now] = useState(() => Date.now())
  const item = useQuery({
    queryKey: portalKeys.project(detailId),
    queryFn: ({ signal }) => portalApi.projects.detail(detailId, signal),
    enabled: Number.isInteger(detailId) && detailId > 0,
  })
  const closed = item.data?.endDate
    ? now > new Date(`${item.data.endDate}T23:59:59`).getTime()
    : false
  if (!item.data) {
    return (
      <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
        <Typography.Text type="secondary">
          {item.isError ? '加载失败,请稍后重试' : item.isSuccess ? '项目不存在或已结束' : '加载中…'}
        </Typography.Text>
      </Card>
    )
  }
  const p = item.data
  // 原文链接只放行 http/https(该字段由管理端录入,防 javascript:/data: 伪协议直出)
  const safeSource = (() => {
    if (!p.sourceUrl) return null
    try {
      return new URL(p.sourceUrl).protocol === 'http:' || new URL(p.sourceUrl).protocol === 'https:'
        ? p.sourceUrl
        : null
    } catch {
      return null
    }
  })()
  return (
    <Card style={{ maxWidth: 860, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {p.title}
      </Typography.Title>
      <Typography.Text
        type="secondary"
        style={{ display: 'block', fontSize: 12, marginBottom: 16 }}
      >
        {p.author ? `发布:${p.author} · ` : ''}发布时间:{formatDate(p.createTime)} · 申报期:
        {periodText(p.startDate, p.endDate)}
      </Typography.Text>
      {/* 服务端已消毒,唯一允许的 HTML 注入点 */}
      <style>{`.rich-content img { max-width: 100%; }`}</style>
      <div
        className="rich-content"
        style={{ lineHeight: 1.9 }}
        dangerouslySetInnerHTML={{ __html: p.contentHtml }}
      />
      {safeSource && (
        <Typography.Text style={{ display: 'block', marginTop: 16 }}>
          原文链接:{' '}
          <a
            href={safeSource}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#2e7d32' }}
          >
            {safeSource}
          </a>
        </Typography.Text>
      )}
      <Flex align="center" justify="space-between" style={{ marginTop: 24 }}>
        <Typography.Text type={closed ? 'secondary' : 'success'}>
          {closed ? '申报已截止' : '申报进行中'}
        </Typography.Text>
        {!closed && (
          <Button
            type="primary"
            onClick={() =>
              void navigate({ to: '/projects/$id/apply', params: { id: String(p.id) } })
            }
          >
            我要申报
          </Button>
        )}
      </Flex>
    </Card>
  )
}

/** 申报表单:附件走文档上传接口(pdf/doc/docx ≤10MB,最多 6 个)。 */
export function ApplyFormView({ id }: { id: string }) {
  const publicityId = Number(id)
  const navigate = useNavigate()
  const detail = useQuery({
    queryKey: portalKeys.project(publicityId),
    queryFn: ({ signal }) => portalApi.projects.detail(publicityId, signal),
    enabled: Number.isInteger(publicityId) && publicityId > 0,
  })
  const [attachments, setAttachments] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)
  // Controller 受控接线(rhf register 直展依赖 ref.value 读值,antd Input 的 ref 是
  // 命令式句柄对象而非 DOM 元素,会把键入值刷成 undefined——同 web 登录页修复)
  const { control, handleSubmit, reset, formState } = useForm<PortalApplyForm>({
    resolver: valibotResolver(portalApplySchema),
    defaultValues: { title: '', digest: '' },
  })

  // 仅首次到达详情时预填标题:聚焦/重连引发的 detail 重取不得覆盖用户已输入内容
  const resettedFor = useRef<number | null>(null)
  useEffect(() => {
    if (detail.data && resettedFor.current !== publicityId) {
      resettedFor.current = publicityId
      reset({ title: `「${detail.data.title}」申报`, digest: '' })
    }
  }, [detail.data, publicityId, reset])

  const submit = useMutation({
    mutationFn: ({ values, key }: { values: PortalApplyForm; key: string }) =>
      // body 组装收敛到 @shared/domain/apply(R3-3),页面只做编排
      portalApi.projects.submit(toApplyBody(values, publicityId, attachments), key),
    onSuccess: () => {
      toast.success('申报提交成功,请等待审核')
      void navigate({ to: '/my-projects' })
    },
  })

  // 提交防重(R4-2):busy 期吞重入 + 成功后再点换新键
  const submitGuard = useGuardedSubmit(submit)

  // 上传入口收口:并发(uploading 互斥)/个数/大小三重前置校验,超限同步拒绝不发起请求(P7)
  const onUpload = async (file: File) => {
    if (uploading) return
    if (attachments.length >= 6) {
      toast.warning('附件最多 6 个')
      return
    }
    if (file.size > MAX_DOCUMENT_BYTES) {
      toast.warning('单个附件不能超过 10MB,请压缩后再上传')
      return
    }
    setUploading(true)
    try {
      const res = await portalApi.attachments.document(file)
      if (res?.url) setAttachments((urls) => [...urls, res.url])
      toast.success('附件已上传')
    } catch (e) {
      toast.error(apiErrorMessage(e, '上传失败'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card style={{ maxWidth: 720, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        项目申报
      </Typography.Title>
      <form
        noValidate
        onSubmit={handleSubmit((v) =>
          submitGuard.run((key) => void submit.mutateAsync({ values: v, key })),
        )}
      >
        <Flex vertical gap={16}>
          <div>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>
                申报标题<span style={{ color: '#ff4d4f' }}> *</span>
              </Typography.Text>
            </div>
            <Controller
              name="title"
              control={control}
              render={({ field }) => (
                <Input {...field} maxLength={100} status={formState.errors.title ? 'error' : ''} />
              )}
            />
            {formState.errors.title && (
              <div role="alert" style={{ marginTop: 2 }}>
                <Typography.Text type="danger">{formState.errors.title.message}</Typography.Text>
              </div>
            )}
          </div>
          <div>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>申报说明</Typography.Text>
            </div>
            <Controller
              name="digest"
              control={control}
              render={({ field }) => (
                <Input.TextArea
                  {...field}
                  rows={6}
                  placeholder="简要说明申报内容、实施条件与预期成效"
                  maxLength={2000}
                />
              )}
            />
          </div>
          <Flex vertical gap={4}>
            {/* 原生 hidden input + 受控触发:保留自管 FormData 语义(antd Button 在 label 内不会联动原生 input) */}
            <div>
              <Button size="small" disabled={uploading} onClick={() => fileRef.current?.click()}>
                上传附件
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.doc,.docx"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onUpload(file)
                  e.target.value = ''
                }}
              />
            </div>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              支持 pdf/doc/docx,单个不能超过 10MB,最多 6 个
            </Typography.Text>
            {attachments.map((url) => (
              <Flex key={url} align="center" gap={8}>
                <Typography.Text
                  type="secondary"
                  style={{
                    fontSize: 12,
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                  }}
                >
                  · {url.split('/').pop()}
                </Typography.Text>
                <Button
                  size="small"
                  color="danger"
                  variant="text"
                  style={{ flexShrink: 0 }}
                  onClick={() => setAttachments((urls) => urls.filter((u) => u !== url))}
                >
                  移除
                </Button>
              </Flex>
            ))}
          </Flex>
          {submit.isError && <Alert type="error" title={apiErrorMessage(submit.error)} />}
          <Flex gap={8} justify="flex-end">
            <Button
              onClick={() =>
                void navigate({ to: '/projects/$id', params: { id: String(publicityId) } })
              }
            >
              取消
            </Button>
            <Button type="primary" htmlType="submit" disabled={submit.isPending || uploading}>
              {submit.isPending ? '提交中…' : '提交申报'}
            </Button>
          </Flex>
        </Flex>
      </form>
    </Card>
  )
}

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
