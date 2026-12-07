import { portalKeys } from '@shared/api/queries'
import { SiteFooter } from '@shared/components/SiteFooter'
import { useQuery } from '@tanstack/react-query'
import { Link, Outlet, useLocation, useNavigate } from '@tanstack/react-router'
import { Badge, Button, Dropdown, Flex, Typography } from 'antd'
import type { MenuProps } from 'antd'
import { useEffect } from 'react'
import { portalApi, type CategoryItem } from '../api/portal'
import { usePortalAuthActions } from '../hooks/usePortalAuthActions'
import { usePortalAuth } from '../stores/auth'

const FALLBACK_NAV = [
  { label: '资讯动态', to: '/news' },
  { label: '政策服务', to: '/policy' },
]
const FIXED_NAV = [
  { label: '首页', to: '/' },
  { label: '项目申报', to: '/projects' },
  { label: '供需对接', to: '/supply' },
  { label: '发布供需', to: '/supply/publish' },
]

/** 用户下拉菜单 key → 站内路由;logout 单独处理(与原手写浮层菜单项一一对应)。 */
const USER_MENU_ROUTES: Record<string, string> = {
  me: '/me',
  'my-supply': '/my-supply',
  'my-projects': '/my-projects',
  'expert-messages': '/expert-messages',
}

/** 门户布局:顶栏(logo/导航/登录态)+ 内容 + 底栏;整站登录后可见(守卫在路由层)。 */
export function PortalLayout() {
  const { logout } = usePortalAuthActions()
  const unreadMessages = usePortalAuth((s) => s.unreadMessages)
  const location = useLocation()
  const navigate = useNavigate()
  const categories = useQuery({
    queryKey: portalKeys.categories(),
    queryFn: ({ signal }) => portalApi.content.categories(signal),
  })
  // 合规页脚数据(ICP/公安备案号):公开端点,失败静默(页脚只是声明位,不阻断主流程)
  const siteInfo = useQuery({
    queryKey: portalKeys.siteInfo(),
    queryFn: ({ signal }) => portalApi.content.siteInfo(signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })

  // 未读角标轻量刷新(路由变化或登录态变化时拉一次 state 接口)
  const user = usePortalAuth((s) => s.user)
  useEffect(() => {
    if (!user) return
    void portalApi.auth
      .state()
      .then((state) => {
        if (state) usePortalAuth.getState().setUnreadMessages(state.unreadMessages)
      })
      .catch(() => {})
  }, [location.pathname, user])

  const categoryNav = (categories.data ?? [])
    .map((c: CategoryItem) => ({
      label: c.name,
      to: c.slug === 'news' ? '/news' : c.slug === 'policy' ? '/policy' : null,
    }))
    .filter((n): n is { label: string; to: string } => n.to !== null)
  const nav = [
    ...FIXED_NAV.slice(0, 1),
    ...(categoryNav.length > 0 ? categoryNav : FALLBACK_NAV),
    ...FIXED_NAV.slice(1),
  ]

  const isActive = (to: string) =>
    to === '/' ? location.pathname === '/' : location.pathname.startsWith(to)

  const userMenuItems: MenuProps['items'] = user
    ? [
        { key: 'me', label: '我的信息' },
        { key: 'my-supply', label: '我的供需' },
        { key: 'my-projects', label: '我的申报' },
        ...(user.level === 'Expert' ? [{ key: 'expert-messages', label: '咨询回复(专家)' }] : []),
        { type: 'divider' },
        { key: 'logout', label: '退出登录', danger: true },
      ]
    : []

  const onUserMenuClick: MenuProps['onClick'] = ({ key }) => {
    const to = USER_MENU_ROUTES[key]
    if (to) void navigate({ to })
    else if (key === 'logout') void logout()
  }

  return (
    <div
      style={{ minHeight: '100vh', background: '#fff', display: 'flex', flexDirection: 'column' }}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 10,
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            paddingInline: 16,
            height: 56,
            display: 'flex',
            alignItems: 'center',
            gap: 24,
          }}
        >
          <Link
            to="/"
            style={{
              textDecoration: 'none',
              color: 'inherit',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div style={{ width: 4, height: 22, background: '#2e7d32', borderRadius: 4 }} />
            <Typography.Text strong style={{ fontSize: 16 }}>
              锡山区农业数字化综合运营服务平台
            </Typography.Text>
          </Link>
          <nav style={{ flex: 1, display: 'flex', gap: 4, minWidth: 0 }}>
            {nav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                style={{
                  padding: '4px 10px',
                  fontSize: 13,
                  borderRadius: 4,
                  textDecoration: 'none',
                  color: isActive(n.to) ? '#2e7d32' : 'rgba(0, 0, 0, 0.88)',
                  fontWeight: isActive(n.to) ? 700 : 400,
                }}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          {user ? (
            <Flex align="center" gap={8}>
              <Link
                to="/my-messages"
                style={{
                  padding: '4px 6px',
                  fontSize: 13,
                  textDecoration: 'none',
                  color: 'rgba(0, 0, 0, 0.88)',
                }}
              >
                <Badge count={unreadMessages} size="small">
                  咨询
                </Badge>
              </Link>
              <Dropdown
                trigger={['click']}
                menu={{ items: userMenuItems, onClick: onUserMenuClick }}
              >
                <Button size="small">{(user.customerName ?? user.loginName).slice(0, 1)}</Button>
              </Dropdown>
            </Flex>
          ) : (
            <Flex gap={8}>
              <Button size="small" onClick={() => void navigate({ to: '/login' })}>
                登录
              </Button>
              <Button
                size="small"
                type="primary"
                onClick={() => void navigate({ to: '/register' })}
              >
                注册
              </Button>
            </Flex>
          )}
        </div>
      </header>

      <main
        style={{
          maxWidth: 1200,
          width: '100%',
          margin: '0 auto',
          paddingInline: 16,
          paddingTop: 24,
          paddingBottom: 24,
          flex: 1,
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        <Outlet />
      </main>

      <footer style={{ padding: '16px 0', textAlign: 'center', borderTop: '1px solid #f0f0f0' }}>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          版权:无锡锡山区台湾农民创业园 · 技术支持:中国移动江苏无锡分公司
        </Typography.Text>
        <SiteFooter
          icpNumber={siteInfo.data?.icpNumber}
          policeNumber={siteInfo.data?.policeNumber}
          licensesHref="/open-source-licenses"
        />
      </footer>
    </div>
  )
}
