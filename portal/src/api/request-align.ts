import type { RequestAligned, Schemas } from '@shared/api/request-align'

import type { SupplyPublishBody } from './portal'

/** portal 端写请求体对账表(R1-5;机制见 @shared/api/request-align)。
 * 审核三端点(users/supply/applies review)由 web 审核页消费,对账在 web 侧表登记。 */
export const WRITE_BODY_ALIGNS = {
  portalSupplyPublish: true,
  portalSupplyUpdate: true,
  portalApplySubmit: true,
} satisfies {
  portalSupplyPublish: RequestAligned<SupplyPublishBody, Schemas['PortalSupplyPublishRequest']>
  portalSupplyUpdate: RequestAligned<SupplyPublishBody, Schemas['PortalSupplyPublishRequest']>
  portalApplySubmit: RequestAligned<
    {
      publicityId: number
      title: string
      digest?: string | undefined
      attachments?: string | undefined
    },
    Schemas['PortalApplyRequest']
  >
}
