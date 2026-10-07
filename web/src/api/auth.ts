import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import type {
  LoginResult,
  PasswordRandomSuggestion,
  TwoFactorConfirmResult,
  TwoFactorSetup,
  TwoFactorStatusResult,
} from '@shared/api/contracts/guards/auth.guards'
import type { PasswordPolicyDescription } from '@shared/api/contracts/guards/common.guards'
import type { MeInfo, SetupState } from '@shared/api/types'
import { http } from '../app/http'

/**
 * 认证域 API(信封已由拦截器解包;泛型第二参才是真实返回类型)。
 * GET 读路径载荷经 withGuard 过 auth 域生成守卫(装载见 @shared/api/schemas-loader);
 * 写路径(login/logout/setup/switchBase 等)生成器只发读闭包守卫,直通豁免。
 * LoginResult/TwoFactor* 类型取自契约层视图别名(npm run contracts 生成):
 * login 现正面消费 data——直登时 me 已填实(与 /api/auth/me 同源),二步态时回票据。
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
  /** 密码登录:data 为 LoginResult——直登时 me 填实可直接落会话;
   * 已开两步验证的用户只回 requiresTwoFactor+twoFactorTicket(Cookie 未签发,登录未成立)。 */
  login: (
    username: string,
    password: string,
    // 渐进人机验证(ALTCHA PoW,B5 语义保留):登录失败达阈值后服务端要求;平时可不带
    altcha?: string,
  ) =>
    http.post<never, LoginResult>('/api/auth/login', {
      username,
      password,
      ...(altcha ? { altcha } : {}),
    }),
  /** 登录二步验证收口:凭一次性票据验动态码/恢复码,通过即完整签发(响应 me 已填实,
   * 形态与直登一致)。验证顺序/失败上限/防重放全在服务端;票据死透由信封机器码
   * TwoFactorTicketInvalid 统一出口。 */
  twoFactorVerify: (ticket: string, code: string) =>
    http.post<never, LoginResult>('/api/auth/2fa/verify', { ticket, code }),
  /** 绑定向导第一步:铸造 5 分钟一次性绑定会话,回 otpauthUri(扫码)与 Base32 密钥(手工录入兜底);
   * 已启用账号被服务端直接拒绝(重绑=无凭据换因子,正路是先关闭再重绑)。 */
  twoFactorSetup: () => http.post<never, TwoFactorSetup>('/api/auth/account/2fa/setup'),
  /** 绑定向导第二步:验当前登录密码(审查修复 M-1:确认即绑定生效,复验密码防被劫会话
   * 无凭据换因子)+ 当前动态码完成绑定;恢复码明文仅此一次返回(服务端只留 SHA256 摘要)。
   * 绑定会话死透由信封机器码 TwoFactorSetupSessionInvalid 统一出口。 */
  twoFactorConfirm: (setupTicket: string, code: string, password: string) =>
    http.post<never, TwoFactorConfirmResult>('/api/auth/account/2fa/confirm', {
      setupTicket,
      code,
      password,
    }),
  /** 两步验证启用状态(TwoFactorDialog 打开即查)。 */
  twoFactorStatus: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, TwoFactorStatusResult | null>(
        '/api/auth/account/2fa/status',
        withSignal(signal),
      ),
      'auth',
      '/api/auth/account/2fa/status',
      'TwoFactorStatusResult',
      (g) => g.isAuthAccount2faStatusData,
    ),
  /** 自助关闭两步验证:验当前登录密码(防会话被劫后一键拆除);密码错误与未启用共用文案。 */
  twoFactorDisable: (password: string) =>
    http.post<never, null>('/api/auth/account/2fa/disable', { password }),
  /** 自助改密(2026-09-28 B7):旧密码校验 + 统一策略 + 安全戳轮换后换发票据。 */
  changePassword: (oldPassword: string, newPassword: string) =>
    http.post<never, null>('/api/auth/password', { oldPassword, newPassword }),
  /** 口令策略文案(密码方案批次 4):匿名可达——setup 首启页在登录前也要提示,
   * 挂授权会被 401 拦截器整页弹 /login 死锁首启。 */
  passwordPolicy: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, PasswordPolicyDescription | null>(
        '/api/auth/password-policy',
        withSignal(signal),
      ),
      'auth',
      '/api/auth/password-policy',
      'PasswordPolicyDescription',
      (g) => g.isAuthPasswordPolicyData,
    ),
  /** 随机口令建议(登录态):服务端 PasswordRandomizer 产物,已过滤自定义违禁词。 */
  randomPassword: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, PasswordRandomSuggestion | null>(
        '/api/auth/password-policy/random',
        withSignal(signal),
      ),
      'auth',
      '/api/auth/password-policy/random',
      'PasswordRandomSuggestion',
      (g) => g.isAuthPasswordPolicyRandomData,
    ),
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
