import { ensureCsrfToken } from '@shared/api/http'
import { redirectToLogin } from '@shared/effects/sessionRedirect'
import { useCallback } from 'react'
import { portalApi } from '../api/portal'
import { usePortalAuth } from '../stores/auth'

/**
 * 门户认证 IO 编排(R4-1):state 探测(单飞)/登录/注册/登出从 store 外提到此 hook。
 * loadState 单飞变量挂在模块级:并发导航共享同一次请求,失败不缓存(下次导航重试)。
 */
let loadStatePromise: Promise<void> | null = null

/** 拉取 /auth/state 并折算成 store 快照(兼作防伪令牌重签)。 */
async function fetchPortalAuthState() {
  await ensureCsrfToken('/api/portal/auth/state')
  const state = await portalApi.auth.state()
  return {
    user: state?.authenticated ? (state.user ?? null) : null,
    unreadMessages: state?.unreadMessages ?? 0,
  }
}

/** state 探测(组件内外同用):单飞共享,失败不缓存。 */
export function loadPortalAuthState(): Promise<void> {
  loadStatePromise ??= fetchPortalAuthState()
    .then((snapshot) => usePortalAuth.getState().applyState(snapshot))
    .finally(() => {
      loadStatePromise = null
    })
  return loadStatePromise
}

export function usePortalAuthActions() {
  const loadState = useCallback(async () => {
    await loadPortalAuthState()
  }, [])

  const login = useCallback(
    async (loginName: string, password: string, captchaId: string, captchaCode: string) => {
      await portalApi.auth.login({ loginName, password, captchaId, captchaCode })
      // 登录成功即重签防伪令牌对并刷新状态(旧单飞已是登录前的请求,作废直拉一份新的)
      loadStatePromise = null
      usePortalAuth.getState().applyState(await fetchPortalAuthState())
    },
    [],
  )

  const register = useCallback(async (body: Record<string, string | undefined>) => {
    await portalApi.auth.register(body)
  }, [])

  const logout = useCallback(() => {
    // 接口登出(失败也继续)→ 清 store → 整页回登录页重签防伪令牌对
    try {
      void portalApi.auth.logout()
    } finally {
      usePortalAuth.getState().reset()
      redirectToLogin({ currentPath: window.location.pathname, exemptPrefixes: [] })
    }
  }, [])

  return { loadState, login, register, logout }
}
