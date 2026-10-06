import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { toSupplyBody } from '@shared/domain/supply'
import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'
import { portalSupplySchema, type PortalSupplyForm } from '@shared/schema/portal'
import { keyActivator } from '@shared/utils/a11y'
import { formatDate } from '@shared/utils/format'
import { safeAttachmentHref } from '@shared/utils/url'
import { supplyRowActions, useSupplyList, useSupplyRowActions } from '@shared/vm/portal'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  Alert,
  Button,
  Card,
  Empty,
  Flex,
  Input,
  Modal,
  Pagination,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
} from 'antd'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'

import {
  portalApi,
  SUPPLY_CATEGORY_LABELS,
  SUPPLY_STATUS_META,
  type MySupplyDetail,
  type SupplyCategory,
} from '../../api/portal'
import { toast } from '../../stores/toast'

const CATEGORIES = Object.entries(SUPPLY_CATEGORY_LABELS) as [SupplyCategory, string][]

/** 图片上传上限:单张 5MB(前端前置拦截,与表单提示文案一致)。 */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

/** 供需列表:分类页签 + 分页(取数编排收口在 @shared/vm/portal 的 useSupplyList,R5-3)。 */
export function SupplyListView() {
  const navigate = useNavigate()
  const list = useSupplyList(portalApi.supply)
  const category = list.filters.category || null
  const setCategoryAndCommit = (next: SupplyCategory | null) =>
    list.commit({ category: next ?? '' })

  return (
    <Flex vertical gap={16}>
      <Flex align="center" gap={8} wrap="wrap">
        <Button
          size="small"
          type={category === null ? 'primary' : 'default'}
          onClick={() => setCategoryAndCommit(null)}
        >
          全部
        </Button>
        {CATEGORIES.map(([value, label]) => (
          <Button
            key={value}
            size="small"
            type={category === value ? 'primary' : 'default'}
            onClick={() => setCategoryAndCommit(value)}
          >
            {label}
          </Button>
        ))}
        <Button
          type="primary"
          style={{ marginLeft: 'auto' }}
          onClick={() => void navigate({ to: '/supply/publish' })}
        >
          发布供需
        </Button>
      </Flex>
      {list.isPending ? (
        <Flex vertical gap={12}>
          <Skeleton.Node
            active
            style={{ height: 118, width: '100%' }}
            styles={{ root: { width: '100%' } }}
          />
          <Skeleton.Node
            active
            style={{ height: 118, width: '100%' }}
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
        <Empty description="暂无供需信息" />
      ) : (
        <>
          {/* auto-fill 栅格自适应列数 */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
              gap: 12,
            }}
          >
            {list.rows.map((s) => (
              <Link
                key={s.id}
                to="/supply/$id"
                params={{ id: String(s.id) }}
                style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}
              >
                <Card size="small" styles={{ body: { padding: 16 } }}>
                  <Flex align="center" gap={8} style={{ marginBottom: 4 }}>
                    <Tag color="green">{SUPPLY_CATEGORY_LABELS[s.category]}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {formatDate(s.createTime)}
                    </Typography.Text>
                  </Flex>
                  <Typography.Text strong style={{ display: 'block', marginBottom: 4 }}>
                    {s.title}
                  </Typography.Text>
                  <Typography.Text
                    type="secondary"
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {s.content}
                  </Typography.Text>
                </Card>
              </Link>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Pagination
              size="small"
              total={list.total}
              pageSize={12}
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

/** 供需详情:纯文本正文(用户内容不注入 HTML)+ 图片组 + 联系卡。 */
export function SupplyDetailView({ id }: { id: string }) {
  const detailId = Number(id)
  const item = useQuery({
    queryKey: portalKeys.supply.detail(detailId),
    queryFn: ({ signal }) => portalApi.supply.detail(detailId, signal),
    enabled: Number.isInteger(detailId) && detailId > 0,
  })
  const [preview, setPreview] = useState<string | null>(null)
  if (!item.data) {
    return (
      <Card style={{ textAlign: 'center' }} styles={{ body: { padding: 48 } }}>
        <Typography.Text type="secondary">
          {item.isError ? '加载失败,请稍后重试' : item.isSuccess ? '信息不存在或已下架' : '加载中…'}
        </Typography.Text>
      </Card>
    )
  }
  const s = item.data
  // 用户提交的图片 URL 直出 img src 前过协议白名单(后端形状校验为主闸,这里兜历史数据)
  const images = (s.images ?? '')
    .split(',')
    .map((x) => safeAttachmentHref(x.trim()))
    .filter((x): x is string => !!x)
  return (
    <Card style={{ maxWidth: 860, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Flex align="center" gap={8} style={{ marginBottom: 8 }}>
        <Tag color="green">{SUPPLY_CATEGORY_LABELS[s.category]}</Tag>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {formatDate(s.createTime)}
        </Typography.Text>
      </Flex>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {s.title}
      </Typography.Title>
      <div style={{ whiteSpace: 'pre-line', lineHeight: 1.9, marginBottom: 16, fontSize: 16 }}>
        {s.content}
      </div>
      {images.length > 0 && (
        <Flex wrap="wrap" gap={8} style={{ marginBottom: 16 }}>
          {images.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setPreview(src)}
              onKeyDown={keyActivator(() => setPreview(src))}
              style={{
                padding: 0,
                border: 'none',
                background: 'none',
                cursor: 'zoom-in',
                display: 'inline-flex',
              }}
            >
              <img
                src={src}
                style={{
                  height: 120,
                  width: 180,
                  objectFit: 'cover',
                  borderRadius: 8,
                  border: '1px solid #f0f0f0',
                }}
                alt="供需图片"
              />
            </button>
          ))}
        </Flex>
      )}
      <Card size="small" styles={{ body: { padding: 12 } }}>
        <div>
          <Typography.Text>联系人:{s.contactName ?? '发布者'}</Typography.Text>
        </div>
        <div>
          <Typography.Text>联系电话:{s.contactPhone}</Typography.Text>
        </div>
      </Card>
      {preview && (
        <Modal open onCancel={() => setPreview(null)} footer={null} width={1000}>
          <button
            type="button"
            onClick={() => setPreview(null)}
            onKeyDown={keyActivator(() => setPreview(null))}
            style={{
              padding: 0,
              border: 'none',
              background: 'none',
              cursor: 'zoom-out',
              display: 'inline-flex',
            }}
          >
            <img src={preview} style={{ maxWidth: '100%' }} alt="图片预览" />
          </button>
        </Modal>
      )}
    </Card>
  )
}

/** 发布/修改一体表单(带 id 即修改;图片经上传接口取能力 URL)。 */
export function SupplyPublishView({ id }: { id?: string }) {
  const editId = id ? Number(id) : undefined
  const detail = useQuery({
    // detail 段与"我的供需"列表(list 段)隔离,避免分页数字与详情 id 撞缓存
    queryKey: portalKeys.mySupply.detail(editId),
    queryFn: ({ signal }) => portalApi.supply.myDetail(editId!, signal),
    enabled: editId != null,
  })
  // 外件等待详情(修改模式);就绪后以 key 重挂表单内件,初始值即回填
  if (editId != null) {
    return (
      <Card style={{ maxWidth: 720, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
        <Typography.Title level={4} style={{ marginTop: 0 }}>
          修改供需
        </Typography.Title>
        {detail.isError ? (
          <Alert type="error" title="信息加载失败" style={{ marginBottom: 16 }} />
        ) : detail.data ? (
          <SupplyForm key={detail.data.id} initial={detail.data} />
        ) : (
          <Typography.Text type="secondary">加载中…</Typography.Text>
        )}
      </Card>
    )
  }
  return <SupplyForm />
}

/** 表单内件:无 editId = 新增;有 initial = 修改(initial 即回显)。 */
function SupplyForm({ initial }: { initial?: MySupplyDetail }) {
  const navigate = useNavigate()
  const editId = initial?.id
  const [category, setCategory] = useState<SupplyCategory>(initial?.category ?? 'Other')
  const [images, setImages] = useState<string[]>((initial?.images ?? '').split(',').filter(Boolean))
  const [uploading, setUploading] = useState(false)

  // Controller 受控接线:register 直展依赖 ref.value 读值,antd Input 的 ref 是命令式
  // 句柄而非 DOM 元素,会把键入值刷成 undefined
  const { control, handleSubmit, formState } = useForm<PortalSupplyForm>({
    resolver: valibotResolver(portalSupplySchema),
    defaultValues: {
      title: initial?.title ?? '',
      content: initial?.content ?? '',
      contactName: initial?.contactName ?? '',
      contactPhone: initial?.contactPhone ?? '',
    },
  })

  // 动作编排收口在 @shared/vm/portal(R5-3):发布/修改一体 mutation,成功整域失效;
  // toast 文案与跳转是门户皮层的呈现语义,经 mutate 级回调挂回
  const { save } = useSupplyRowActions(portalApi.supply)

  // 提交防重(R4-2):busy 期吞重入 + 成功后再点换新键
  const submitGuard = useGuardedSubmit(save)

  const onSubmit = handleSubmit((v) =>
    submitGuard.run(
      (key) =>
        void save.mutateAsync(
          { body: toSupplyBody(v, { category, images }), key, editId },
          {
            onSuccess: () => {
              toast.success(
                editId != null ? '已更新,重新进入审核队列' : '发布成功,审核通过后公开展示',
              )
              void navigate({ to: '/my-supply' })
            },
          },
        ),
    ),
  )

  // 上传入口收口:并发(uploading 互斥)/张数/大小三重前置校验,超限同步拒绝不发起请求,
  // 避免并发选文件绕过 images.length 检查(P7)
  const onUpload = async (file: File) => {
    if (uploading) return
    if (images.length >= 6) {
      toast.warning('图片最多 6 张')
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.warning('单张图片不能超过 5MB,请压缩后再上传')
      return
    }
    setUploading(true)
    try {
      const res = await portalApi.attachments.image(file)
      if (res?.url) setImages((urls) => [...urls, res.url])
    } catch (e) {
      toast.error(apiErrorMessage(e, '上传失败'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <Card style={{ maxWidth: 720, margin: '0 auto' }} styles={{ body: { padding: 24 } }}>
      <Typography.Title level={4} style={{ marginTop: 0 }}>
        {editId != null ? '修改供需' : '发布供需'}
      </Typography.Title>
      {editId != null && (
        <Alert
          type="info"
          title="修改提交后将重新进入审核队列,审核通过前他人不可见。"
          style={{ marginBottom: 16 }}
        />
      )}
      <form noValidate onSubmit={onSubmit}>
        <Flex vertical gap={16}>
          <Flex gap={8} wrap="wrap">
            {CATEGORIES.map(([value, label]) => (
              <Button
                key={value}
                size="small"
                type={category === value ? 'primary' : 'default'}
                onClick={() => setCategory(value)}
              >
                {label}
              </Button>
            ))}
          </Flex>
          <div>
            <div style={{ marginBottom: 4 }}>
              <Typography.Text>
                标题<span style={{ color: '#ff4d4f' }}> *</span>
              </Typography.Text>
            </div>
            <Controller
              name="title"
              control={control}
              render={({ field }) => (
                <Input {...field} maxLength={80} status={formState.errors.title ? 'error' : ''} />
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
              <Typography.Text>
                描述<span style={{ color: '#ff4d4f' }}> *</span>
              </Typography.Text>
            </div>
            <Controller
              name="content"
              control={control}
              render={({ field }) => (
                <Input.TextArea
                  {...field}
                  rows={6}
                  maxLength={2000}
                  status={formState.errors.content ? 'error' : ''}
                />
              )}
            />
            {formState.errors.content && (
              <div role="alert" style={{ marginTop: 2 }}>
                <Typography.Text type="danger">{formState.errors.content.message}</Typography.Text>
              </div>
            )}
          </div>
          <Flex gap={16}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>联系人(选填)</Typography.Text>
              </div>
              <Controller
                name="contactName"
                control={control}
                render={({ field }) => <Input {...field} />}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ marginBottom: 4 }}>
                <Typography.Text>
                  联系电话<span style={{ color: '#ff4d4f' }}> *</span>
                </Typography.Text>
              </div>
              <Controller
                name="contactPhone"
                control={control}
                render={({ field }) => (
                  <Input {...field} status={formState.errors.contactPhone ? 'error' : ''} />
                )}
              />
              {formState.errors.contactPhone && (
                <div role="alert" style={{ marginTop: 2 }}>
                  <Typography.Text type="danger">
                    {formState.errors.contactPhone.message}
                  </Typography.Text>
                </div>
              )}
            </div>
          </Flex>
          <ImageUpload
            images={images}
            uploading={uploading}
            onUpload={(f) => void onUpload(f)}
            onRemove={(url) => setImages((urls) => urls.filter((u) => u !== url))}
          />
          {save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
          <Flex gap={8} justify="flex-end">
            <Button
              onClick={() => void navigate({ to: editId != null ? '/my-supply' : '/supply' })}
            >
              取消
            </Button>
            <Button type="primary" htmlType="submit" disabled={save.isPending || uploading}>
              {save.isPending ? '提交中…' : '提交'}
            </Button>
          </Flex>
        </Flex>
      </form>
    </Card>
  )
}

function ImageUpload({
  images,
  uploading,
  onUpload,
  onRemove,
}: {
  images: string[]
  uploading: boolean
  onUpload: (file: File) => void
  onRemove: (url: string) => void
}) {
  return (
    <Flex vertical gap={8}>
      <Flex wrap="wrap" gap={8}>
        {images.map((url) => (
          <div key={url} style={{ position: 'relative', width: 110, height: 82 }}>
            <img
              src={safeAttachmentHref(url) ?? undefined}
              style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 8 }}
              alt="已上传图片"
            />
            <Button
              size="small"
              color="danger"
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                minWidth: 0,
                background: 'rgba(255,255,255,0.85)',
              }}
              onClick={() => onRemove(url)}
            >
              ×
            </Button>
          </div>
        ))}
        {/* label 包裹原生 hidden input:label 内无非交互元素,点击 "+" 盒即触发文件选择(自管 FormData) */}
        <label style={{ cursor: uploading ? 'wait' : 'pointer', display: 'inline-block' }}>
          <div
            style={{
              width: 110,
              height: 82,
              border: '1px dashed #f0f0f0',
              borderRadius: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(0, 0, 0, 0.45)',
              fontSize: 22,
            }}
          >
            +
          </div>
          <input
            type="file"
            accept=".jpg,.jpeg,.png,.webp"
            hidden
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) onUpload(file)
              e.target.value = ''
            }}
          />
        </label>
      </Flex>
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        最多 6 张,jpg/png/webp,单张 ≤5MB
      </Typography.Text>
    </Flex>
  )
}

/** 我的供需:状态流转(修改/撤销/删除)+ 详情弹窗。 */
export function MySupplyView() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  // list 段与编辑详情(detail 段)拆开:二者数据形状不同,同 key 会互相污染缓存
  const list = useQuery({
    queryKey: portalKeys.mySupply.list(page),
    queryFn: ({ signal }) => portalApi.supply.myList({ page, pageSize: 10 }, signal),
  })
  const [detail, setDetail] = useState<MySupplyDetail | null>(null)
  // 破坏性操作确认(物理删除不可恢复 / 撤销改变公开可见性):open + busy + mutateAsync 三件套
  const [confirm, setConfirm] = useState<{
    kind: 'withdraw' | 'remove'
    id: number
    title: string
  } | null>(null)

  // 撤销/删除动作收口在 @shared/vm/portal(R5-3):成功整域失效;toast 留在皮层
  const { withdraw, remove } = useSupplyRowActions(portalApi.supply)

  // 详情打开失败要有响应(P10):兜底文案经 apiErrorMessage,服务端口径可见
  const openDetail = async (id: number) => {
    try {
      const d = await portalApi.supply.myDetail(id)
      if (d) setDetail(d)
    } catch (e) {
      toast.error(apiErrorMessage(e, '详情加载失败'))
    }
  }

  // 确认后执行:成功/失败都有 toast,弹窗落定关闭(busy 期由 ConfirmDialog 守卫误关)
  const onConfirm = () => {
    if (!confirm) return
    const run =
      confirm.kind === 'remove'
        ? remove.mutateAsync(confirm.id).then(() => toast.success('已删除'))
        : withdraw.mutateAsync(confirm.id).then(() => toast.success('已撤销'))
    void run.catch((e) => toast.error(apiErrorMessage(e))).finally(() => setConfirm(null))
  }

  return (
    <Flex vertical gap={16}>
      <Flex align="center">
        <Typography.Title level={4} style={{ margin: 0, flex: 1 }}>
          我的供需
        </Typography.Title>
        <Button type="primary" onClick={() => void navigate({ to: '/supply/publish' })}>
          发布第一条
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
                  <Typography.Text
                    style={{ flex: 1, minWidth: 0, fontSize: 16, cursor: 'pointer' }}
                    onClick={() => void openDetail(s.id)}
                  >
                    {s.title}
                  </Typography.Text>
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
                    撤销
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
          title={confirm.kind === 'remove' ? '删除供需' : '撤销供需'}
          message={
            confirm.kind === 'remove'
              ? `确认删除「${confirm.title}」?删除为物理删除,记录不可恢复。`
              : `确认撤销「${confirm.title}」?撤销后将退出审核并从公开列表下架,他人不可再查看。`
          }
          confirmText={confirm.kind === 'remove' ? '删除' : '确定'}
          confirmColor={confirm.kind === 'remove' ? 'error' : 'warning'}
          busy={confirm.kind === 'remove' ? remove.isPending : withdraw.isPending}
          onClose={() => setConfirm(null)}
          onConfirm={onConfirm}
        />
      )}

      <Modal
        open={!!detail}
        title="供需详情"
        width={560}
        onCancel={() => setDetail(null)}
        footer={[
          <Button key="close" onClick={() => setDetail(null)}>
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
    </Flex>
  )
}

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
      {meta?.label ?? status}
    </Tag>
  )
  return reason ? <Tooltip title={reason}>{tag}</Tooltip> : tag
}
