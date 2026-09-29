import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import type { MeInfo, SetupState } from '@shared/api/types'
import { http } from '../app/http'

/**
 * 认证域 API(信封已由拦截器解包;泛型第二参才是真实返回类型)。
 * GET 读路径载荷经 withGuard 过 auth 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(login/logout/setup/switchBase)生成器只发读闭包守卫,直通豁免。
 */
export const authApi = {
  /** 当前登录用户(含菜单树/权限码/基地范围);401 由拦截器跳登录。 */
  me: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, MeInfo | null>('/api/auth/me', withSignal(signal)),
      'auth',
      '/api/auth/me',
      'MeResponse',
      (g) => g.isAuthMeData,
    ),
  login: (
    username: string,
    password: string,
    // 渐进验证码(2026-09-28 B5):登录失败达阈值后服务端要求;平时可不带
    captcha?: { captchaId: string; captchaCode: string },
  ) => http.post<never, null>('/api/auth/login', { username, password, ...captcha }),
  /** 登录图形验证码(失败达阈值后登录页展示;一次性,点击图片刷新)。 */
  captcha: (signal?: AbortSignal) =>
    http.get<never, { captchaId: string; image: string } | null>(
      '/api/auth/captcha',
      withSignal(signal),
    ),
  /** 自助改密(2026-09-28 B7):旧密码校验 + 统一策略 + 安全戳轮换后换发票据。 */
  changePassword: (oldPassword: string, newPassword: string) =>
    http.post<never, null>('/api/auth/password', { oldPassword, newPassword }),
  logout: () => http.post<never, null>('/api/auth/logout'),
  /** 首次运行探测:bootstrap admin 是否尚未设置密码。 */
  setupState: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, SetupState | null>('/api/auth/setup-state', withSignal(signal)),
      'auth',
      '/api/auth/setup-state',
      'SetupStateResponse',
      (g) => g.isAuthSetupStateData,
    ),
  /** 首次运行初始化:为 admin 设定密码,成功即建立会话。 */
  setup: (password: string) => http.post<never, null>('/api/auth/setup', { password }),
  /** 切换当前基地(null 回到全域合并视图);服务端重签 Cookie 后整页刷新。 */
  switchBase: (baseId: number | null) =>
    http.post<never, null>('/api/auth/current-base', { baseId }),
}
