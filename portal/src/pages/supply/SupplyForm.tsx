import { valibotResolver } from '@hookform/resolvers/valibot'
import { apiErrorMessage } from '@shared/api/http'
import { toSupplyBody } from '@shared/domain/supply'
import { useGuardedSubmit } from '@shared/hooks/useGuardedSubmit'
import { portalSupplySchema, type PortalSupplyForm } from '@shared/schema/portal'
import { useSupplyRowActions } from '@shared/vm/portal'
import { useNavigate } from '@tanstack/react-router'
import { Alert, Button, Card, Flex, Input, Typography } from 'antd'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'

import { portalApi, type MySupplyDetail, type SupplyCategory } from '../../api/portal'
import { toast } from '../../stores/toast'
import { CATEGORIES, MAX_IMAGE_BYTES } from './constants'
import { ImageUpload } from './ImageUpload'

/** 表单内件:无 editId = 新增;有 initial = 修改(initial 即回显)。 */
export function SupplyForm({ initial }: { initial?: MySupplyDetail }) {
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
