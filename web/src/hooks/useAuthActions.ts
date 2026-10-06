import { ensureCsrfToken } from '@shared/api/http'
import { redirectToLogin } from '@shared/effects/sessionRedirect'
import { useCallback } from 'react'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/auth'

/** login 动作的分流结果:页面据此决定落地导航还是原位切二步态。
 * done——直登完成(会话已落库);two-factor——密码关已过但登录未成立,票据交页面收码。 */
export type LoginOutcome = { kind: 'done' } | { kind: 'two-factor'; ticket: string }

/**
 * 认证 IO 编排(R4-1):登录/登出/初始化/切基地的 api 调用与整页跳转从 store 外提到此 hook。
 * store 只持纯状态,页面消费侧经本 hook 触发动作。
 */
export function useAuthActions() {
  const setSession = useAuthStore((s) => s.setSession)

  const probe = useCallback(async () => {
    try {
      const me = await authApi.me()
      setSession(me)
    } catch {
      // 401(未登录)是合法结果:置 me=null 且 loaded=true,让守卫放行登录页;
      // 非 401 失败(网络抖动)同样放行,由页面级请求自行报错,不把后端故障伪装成永久转圈
      setSession(null)
    }
  }, [setSession])

  const login = useCallback(
    async (username: string, password: string, altcha?: string): Promise<LoginOutcome> => {
      const result = await authApi.login(username, password, altcha)
      // 二步态:密码比对已过但登录未成立(Cookie 未签发)——不重签 CSRF 不落会话,
      // 票据原样交还页面(只存 React state 不落盘,刷新自然回密码步重走)
      if (result.requiresTwoFactor && result.twoFactorTicket)
        return { kind: 'two-factor', ticket: result.twoFactorTicket }
      // 直登收口:响应 me 已填实(与 /api/auth/me 同源),省一次 /me 往返;
      // 令牌 purpose 绑定用户名,登录成功必须以已认证身份重签令牌对,
      // 否则后续写请求校验必报 swapped——前后端分离调试下这是唯一的签发时机
      await ensureCsrfToken()
      setSession(result.me)
      return { kind: 'done' }
    },
    [setSession],
  )

  /** 登录二步验证收口:凭票据+动态码(或恢复码)完成签发。成功即完整登录——
   * 时序与直登同款:先重签 CSRF(令牌 purpose 随登录态变化),再用响应 me 落会话。 */
  const twoFactorVerify = useCallback(
    async (ticket: string, code: string): Promise<void> => {
      const result = await authApi.twoFactorVerify(ticket, code)
      await ensureCsrfToken()
      setSession(result.me)
    },
    [setSession],
  )

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      // 整页回登录页:连同 SPA 全部内存状态一起清空(SPA 导航做不到)
      redirectToLogin({ currentPath: window.location.pathname, exemptPrefixes: [] })
    }
  }, [])

  const setup = useCallback(async (password: string) => {
    await authApi.setup(password)
    // 设置成功即建立会话,整页进站:服务端已重签 CSRF 令牌对,整页加载才能带上新 cookie
    await ensureCsrfToken()
    window.location.assign('/')
  }, [])

  const switchBase = useCallback(async (baseId: number | null) => {
    // 服务端重签 Cookie 后整页刷新,全站状态重置——避免上一基地的查询缓存串数据
    await authApi.switchBase(baseId)
    window.location.reload()
  }, [])

  return { probe, login, twoFactorVerify, logout, setup, switchBase }
}
