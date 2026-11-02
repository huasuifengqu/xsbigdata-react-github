import { withSignal } from '@shared/api/http'
import { withGuard } from '@shared/api/schemas-loader'
import type { SiteInfo } from '@shared/api/contracts/guards/portal.guards'
import { http } from '../app/http'

/**
 * 站点公开信息(2026-11-02 合规声明批次):ICP/公安备案号来自后端配置,
 * 管理端登录页与内容区页脚消费。匿名端点,未登录也可达。
 */
export const siteApi = {
  info: (signal?: AbortSignal) =>
    withGuard(
      http.get<never, SiteInfo | null>('/api/portal/site-info', withSignal(signal)),
      'portal',
      '/api/portal/site-info',
      'SiteInfo',
      (g) => g.isPortalSiteInfoData,
    ),
}
