import { ensureCsrfToken } from '@shared/api/http'
import { redirectToLogin } from '@shared/effects/sessionRedirect'
import { useCallback } from 'react'
import { authApi } from '../api/auth'
import { useAuthStore } from '../stores/auth'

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
    async (
      username: string,
      password: string,
      captcha?: { captchaId: string; captchaCode: string },
    ) => {
      await authApi.login(username, password, captcha)
      // 登录后令牌 purpose 变化(绑定用户名),须以已认证身份重签令牌对,
      // 否则后续写请求校验必报 swapped——前后端分离调试下这是唯一的签发时机
      await ensureCsrfToken()
      const me = await authApi.me()
      setSession(me)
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

  return { probe, login, logout, setup, switchBase }
}
