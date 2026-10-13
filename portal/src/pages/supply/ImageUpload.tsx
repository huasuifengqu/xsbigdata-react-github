import { safeAttachmentHref } from '@shared/utils/url'
import { Button, Flex, Typography } from 'antd'

/** 图片上传内件:已传图缩略 + 删除角标 + "+" 选图入口(label 包裹原生 hidden input)。 */
export function ImageUpload({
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
              // 上传预览缩略图非首屏资源:懒加载 + 异步解码,不挤占首屏带宽与主线程
              loading="lazy"
              decoding="async"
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
              aria-label="删除图片"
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
        最多 6 张,支持 jpg/jpeg/png/webp,单张不能超过 5MB
      </Typography.Text>
    </Flex>
  )
}
