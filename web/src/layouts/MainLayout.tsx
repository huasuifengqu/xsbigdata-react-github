import {
  BellOutlined,
  DownOutlined,
  LockOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MoonOutlined,
  SafetyOutlined,
  SunOutlined,
} from '@ant-design/icons'
import { alertEventKeys, portalKeys } from '@shared/api/queries'
import { SiteFooter } from '@shared/components/SiteFooter'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Outlet, useNavigate } from '@tanstack/react-router'
import { Avatar, Badge, Button, Dropdown, Flex, Layout, Tag, Tooltip, Typography } from 'antd'
import type { MenuProps } from 'antd'

import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import { devicesApi } from '../api/devices'
import {
  onAlertPush,
  onUnreadChanged,
  setAlertBaseGetter,
  startAlertHub,
  stopAlertHub,
} from '../api/signalr'
import { siteApi } from '../api/site'
import { MenuList } from '../components/MenuList'
import { Can } from '../components/Can'
import { PERMS } from '../api/perms'
import { PageHeader } from '../components/PageHeader'
import { useAuthActions } from '../hooks/useAuthActions'
import { useAuthStore } from '../stores/auth'
import { useThemeStore } from '../stores/theme'
import { toast } from '../stores/toast'

// 登录后才用的自助弹窗(M-P1):按需分包,未登录首访不再为它们付包体;
// 两弹窗关闭时均自清状态,open 时才条件挂载(lazy 首次渲染才拉 chunk),语义与常驻等价
const ChangePasswordDialog = lazy(() =>
  import('../components/ChangePasswordDialog').then((m) => ({ default: m.ChangePasswordDialog })),
)
const TwoFactorDialog = lazy(() =>
  import('../components/TwoFactorDialog').then((m) => ({ default: m.TwoFactorDialog })),
)

/** 告警 toast 节流窗(L-p4):首条必现;窗口内重复告警只涨角标不重弹,
 * 防 SignalR 断线重连补发窗口连弹刷屏。 */
const ALERT_TOAST_THROTTLE_MS = 30_000

/** 侧栏折叠偏好(手动折叠才写;窄窗口 breakpoint 自动折叠不覆盖用户偏好)。 */
const SIDER_COLLAPSED_KEY = 'xs-sider-collapsed'

/** 告警铃铛:有 alertEvent:list 权限才建连订阅;未读数角标,新告警 toast 提示。 */
function AlertBell() {
  const hasPermission = useAuthStore((s) => s.hasPermission)
  const enabled = hasPermission('alertEvent:list')
  const [unread, setUnread] = useState<number | null>(null)
  // 上次告警 toast 时刻(节流基准;effect 事件回调里读写,非渲染期改 ref)
  const lastToastAtRef = useRef(0)
  const queryClient = useQueryClient()
  const navigate = useNavigate()

  useEffect(() => {
    if (!enabled) return
    // 基地获取器注入(避免 signalr→auth 模块环);每次渲染同步最新值
    setAlertBaseGetter(() => useAuthStore.getState().me?.scope.currentBaseId ?? null)
    void startAlertHub().catch(() => {})
    // 基线未读数;推送连上后 ALERT_READ(-1) 也会触发重拉
    void queryClient
      .fetchQuery({
        queryKey: alertEventKeys.unreadCount(),
        queryFn: ({ signal }) => devicesApi.alerts.unreadCount(signal),
      })
      .then((n) => setUnread(n ?? 0))
      .catch(() => {})
    const offPush = onAlertPush(() => {
      setUnread((n) => (n ?? 0) + 1)
      // 同文案告警 N 秒内合并(首条必现):角标照常累加,仅 toast 去重
      const now = Date.now()
      if (now - lastToastAtRef.current >= ALERT_TOAST_THROTTLE_MS) {
        lastToastAtRef.current = now
        toast.warning('收到新告警,请及时处理')
      }
    })
    const offUnread = onUnreadChanged((count) => {
      if (count < 0) {
        void queryClient
          .fetchQuery({
            queryKey: alertEventKeys.unreadCount(),
            queryFn: ({ signal }) => devicesApi.alerts.unreadCount(signal),
          })
          .then((n) => setUnread(n ?? 0))
          .catch(() => {})
      } else {
        setUnread(count)
      }
    })
    return () => {
      offPush()
      offUnread()
      void stopAlertHub()
    }
  }, [enabled, queryClient])

  if (!enabled) return null
  return (
    <Tooltip title="告警记录">
      <Badge count={unread ?? 0} size="small">
        <Button
          type="text"
          icon={<BellOutlined />}
          aria-label="告警记录"
          style={{ color: '#fff' }}
          onClick={() => void navigate({ to: '/env/device/alert-event' })}
        />
      </Badge>
    </Tooltip>
  )
}

/** 管理端主布局:微软蓝 Header(与绿色 logo 区分,2026-11-02 需求;标题/基地切换/铃铛/主题/用户)+ 浅色 Sider(菜单树)+ 内容 Outlet。
 * 桌面窄窗口经 Sider breakpoint 自动折叠(管理端桌面专用,无移动版布局)。 */
export function MainLayout() {
  const me = useAuthStore((s) => s.me)
  // 合规页脚数据(ICP/公安备案号):公开端点,失败静默,不阻断主流程
  const siteInfo = useQuery({
    queryKey: portalKeys.siteInfo(),
    queryFn: ({ signal }) => siteApi.info(signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })
  const navItems = useAuthStore((s) => s.navItems)
  const businessBlocked = useAuthStore((s) => s.businessBlocked)
  const { switchBase } = useAuthActions()
  const { logout } = useAuthActions()
  const mode = useThemeStore((s) => s.mode)
  const toggleTheme = useThemeStore((s) => s.toggle)

  const scope = me?.scope
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem(SIDER_COLLAPSED_KEY) === '1',
  )
  const toggleCollapsed = () => {
    const next = !collapsed
    setCollapsed(next)
    localStorage.setItem(SIDER_COLLAPSED_KEY, next ? '1' : '0')
  }
  // 自助改密(2026-09-28 B7):此前管理端无自助改密口,口令生命周期完全依赖管理员重置
  const [pwdOpen, setPwdOpen] = useState(false)
  // 两步验证自助开关(绑定向导/关闭验密全在弹窗内,不引入新路由)
  const [twoFactorOpen, setTwoFactorOpen] = useState(false)
  const HEADER_HEIGHT = 56

  const currentBase = scope?.bases.find((b) => b.id === scope.currentBaseId)
  const baseMenu: MenuProps = {
    selectable: true,
    selectedKeys: [
      scope?.currentBaseId === null || scope?.currentBaseId === undefined
        ? ''
        : String(scope.currentBaseId),
    ],
    items: [
      { key: '', label: '全部基地(合并)' },
      ...(scope?.bases ?? []).map((b) => ({ key: String(b.id), label: b.name })),
    ],
    onClick: ({ key }) => void switchBase(key === '' ? null : Number(key)),
  }

  const userMenu: MenuProps = {
    items: [
      {
        key: 'profile',
        disabled: true,
        label: (
          <div style={{ paddingBlock: 4 }}>
            <Typography.Text strong>{me?.user.displayName}</Typography.Text>
            <br />
            <Typography.Text type="secondary">{me?.user.username}</Typography.Text>
            <Flex gap={4} wrap="wrap" style={{ marginTop: 4 }}>
              {me?.user.roles.map((r) => (
                <Tag key={r}>{r}</Tag>
              ))}
            </Flex>
          </div>
        ),
      },
      { type: 'divider' },
      { key: 'change-pwd', icon: <LockOutlined />, label: '修改密码' },
      { key: 'two-factor', icon: <SafetyOutlined />, label: '两步验证' },
      { key: 'logout', icon: <LogoutOutlined />, label: '退出登录' },
    ],
    onClick: ({ key }) => {
      if (key === 'logout') void logout()
      if (key === 'change-pwd') setPwdOpen(true)
      if (key === 'two-factor') setTwoFactorOpen(true)
    },
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Layout.Header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 100,
          height: HEADER_HEIGHT,
          padding: 0,
          paddingInline: 16,
          // 顶栏固定微软蓝(#0078D4):原 token.colorPrimary 与 logo 的品牌绿同色,层次丢失
          background: '#0078D4',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        {/* 折叠按钮:桌面常驻(窄窗口自动折叠后靠它展开) */}
        <Button
          type="text"
          icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
          onClick={toggleCollapsed}
          aria-label="展开或收起导航菜单"
          style={{ color: '#fff' }}
        />
        <img src="/img/logo-nl.webp" alt="" style={{ height: 32, marginInlineEnd: 4 }} />
        <Typography.Text
          strong
          ellipsis
          style={{ color: '#fff', fontSize: 18, flex: 1, minWidth: 0, lineHeight: 'inherit' }}
        >
          锡山区农业数字化综合运营服务管理平台
        </Typography.Text>
        {scope && scope.bases.length > 0 && (
          <Dropdown trigger={['click']} menu={baseMenu}>
            <Button type="text" style={{ color: '#fff', minWidth: 120 }} aria-label="切换基地">
              <Flex align="center" gap={4}>
                <span
                  style={{
                    maxWidth: 140,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {scope.currentBaseId === null
                    ? '全部基地(合并)'
                    : (currentBase?.name ?? '全部基地(合并)')}
                </span>
                <DownOutlined />
              </Flex>
            </Button>
          </Dropdown>
        )}
        <Can permission={PERMS.screen.view}>
          <Button
            type="text"
            style={{ color: '#fff' }}
            href="/screen/industry"
            target="_blank"
            rel="noopener noreferrer"
          >
            产业大屏
          </Button>
        </Can>
        <AlertBell />
        <Tooltip title={mode === 'dark' ? '切换亮色' : '切换暗色'}>
          <Button
            type="text"
            icon={mode === 'dark' ? <SunOutlined /> : <MoonOutlined />}
            onClick={toggleTheme}
            aria-label="切换明暗主题"
            style={{ color: '#fff' }}
          />
        </Tooltip>
        <Dropdown trigger={['click']} menu={userMenu}>
          <Tooltip title={me ? `${me.user.displayName}(${me.user.username})` : ''}>
            <Avatar
              style={{ backgroundColor: '#558b2f', cursor: 'pointer', flexShrink: 0 }}
              size={32}
              aria-label="用户菜单"
            >
              {me?.user.displayName.slice(0, 1) ?? '?'}
            </Avatar>
          </Tooltip>
        </Dropdown>
      </Layout.Header>

      <Layout hasSider>
        <Layout.Sider
          theme="light"
          collapsible
          collapsed={collapsed}
          trigger={null}
          breakpoint="lg"
          onBreakpoint={(broken) => setCollapsed(broken)}
          width={248}
          style={{
            position: 'sticky',
            top: HEADER_HEIGHT,
            height: `calc(100vh - ${HEADER_HEIGHT}px)`,
            overflow: 'auto',
          }}
        >
          {businessBlocked && !collapsed && (
            <Typography.Text
              type="warning"
              style={{ display: 'block', padding: '8px 16px', fontSize: 12 }}
            >
              当前账号未配置基地归属,仅可访问系统管理
            </Typography.Text>
          )}
          <MenuList items={navItems} />
        </Layout.Sider>

        <Layout.Content style={{ padding: 16, minWidth: 0 }}>
          <PageHeader />
          <Outlet />
          <SiteFooter
            icpNumber={siteInfo.data?.icpNumber}
            policeNumber={siteInfo.data?.policeNumber}
            licensesHref="/open-source-licenses"
          />
        </Layout.Content>
      </Layout>

      {/* open 时才挂载:chunk 首次拉取发生在用户真正点开弹窗那一刻(fallback null,弹窗无占位需求) */}
      {pwdOpen && (
        <Suspense fallback={null}>
          <ChangePasswordDialog open onClose={() => setPwdOpen(false)} />
        </Suspense>
      )}
      {twoFactorOpen && (
        <Suspense fallback={null}>
          <TwoFactorDialog open onClose={() => setTwoFactorOpen(false)} />
        </Suspense>
      )}
    </Layout>
  )
}
