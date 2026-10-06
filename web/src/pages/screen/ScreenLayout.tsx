import { keyActivator } from '@shared/utils/a11y'
import { Outlet, useRouter } from '@tanstack/react-router'
import { ConfigProvider, theme as antdTheme } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { useMemo, type ReactNode } from 'react'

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
  // 返回上一级:TanStack 的 navigate 只认目标位置不收数字步数,
  // 历史栈回退一页走 router.history.back()(语义同为浏览器历史栈弹出)
  const goBack = () => router.history.back()
  return (
    <div
      style={{
        position: 'relative',
        height: '100vh',
        width: '100vw',
        overflow: 'hidden',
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
        <button
          type="button"
          onClick={goBack}
          onKeyDown={keyActivator(goBack)}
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
