import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { portalKeys } from '@shared/api/queries'
import { toApplyBody } from '@shared/domain/apply'
import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'
import { portalApplySchema, type PortalApplyForm } from '@shared/schema/portal'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { portalApi } from '../../api/portal'
import { toast } from '../../stores/toast'

/** 附件上传上限:单个 10MB(前端前置拦截,与表单提示文案一致)。 */
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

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
