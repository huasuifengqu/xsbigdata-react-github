import type { MapPoint, ValveStateInfo } from '@/api/screen'

import { screenApi } from '@/api/screen'
import { useAuthStore } from '@/stores/auth'
import { toast } from '@/stores/toast'
import { apiErrorMessage } from '@shared/api/http'
import { screenKeys } from '@shared/api/queries'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, type ReactNode } from 'react'

import { useHlsPlayer } from '../../../hooks/useHlsPlayer'
import { TEXT_BTN_STYLE, smallBtnStyle } from './styles'

import './dialogs.css'

/**
 * 详情大屏浮层弹窗对(R3-4 拆解自 IndustryDetailScreen.tsx,逐字段搬运):
 * 摄像机播放弹窗(取 map-points 的 value 为拉流地址)+ 阀门三态控制弹窗(5s 轮询)。
 * 容器为原生 <dialog>+showModal(审查 §2.5):焦点自动圈定、Esc 关闭、背景 inert、
 * ::backdrop 遮罩全由浏览器/样式单提供,组件不再手写遮罩键盘分支。
 */

/**
 * 大屏浮层容器:挂载即 showModal,关闭统一走 close 事件回调父级 onClose。
 * 点击 dialog 自身(遮罩空白,内容区外)即 close,与原"target===currentTarget"语义等价。
 */
function ScreenDialog({
  label,
  onClose,
  children,
}: {
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement | null>(null)
  useEffect(() => {
    const dlg = ref.current
    if (!dlg) return
    // onClose 为父级内联箭头,身份随渲染变化会重跑本 effect:已打开时不可重复 showModal
    if (!dlg.open) dlg.showModal()
    // Esc 触发 cancel → 浏览器默认 close → 统一经 close 事件收口到 onClose
    const handleClose = () => onClose()
    // 遮罩空白点击:dialog 铺满视口,命中 dialog 本身即非内容区(点击不会落到 ::backdrop)
    const handleClick = (e: MouseEvent) => {
      if (e.target === dlg) dlg.close()
    }
    dlg.addEventListener('close', handleClose)
    dlg.addEventListener('click', handleClick)
    return () => {
      dlg.removeEventListener('close', handleClose)
      dlg.removeEventListener('click', handleClick)
    }
  }, [onClose])
  return (
    <dialog ref={ref} className="screen-dialog" aria-label={label}>
      {children}
    </dialog>
  )
}

/** 摄像机播放弹窗。 */
export function CameraDialog({ point, onClose }: { point: MapPoint; onClose: () => void }) {
  const url = point.value ?? ''
  const { videoRef, error, autoplayBlocked, resume } = useHlsPlayer(url)
  return (
    <ScreenDialog label={`${point.name}播放`} onClose={onClose}>
      <div
        style={{
          width: '62%',
          backgroundColor: '#071f1a',
          border: '1px solid #2c6e5c',
          borderRadius: 4,
          padding: 8,
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 4,
          }}
        >
          <div style={{ fontSize: 13, color: '#45e0b0' }}>{point.name}</div>
          <button type="button" style={TEXT_BTN_STYLE} onClick={onClose}>
            关闭
          </button>
        </div>
        {error ? (
          // 深色警示提示条(半透明警示色底,无图标)
          <div
            style={{
              padding: '6px 16px',
              borderRadius: 4,
              fontSize: 13,
              backgroundColor: 'rgba(232,161,60,0.15)',
              color: '#ffd76e',
            }}
          >
            {error}
          </div>
        ) : (
          <div style={{ position: 'relative' }}>
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              controls
              style={{ width: '100%', background: '#000' }}
            />
            {/* 自动播放被拦截:覆盖层保留画面,点击带手势播放(不可把 video 换出成提示) */}
            {autoplayBlocked && (
              <button
                type="button"
                onClick={resume}
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'rgba(0,0,0,0.45)',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#eafff7',
                  fontSize: 15,
                }}
              >
                已阻止自动播放,点击播放视频
              </button>
            )}
          </div>
        )}
      </div>
    </ScreenDialog>
  )
}

/** 阀门三态控制弹窗:5s 轮询状态,pending 禁用,当前态高亮。 */
export function ValveDialog({
  deviceId,
  title,
  onClose,
}: {
  deviceId: number
  title: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const valve = useQuery({
    queryKey: screenKeys.valve(deviceId),
    queryFn: ({ signal }) => screenApi.industryScreen.valve(deviceId, signal),
    refetchInterval: 5000,
  })
  const cmd = useMutation({
    mutationFn: (order: 'AC-OPEN' | 'AC-CLOSE' | 'AC-STOP') =>
      screenApi.industryScreen.valveCommand(deviceId, order),
    onSuccess: () => {
      toast.success('控制命令已提交')
      void queryClient.invalidateQueries({ queryKey: screenKeys.valve(deviceId) })
    },
    // 对齐 monitor 页同场景:失败在弹窗内呈现错误条 + toast 双反馈
    onError: (e) => toast.error(apiErrorMessage(e, '指令下发失败')),
  })
  const state: ValveStateInfo | undefined = valve.data ?? undefined
  const canControl = useHasControl()
  const btnDisabled = !canControl || !!state?.pending || cmd.isPending
  return (
    <ScreenDialog label={title} onClose={onClose}>
      {/* 弹窗面板:底色 rgba(8,35,29,0.98)、边框 #2c6e5c、浅投影 */}
      <div
        style={{
          width: 360,
          padding: 16,
          backgroundColor: 'rgba(8,35,29,0.98)',
          border: '1px solid #2c6e5c',
          borderRadius: 4,
          boxShadow:
            '0px 2px 1px -1px rgba(0,0,0,0.2), 0px 1px 1px 0px rgba(0,0,0,0.14), 0px 1px 3px 0px rgba(0,0,0,0.12)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <div style={{ fontSize: 14, color: '#45e0b0' }}>{title}</div>
          <button type="button" style={TEXT_BTN_STYLE} onClick={onClose}>
            ×
          </button>
        </div>
        {state?.pending && (
          // 深色信息提示条
          <div
            style={{
              marginBottom: 8,
              padding: '6px 16px',
              borderRadius: 4,
              fontSize: 13,
              backgroundColor: 'rgba(109,200,236,0.15)',
              color: '#6dc8ec',
            }}
          >
            执行中(命令在途)…
          </div>
        )}
        {valve.isError && (
          // 深色错误提示条
          <div
            style={{
              marginBottom: 8,
              padding: '6px 16px',
              borderRadius: 4,
              fontSize: 13,
              backgroundColor: 'rgba(232,104,74,0.15)',
              color: '#e8684a',
            }}
          >
            {apiErrorMessage(valve.error, '阀门状态查询失败')}
          </div>
        )}
        {cmd.isError && (
          // 深色错误提示条(指令下发失败,与上方查询失败条同款式)
          <div
            style={{
              marginBottom: 8,
              padding: '6px 16px',
              borderRadius: 4,
              fontSize: 13,
              backgroundColor: 'rgba(232,104,74,0.15)',
              color: '#e8684a',
            }}
          >
            {apiErrorMessage(cmd.error, '指令下发失败')}
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          {(
            [
              ['AC-OPEN', '开', true],
              ['AC-CLOSE', '关', false],
              ['AC-STOP', '停', null],
            ] as const
          ).map(([order, label, onState]) => (
            <button
              key={order}
              type="button"
              disabled={btnDisabled}
              // mutate(非 mutateAsync):失败交由 onError 的 toast 与弹窗内错误条,不产生逃逸 rejection
              onClick={() => cmd.mutate(order)}
              style={{
                ...smallBtnStyle(
                  !!state && order !== 'AC-STOP' && state.onOff === onState,
                  order === 'AC-OPEN'
                    ? '#2e7d32'
                    : order === 'AC-CLOSE'
                      ? '#ed6c02'
                      : 'rgba(0,0,0,0.87)',
                  order === 'AC-STOP' ? 'rgba(0,0,0,0.23)' : undefined,
                ),
                ...(btnDisabled ? { opacity: 0.45, cursor: 'not-allowed' } : {}),
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div style={{ fontSize: 12, color: '#5d7092', marginTop: 8, textAlign: 'center' }}>
          {canControl ? '命令经 Migrator 转发至老采集机执行' : '无控制权限,仅查看'}
        </div>
      </div>
    </ScreenDialog>
  )
}

function useHasControl(): boolean {
  const hasPermission = useAuthStore((s) => s.hasPermission)
  return hasPermission('controller:control')
}
