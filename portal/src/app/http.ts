import { createXsHttp } from '@shared/api/http'
import { redirectToLogin } from '@shared/effects/sessionRedirect'

/**
 * 门户 fetch 实例:信封解包/CSRF/超时由 shared 工厂统一装配,
 * 此处注入门户会话失效口径——除登录/注册页外整页跳登录(带回跳地址,401 单点见 sessionRedirect)。
 */
export const http = createXsHttp({
  onSessionExpired: () => {
    redirectToLogin({
      currentPath: window.location.pathname,
      search: window.location.search,
      exemptPrefixes: ['/login', '/register'],
    })
  },
})
