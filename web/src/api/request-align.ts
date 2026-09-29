import type { RequestAligned, Schemas } from '@shared/api/request-align'

import type { ExternalSettings, MachinerySaveBody, UserAddBody, UserEditBody } from './admin'

import type { BaseSaveBody, PlotSaveBody } from './archives'

import type { QuarantineHandleBody } from './etl'

import type { PortalReviewBody, PortalUserReviewBody } from './portalAdmin'

/**
 * web 端写请求体对账表(R1-5;机制见 @shared/api/request-align):
 * 台账五件套(CrudListPage 泛型 FormValues)与普查表格体的对账挂 P7/FormValues 收紧——
 * 这些请求视图今天是 EntityFormDialog 的弱类型 FormValues,先命名再对账,不预支。
 */
export const WRITE_BODY_ALIGNS = {
  userAdd: true,
  userEdit: true,
  userResetPassword: true,
  userAssignRoles: true,
  userAssignBases: true,
  roleAdd: true,
  roleEdit: true,
  roleAssignMenus: true,
  externalSettingsSave: true,
  machinerySave: true,
  deviceInfoSave: true,
  farmlandBoundsSave: true,
  baseSave: true,
  plotSave: true,
  quarantineHandle: true,
  portalUserReview: true,
  portalSupplyReview: true,
  portalApplyReview: true,
} satisfies {
  userAdd: RequestAligned<UserAddBody, Schemas['UserSaveRequest']>
  userEdit: RequestAligned<UserEditBody, Schemas['UserEditRequest']>
  userResetPassword: RequestAligned<{ password: string }, Schemas['ResetPwdRequest']>
  userAssignRoles: RequestAligned<{ roleIds: number[] }, Schemas['AssignRolesRequest']>
  userAssignBases: RequestAligned<{ baseIds: number[] }, Schemas['AssignBasesRequest']>
  roleAdd: RequestAligned<
    { name: string; remark: string; state: boolean; dataScopeAll: boolean },
    Schemas['RoleSaveRequest']
  >
  roleEdit: RequestAligned<
    { name: string; remark: string; state: boolean; dataScopeAll: boolean },
    Schemas['RoleSaveRequest']
  >
  roleAssignMenus: RequestAligned<{ menuIds: number[] }, Schemas['GrantMenusRequest']>
  externalSettingsSave: RequestAligned<ExternalSettings, Schemas['ExternalSettings']>
  machinerySave: RequestAligned<MachinerySaveBody, Schemas['SaveMachineryConfig']>
  deviceInfoSave: RequestAligned<MachinerySaveBody, Schemas['NonglianwangConfigRequest']>
  farmlandBoundsSave: RequestAligned<
    { industry: string; bounds: [number, number, number, number] },
    Schemas['FarmlandBoundsSaveRequest']
  >
  baseSave: RequestAligned<BaseSaveBody, Schemas['BaseSaveRequest']>
  plotSave: RequestAligned<PlotSaveBody, Schemas['PlotSaveRequest']>
  quarantineHandle: RequestAligned<QuarantineHandleBody, Schemas['QuarantineHandleRequest']>
  portalUserReview: RequestAligned<PortalUserReviewBody, Schemas['PortalReviewRequest']>
  portalSupplyReview: RequestAligned<PortalReviewBody, Schemas['PortalReviewRequest']>
  portalApplyReview: RequestAligned<PortalReviewBody, Schemas['PortalApplyReviewRequest']>
}
