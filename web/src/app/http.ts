import { createXsHttp } from '@shared/api/http'
import { redirectToLogin } from '@shared/effects/sessionRedirect'

/**
 * 管理端 http 实例(原生 fetch 管线):信封解包/CSRF/超时由 shared 工厂统一装配,
 * 此处注入管理端的会话失效口径——整页跳登录(带 redirect):
 * 整页跳转天然重置 SPA 全部内存状态,无需再手动清 store。
 */
export const http = createXsHttp({
  onSessionExpired: () => {
    redirectToLogin({
      currentPath: window.location.pathname,
      search: window.location.search,
      exemptPrefixes: ['/login', '/setup'],
    })
  },
})
