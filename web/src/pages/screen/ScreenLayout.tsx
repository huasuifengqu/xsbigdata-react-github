import { useWakeLock } from '@/hooks/useWakeLock'

import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons'

import { Outlet, useRouter } from '@tanstack/react-router'
import { ConfigProvider, theme as antdTheme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useEffect, useMemo, useState, type ReactNode } from 'react'

export function ScreenShell() {
  return (
    <ScreenTheme>
      <ScreenLayout />
    </ScreenTheme>
  )
}

/**
 * 大屏深色主题(嵌套在管理端 XsTheme 内,仅 /screen/* 路由生效):
 * inherit:false 与全局明暗彻底隔离(固定深色,不随主题切换),青绿主色 #45e0b0;
 * 组件形态走 darkAlgorithm。
 */
export function ScreenTheme({ children }: { children: ReactNode }) {
  const themeConfig = useMemo(
    () => ({
      inherit: false as const,
      algorithm: antdTheme.darkAlgorithm,
      token: { colorPrimary: '#45e0b0', colorInfo: '#45e0b0', colorBgBase: '#071f1a' },
    }),
    [],
  )
  return (
    <ConfigProvider locale={zhCN} theme={themeConfig}>
      {children}
    </ConfigProvider>
  )
}

/** 大屏布局壳(布局路由):满屏深色 + 顶部口号/回管理端 + 天气条;子屏经 Outlet 渲染。 */
export function ScreenLayout() {
  const router = useRouter()
  // 大屏常驻展示:申请屏幕唤醒锁防息屏(不支持/非安全上下文静默,见 hook 内注释)
  useWakeLock()

  // 一键全屏:切换 document 全屏态;图标跟随 fullscreenElement 单一事实源
  const [isFullscreen, setIsFullscreen] = useState(() => document.fullscreenElement != null)
  useEffect(() => {
    // fullscreenchange({ signal })跟踪状态:Esc/浏览器自带退出全屏同样被捕获
    const controller = new AbortController()
    document.addEventListener(
      'fullscreenchange',
      () => setIsFullscreen(document.fullscreenElement != null),
      { signal: controller.signal },
    )
    return () => controller.abort()
  }, [])
  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {})
    } else {
      void document.documentElement.requestFullscreen().catch(() => {})
    }
  }

  // 返回上一级:TanStack 的 navigate 只认目标位置不收数字步数,
  // 历史栈回退一页走 router.history.back()(语义同为浏览器历史栈弹出)
  const goBack = () => router.history.back()
  return (
    <div
      style={{
        position: 'relative',
        // 高度走动态视口单位(html/#root 无高度链,100% 会塌陷),避免移动端地址栏抖动;
        // 宽度回 100%:100vw 含滚动条轨道,有纵向滚动条时会把页面撑出横向溢出
        height: '100dvh',
        width: '100%',
        overflow: 'hidden',
        // 预留滚动条轨道占位,内容增减不引发布局横跳
        scrollbarGutter: 'stable',
        // 大屏背景:田园实景横幅,页面标题由背景图自带
        background: 'url(/img/screen/bg01.avif) center top / cover no-repeat #071f1a',
        color: '#e8f5ef',
      }}
    >
      {/* 右上横排:口号 + 前往管理后台 + 圆形返回按钮 */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          right: 32,
          zIndex: 20,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          pointerEvents: 'none',
        }}
      >
        <span
          style={{
            fontFamily: 'cursive',
            fontWeight: 600,
            color: 'rgba(209,250,229,0.8)',
            fontSize: 20,
            letterSpacing: '0.35em',
          }}
        >
          重农务本,国之大纲
        </span>
        {/* 一键全屏:与返回按钮同款形态(图标钮 + 悬停放大,样式见 .screen-fullscreen-btn) */}
        <button
          type="button"
          className="screen-fullscreen-btn"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
          title={isFullscreen ? '退出全屏' : '进入全屏'}
        >
          {isFullscreen ? (
            <FullscreenExitOutlined style={{ fontSize: 22, color: 'rgba(209,250,229,0.85)' }} />
          ) : (
            <FullscreenOutlined style={{ fontSize: 22, color: 'rgba(209,250,229,0.85)' }} />
          )}
        </button>
        <button
          type="button"
          onClick={goBack}
          aria-label="返回上一级"
          title="返回上一级"
          style={{
            padding: 0,
            border: 'none',
            background: 'none',
            cursor: 'pointer',
            pointerEvents: 'auto',
            display: 'inline-flex',
          }}
        >
          <img
            className="screen-return-img"
            src="/img/screen/return1.webp"
            alt="返回上一级"
            style={{
              width: 38,
              height: 38,
              objectFit: 'contain',
              filter: 'drop-shadow(0 0 6px rgba(69,224,176,0.45))',
            }}
          />
        </button>
      </div>
      <div style={{ height: '100%' }}>
        <Outlet />
      </div>
    </div>
  )
}
