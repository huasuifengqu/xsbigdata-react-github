// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 类型层：本脚本的 emitter 遍历 components.schemas（属性与数组一律 readonly）；运行时守卫见 ./guards/。
//
export interface components {
    schemas: {
        readonly AddReadingsRequest: {
            readonly items: readonly components["schemas"]["ReadingItem"][];
        };
        readonly AlertEventRow: {
            /** Format: int64 */
            readonly id: number | string;
            readonly targetType: components["schemas"]["AlertTargetType"];
            /** Format: int32 */
            readonly targetId: number | string;
            readonly targetName: string;
            readonly alertType: components["schemas"]["AlertType"];
            /** Format: double */
            readonly value: null | number | string;
            /** Format: double */
            readonly threshold: null | number | string;
            readonly content: null | string;
            readonly notifyState: components["schemas"]["AlertNotifyState"];
            readonly notifyError: null | string;
            /** Format: date-time */
            readonly notifiedAt: null | string;
            readonly isRead: boolean;
            /** Format: date-time */
            readonly readAt: null | string;
            /** Format: date-time */
            readonly resolvedAt: null | string;
            /** Format: date-time */
            readonly occurredAt: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly baseId: number | string;
        };
        /** @enum {unknown} */
        readonly AlertNotifyState: "Pending" | "Sent" | "Failed" | "Skipped";
        /** @enum {unknown} */
        readonly AlertTargetType: "Sensor" | "Controller" | "Camera" | "AgriMachine" | "Sync";
        /** @enum {unknown} */
        readonly AlertType: "OverUpper" | "BelowLower" | "Offline" | "Fault";
        readonly AnnualStatRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly geographyName: null | string;
            readonly industry: string;
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly AnnualStatSaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly industry: string;
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            /** Format: int64 */
            readonly area: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly ApiResponseOfArticleDetailItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["ArticleDetailItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfAttachmentItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["AttachmentItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceInfoConfig: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceInfoConfig"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceInfoConfigSaveResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceInfoConfigSaveResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceInfoStatusCount: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceInfoStatusCount"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceScreenDeviceDetail: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceScreenDeviceDetail"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceScreenOverview: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceScreenOverview"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceScreenReadings: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceScreenReadings"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfDeviceStatusRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["DeviceStatusRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfExternalSettings: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["ExternalSettings"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfFarmlandConfigSaveResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["FarmlandConfigSaveResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfFarmlandConfigView: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["FarmlandConfigView"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfint: {
            readonly success: boolean;
            /** Format: int32 */
            readonly data: number | string;
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyDictionaryOfstringAndint: {
            readonly success: boolean;
            readonly data: null | {
                readonly [key: string]: number | string;
            };
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfBaseItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["BaseItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfCategoryItem: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["CategoryItem"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfCategoryNode: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["CategoryNode"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfCensusEntityItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["CensusEntityItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfClassRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["ClassRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfCommItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["CommItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfControlDeviceRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["ControlDeviceRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDeviceClassItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DeviceClassItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDeviceInfoCollectArea: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DeviceInfoCollectArea"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDeviceModelItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DeviceModelItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDeviceScreenDeviceRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DeviceScreenDeviceRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDeviceScreenMonthlyStatRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DeviceScreenMonthlyStatRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfDvrItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["DvrItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfEtlSyncStateRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["EtlSyncStateRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfExpertThreadItem: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["ExpertThreadItem"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfGeographyNode: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["GeographyNode"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfMapNodeRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MapNodeRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfMapPointRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MapPointRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfMessageItem: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MessageItem"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfMonthCountRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MonthCountRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfMyAcceptanceItem: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MyAcceptanceItem"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfNameValueRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["NameValueRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfNoticeItem: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["NoticeItem"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfPlantItemOptionRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["PlantItemOptionRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfPlotItemRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["PlotItemRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfPortalMessageRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["PortalMessageRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfPortalThreadRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["PortalThreadRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfPowerAlarmRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["PowerAlarmRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfQualitySummaryRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["QualitySummaryRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfQuarantineSummaryRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["QuarantineSummaryRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfRunsSummaryRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["RunsSummaryRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfSensorStatRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["SensorStatRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsAnnualTrendRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsAnnualTrendRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsEntityCountRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsEntityCountRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsIndustryAreaRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsIndustryAreaRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsLandProportionRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsLandProportionRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsOutputRankingRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsOutputRankingRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfStatisticsYieldRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["StatisticsYieldRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfIReadOnlyListOfValveCommandHistoryRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["ValveCommandHistoryRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfJsonElement: {
            readonly success: boolean;
            readonly data: components["schemas"]["JsonElement"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfListOfint: {
            readonly success: boolean;
            readonly data: null | readonly (number | string)[];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfListOfMenuNode: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["MenuNode"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfListOfRoleRow: {
            readonly success: boolean;
            readonly data: null | readonly components["schemas"]["RoleRow"][];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfLoginResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["LoginResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfMachineryConfig: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["MachineryConfig"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfMachineryViewUrl: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["MachineryViewUrl"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfMapSettings: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["MapSettings"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfMeResponse: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["MeResponse"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfMySupplyDetail: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["MySupplyDetail"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfAlertEventRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfAlertEventRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfAnnualStatRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfAnnualStatRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfArticleListItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfArticleListItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfAuditRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfAuditRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfBaseRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfBaseRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfCameraRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfCameraRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfCensusEntityRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfCensusEntityRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfCommRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfCommRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfControllerRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfControllerRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfDvrRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfDvrRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfIndustrialAreaRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfIndustrialAreaRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfLandProportionRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfLandProportionRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfModelRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfModelRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfMyApplyItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfMyApplyItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfMySupplyItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfMySupplyItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfOutputRankingRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfOutputRankingRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPlantItemRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPlantItemRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPlotRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPlotRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPortalAcceptanceRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPortalAcceptanceRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPortalAdminSupplyRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPortalAdminSupplyRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPortalAdminUserRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPortalAdminUserRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPortalApplyRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPortalApplyRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPortalPublicityRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPortalPublicityRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfPublicityListItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfPublicityListItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfQualityDetailRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfQualityDetailRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfQuarantineRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfQuarantineRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfReadingRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfReadingRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfSensorRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfSensorRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfSupplyListItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfSupplyListItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfSyncRunRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfSyncRunRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfUserRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfUserRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPagedResultOfVarietySurveyRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PagedResultOfVarietySurveyRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPasswordPolicyDescription: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PasswordPolicyDescription"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPasswordPolicySettings: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PasswordPolicySettings"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPasswordRandomSuggestion: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PasswordRandomSuggestion"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPortalProfile: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PortalProfile"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPortalPublicityDetail: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PortalPublicityDetail"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPortalSessionUser: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PortalSessionUser"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPortalStateResponse: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PortalStateResponse"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfProxyProbeResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["ProxyProbeResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfPublicityDetailItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["PublicityDetailItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfSensorHistoryRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["SensorHistoryRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfSetupStateResponse: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["SetupStateResponse"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfSiteInfo: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["SiteInfo"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfStatisticsEntitiesDistribution: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["StatisticsEntitiesDistribution"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfStatisticsLatestYear: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["StatisticsLatestYear"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfStatisticsScreenOverview: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["StatisticsScreenOverview"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfSupplyListItem: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["SupplyListItem"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfTwoFactorConfirmResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["TwoFactorConfirmResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfTwoFactorSetup: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["TwoFactorSetup"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfTwoFactorStatusResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["TwoFactorStatusResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfValveCommandResult: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["ValveCommandResult"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfValveRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["ValveRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResponseOfWeatherRow: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["WeatherRow"];
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ApiResult: {
            readonly success: boolean;
            readonly message: null | string;
            readonly code?: null | string;
        };
        readonly ArticleDetailItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly categorySlug: string;
            readonly contentHtml: string;
            readonly source: null | string;
            /** Format: date-time */
            readonly publishedAt: string;
        };
        readonly ArticleListItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly summary: null | string;
            readonly categorySlug: string;
            /** Format: date-time */
            readonly publishedAt: string;
        };
        readonly AssignBasesRequest: {
            readonly baseIds: readonly (number | string)[];
        };
        readonly AssignRolesRequest: {
            readonly roleIds: readonly (number | string)[];
        };
        readonly AttachmentItem: {
            readonly url: string;
        };
        readonly AuditRow: {
            /** Format: int64 */
            readonly id: number | string;
            /** Format: int32 */
            readonly operatorId: number | string;
            readonly operatorName: string;
            readonly eventType: string;
            readonly content: string;
            readonly clientIp: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly BaseItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
        };
        readonly BaseRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly address: null | string;
            readonly contact: null | string;
            readonly phone: null | string;
            readonly briefIntro: null | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
            /** Format: int32 */
            readonly plotCount: number | string;
            readonly industry: null | string;
        };
        readonly BaseSaveRequest: {
            readonly name?: string;
            readonly address?: null | string;
            readonly contact?: null | string;
            readonly phone?: null | string;
            readonly briefIntro?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
            readonly industry?: null | string;
        };
        readonly CameraRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly modelId: number | string;
            readonly modelName: string;
            /** Format: int32 */
            readonly dvrId: null | number | string;
            readonly dvrName: null | string;
            /** Format: int32 */
            readonly channelNo: null | number | string;
            readonly videoUrl: null | string;
            /** Format: int32 */
            readonly plotId: null | number | string;
            readonly plotName: null | string;
            readonly baseName: null | string;
            readonly deviceNumber: null | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly CameraSaveRequest: {
            readonly name?: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly modelId: number | string;
            /** Format: int32 */
            readonly dvrId?: null | number | string;
            /** Format: int32 */
            readonly channelNo?: null | number | string;
            readonly videoUrl?: null | string;
            /** Format: int32 */
            readonly plotId?: null | number | string;
            readonly deviceNumber?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly CategoryItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly slug: string;
            /** Format: int32 */
            readonly sortOrder: number | string;
        };
        readonly CategoryNode: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly name: string;
            readonly isLeaf: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
        };
        readonly CategorySaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly name: string;
            /** @default true */
            readonly isLeaf: boolean;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly CensusEntityItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly industry: null | string;
            readonly lat: null | string;
            readonly lon: null | string;
        };
        readonly CensusEntityRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly geographyName: null | string;
            readonly industry: null | string;
            readonly entityType: null | string;
            readonly varieties: null | string;
            /** Format: int64 */
            readonly area: null | number | string;
            readonly legalPerson: null | string;
            readonly address: null | string;
            readonly brand: null | string;
            readonly authentication: null | string;
            readonly level: null | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
            readonly lat: null | string;
            readonly lon: null | string;
            readonly farmCode: null | string;
            readonly awardingBodies: null | string;
            readonly showTime: null | string;
            readonly content: null | string;
            /** Format: int64 */
            readonly seedYieldTotal: null | number | string;
            /** Format: int64 */
            readonly productYieldTotal: null | number | string;
            /** Format: int64 */
            readonly seedSaleNumTotal: null | number | string;
            /** Format: int64 */
            readonly productSaleNumTotal: null | number | string;
            /** Format: int64 */
            readonly seedSaleMoneyTotal: null | number | string;
            /** Format: int64 */
            readonly productSaleMoneyTotal: null | number | string;
            readonly seedYieldUnit: null | string;
            readonly productYieldUnit: null | string;
            readonly seedSaleNumUnit: null | string;
            readonly productSaleNumUnit: null | string;
        };
        readonly CensusEntitySaveRequest: {
            readonly name?: string;
            /** Format: int32 */
            readonly geographyId?: null | number | string;
            readonly industry?: null | string;
            readonly entityType?: null | string;
            readonly varieties?: null | string;
            /** Format: int64 */
            readonly area?: null | number | string;
            readonly legalPerson?: null | string;
            readonly address?: null | string;
            readonly lat?: null | string;
            readonly lon?: null | string;
            readonly brand?: null | string;
            readonly authentication?: null | string;
            readonly level?: null | string;
            readonly farmCode?: null | string;
            readonly awardingBodies?: null | string;
            readonly showTime?: null | string;
            readonly content?: null | string;
            readonly images?: null | string;
            /** Format: int64 */
            readonly seedYieldTotal?: null | number | string;
            /** Format: int64 */
            readonly productYieldTotal?: null | number | string;
            /** Format: int64 */
            readonly seedSaleNumTotal?: null | number | string;
            /** Format: int64 */
            readonly productSaleNumTotal?: null | number | string;
            /** Format: int64 */
            readonly seedSaleMoneyTotal?: null | number | string;
            /** Format: int64 */
            readonly productSaleMoneyTotal?: null | number | string;
            readonly seedYieldUnit?: null | string;
            readonly productYieldUnit?: null | string;
            readonly seedSaleNumUnit?: null | string;
            readonly productSaleNumUnit?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
            /** @default false */
            readonly updateDetails: boolean;
        };
        readonly ChangePasswordRequest: {
            readonly oldPassword?: string;
            readonly newPassword?: string;
        };
        readonly ClassRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly parentName: null | string;
            readonly dataUnit: null | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
        };
        readonly ClassSaveRequest: {
            readonly name?: string;
            /** Format: int32 */
            readonly parentId?: null | number | string;
            readonly dataUnit?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly CommItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly baseId: number | string;
        };
        readonly CommRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly code: string;
            readonly name: string;
            /** Format: int32 */
            readonly modelId: number | string;
            readonly modelName: string;
            readonly serialNumber: null | string;
            readonly codeAddress: null | string;
            /** Format: int32 */
            readonly interval: null | number | string;
            /** Format: int32 */
            readonly baseId: number | string;
            readonly baseName: string;
            /** Format: int32 */
            readonly commState: null | number | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly CommSaveRequest: {
            readonly code?: string;
            readonly name?: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly modelId: number | string;
            readonly serialNumber?: null | string;
            readonly codeAddress?: null | string;
            /** Format: int32 */
            readonly interval?: null | number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly baseId: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly ControlDeviceRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly modelName: null | string;
            readonly plotName: null | string;
            readonly onOff: boolean;
        };
        readonly ControllerRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly code: string;
            readonly name: string;
            /** Format: int32 */
            readonly modelId: number | string;
            readonly modelName: string;
            /** Format: int32 */
            readonly commDeviceId: null | number | string;
            readonly commDeviceName: null | string;
            /** Format: int32 */
            readonly portNum: null | number | string;
            readonly travelOperation: null | string;
            /** Format: int32 */
            readonly travelTime: null | number | string;
            readonly traveCode: null | string;
            /** Format: int32 */
            readonly plotId: null | number | string;
            readonly plotName: null | string;
            readonly baseName: null | string;
            readonly onOff: boolean;
            readonly onlineState: components["schemas"]["DeviceOnlineState"];
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly ControllerSaveRequest: {
            readonly code?: string;
            readonly name?: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly modelId: number | string;
            /** Format: int32 */
            readonly commDeviceId?: null | number | string;
            /** Format: int32 */
            readonly portNum?: null | number | string;
            readonly travelOperation?: null | string;
            /** Format: int32 */
            readonly travelTime?: null | number | string;
            readonly traveCode?: null | string;
            /** Format: int32 */
            readonly plotId?: null | number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly CurrentBaseRequest: {
            /** Format: int32 */
            readonly baseId: null | number | string;
        };
        /** @enum {unknown} */
        readonly DeviceCategory: "Sensor" | "Controller" | "Comm" | "Dvr" | "Camera";
        readonly DeviceClassItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly dataUnit: null | string;
        };
        readonly DeviceInfoCollectArea: {
            readonly title: string;
            readonly data: readonly components["schemas"]["DeviceInfoCollectPoint"][];
        };
        readonly DeviceInfoCollectPoint: {
            readonly deviceId: string;
            readonly name: string;
            /** Format: double */
            readonly lon: number | string;
            /** Format: double */
            readonly lat: number | string;
        };
        readonly DeviceInfoConfig: {
            readonly baseUrl: null | string;
            readonly username: null | string;
            readonly hasPassword: boolean;
        };
        readonly DeviceInfoConfigSaveResult: {
            readonly baseUrl: null | string;
        };
        readonly DeviceInfoOnlineCount: {
            /** Format: int32 */
            readonly online: number | string;
            /** Format: int32 */
            readonly offline: number | string;
        };
        readonly DeviceInfoStatusCount: {
            readonly sensing: components["schemas"]["DeviceInfoOnlineCount"];
            readonly ctrl: components["schemas"]["DeviceInfoOnlineCount"];
        };
        readonly DeviceModelItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
        };
        /** @enum {unknown} */
        readonly DeviceOnlineState: "Online" | "Alarm" | "Offline";
        readonly DeviceScreenClassCount: {
            readonly name: null | string;
            /** Format: int32 */
            readonly count: number | string;
        };
        readonly DeviceScreenDeviceDetail: {
            /** Format: int32 */
            readonly id: number | string;
            readonly code: string;
            readonly name: string;
            readonly className: null | string;
            readonly unit: null | string;
            /** Format: double */
            readonly upLimit: null | number | string;
            /** Format: double */
            readonly downLimit: null | number | string;
            /** Format: int32 */
            readonly onlineState: number | string;
            readonly enabled: boolean;
            readonly plotName: null | string;
            readonly baseName: null | string;
            /** Format: double */
            readonly lng: null | number | string;
            /** Format: double */
            readonly lat: null | number | string;
            /** Format: int32 */
            readonly total: number | string;
            readonly sampled: boolean;
            readonly points: readonly components["schemas"]["ReadingPoint"][];
        };
        readonly DeviceScreenDeviceRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly code: string;
            readonly name: string;
            readonly className: null | string;
            readonly unit: null | string;
            /** Format: int32 */
            readonly onlineState: number | string;
            readonly enabled: boolean;
            readonly plotName: null | string;
            readonly baseName: null | string;
            /** Format: double */
            readonly lng: null | number | string;
            /** Format: double */
            readonly lat: null | number | string;
            /** Format: double */
            readonly latestValue: number | string;
            /** Format: date-time */
            readonly latestTime: string;
        };
        /** @enum {unknown} */
        readonly DeviceScreenFreshnessStatus: "Fresh" | "Stale" | "NoRecentData" | "NeverReported" | "NoDevice";
        readonly DeviceScreenMonthlyStatRow: {
            /** Format: int32 */
            readonly sensorId: number | string;
            readonly name: null | string;
            readonly code: null | string;
            readonly unit: null | string;
            /** Format: double */
            readonly avg: number | string;
            /** Format: double */
            readonly max: number | string;
            /** Format: double */
            readonly min: number | string;
            /** Format: int32 */
            readonly samples: number | string;
        };
        readonly DeviceScreenOverview: {
            /** Format: int32 */
            readonly total: number | string;
            /** Format: int32 */
            readonly online: number | string;
            /** Format: int32 */
            readonly offline: number | string;
            /** Format: int32 */
            readonly alarm: number | string;
            /** Format: int32 */
            readonly disabled: number | string;
            /** Format: int32 */
            readonly noCoordinate: number | string;
            /** Format: date-time */
            readonly latestDataTime: null | string;
            readonly syncHint: null | string;
            readonly freshnessStatus: components["schemas"]["DeviceScreenFreshnessStatus"];
            readonly byClass: readonly components["schemas"]["DeviceScreenClassCount"][];
        };
        readonly DeviceScreenReadings: {
            /** Format: int32 */
            readonly total: number | string;
            readonly sampled: boolean;
            readonly points: readonly components["schemas"]["ReadingPoint"][];
        };
        readonly DeviceStatusRow: {
            /** Format: int32 */
            readonly sensorOnline: number | string;
            /** Format: int32 */
            readonly sensorOffline: number | string;
            /** Format: int32 */
            readonly controllerOnline: number | string;
            /** Format: int32 */
            readonly controllerOffline: number | string;
        };
        readonly DvrItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly baseId: number | string;
        };
        readonly DvrRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly modelId: number | string;
            readonly modelName: null | string;
            readonly domainIp: null | string;
            readonly signalType: null | string;
            readonly username: null | string;
            /** Format: int32 */
            readonly channelCount: null | number | string;
            /** Format: int32 */
            readonly httpPort: null | number | string;
            /** Format: int32 */
            readonly httpsPort: null | number | string;
            /** Format: int32 */
            readonly rtspPort: null | number | string;
            /** Format: int32 */
            readonly serverPort: null | number | string;
            readonly platType: null | string;
            /** Format: int32 */
            readonly initChannelNo: null | number | string;
            /** Format: int32 */
            readonly baseId: number | string;
            readonly baseName: null | string;
            readonly hasCredential: boolean;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly DvrSaveRequest: {
            readonly name?: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly modelId: number | string;
            readonly domainIp?: null | string;
            readonly signalType?: null | string;
            readonly username?: null | string;
            readonly password?: null | string;
            /** Format: int32 */
            readonly channelCount?: null | number | string;
            /** Format: int32 */
            readonly httpPort?: null | number | string;
            /** Format: int32 */
            readonly httpsPort?: null | number | string;
            /** Format: int32 */
            readonly rtspPort?: null | number | string;
            /** Format: int32 */
            readonly serverPort?: null | number | string;
            readonly platType?: null | string;
            /** Format: int32 */
            readonly initChannelNo?: null | number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly baseId: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly EnsurePartitionsRequest: {
            readonly tables: null | readonly string[];
            /** Format: date */
            readonly fromMonth: string;
            /** Format: date */
            readonly toMonth: string;
        };
        readonly EtlSyncStateRow: {
            readonly jobKey: string;
            /** Format: int64 */
            readonly lastId: number | string;
            /** Format: date-time */
            readonly lastRunAt: null | string;
            readonly lastDuration: null | string;
            /** Format: int64 */
            readonly totalRows: number | string;
            readonly note: null | string;
            /** Format: date-time */
            readonly lastSuccessAt: null | string;
            readonly lastError: null | string;
            /** Format: int32 */
            readonly consecutiveFailures: number | string;
            /** Format: int64 */
            readonly lastSourceMaxId: null | number | string;
            /** Format: date-time */
            readonly lagSince: null | string;
        };
        readonly ExpertThreadItem: {
            /** Format: int32 */
            readonly userId: number | string;
            readonly userName: null | string;
            /** Format: int32 */
            readonly unreadCount: number | string;
            readonly lastContent: string;
            /** Format: date-time */
            readonly lastTime: string;
        };
        readonly ExternalSettings: {
            readonly bi9930: null | string;
            readonly insect: null | string;
            readonly huace: null | string;
            readonly power: null | string;
        };
        readonly FarmlandBoundsSaveRequest: {
            readonly industry: string;
            readonly bounds: readonly (number | string)[];
        };
        readonly FarmlandConfigSaveResult: {
            readonly industry: string;
            readonly bounds: readonly (number | string)[];
        };
        readonly FarmlandConfigView: {
            readonly image: null | string;
            readonly bounds: null | readonly (number | string)[];
            readonly blocks: null | string;
        };
        readonly GeographyNode: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly name: string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
        };
        readonly GeographySaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly name: string;
            /**
             * Format: int64
             * @default 0
             */
            readonly area: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly GrantMenusRequest: {
            readonly menuIds: readonly (number | string)[];
        };
        readonly IndustrialAreaRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly geographyName: null | string;
            readonly industry: string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly IndustrialAreaSaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly industry: string;
            /** Format: int64 */
            readonly area: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly JsonElement: unknown;
        readonly LandProportionRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly townName: string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly LandProportionSaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            readonly townName: string;
            /** Format: int64 */
            readonly area: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly LoginRequest: {
            readonly username?: string;
            readonly password?: string;
            readonly altcha?: null | string;
        };
        readonly LoginResult: {
            readonly me: null | components["schemas"]["MeResponse"];
            readonly requiresTwoFactor: boolean;
            readonly twoFactorTicket: null | string;
        };
        readonly MachineryConfig: {
            readonly baseUrl: null | string;
            readonly username: null | string;
            readonly hasPassword: boolean;
        };
        readonly MachineryViewUrl: {
            readonly url: string;
            /** Format: int64 */
            readonly expiresAt: number | string;
        };
        readonly MapNodeRow: {
            readonly name: string;
            readonly plotName: string;
            readonly nodeType: string;
            /** Format: double */
            readonly lng: number | string;
            /** Format: double */
            readonly lat: number | string;
            readonly sensors: readonly components["schemas"]["NodeSensorRow"][];
        };
        readonly MapPointRow: {
            readonly category: string;
            readonly name: string;
            readonly className: null | string;
            /** Format: double */
            readonly lng: number | string;
            /** Format: double */
            readonly lat: number | string;
            readonly online: null | string;
            readonly value: null | string;
            readonly onOff?: null | boolean;
            /** Format: int32 */
            readonly deviceId?: null | number | string;
            /** Format: int32 */
            readonly commDeviceId?: null | number | string;
        };
        readonly MapSettings: {
            readonly provider: null | string;
            readonly keyTencent: null | string;
            readonly keyBaidu: null | string;
            readonly keyGaode: null | string;
        };
        readonly MarkReadRequest: {
            readonly ids?: null | readonly (number | string)[];
            /** @default false */
            readonly all: boolean;
        };
        readonly MenuNode: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly parentId: null | number | string;
            readonly name: string;
            readonly path: null | string;
            readonly component: null | string;
            readonly menuType: components["schemas"]["MenuType"];
            readonly perms: null | string;
            readonly icon: null | string;
            readonly visible: boolean;
            readonly state: boolean;
            /** Format: int32 */
            readonly orderBit: number | string;
            readonly keepAlive: boolean;
            readonly children: readonly components["schemas"]["MenuNode"][];
        };
        /** @enum {unknown} */
        readonly MenuType: "Directory" | "Page" | "Button";
        readonly MeResponse: {
            readonly user: components["schemas"]["MeUser"];
            readonly permissions: readonly string[];
            readonly menus: readonly components["schemas"]["MenuNode"][];
            readonly scope: components["schemas"]["MeScope"];
        };
        readonly MeScope: {
            readonly scopeAll: boolean;
            readonly bases: readonly components["schemas"]["MeScopeItem"][];
            /** Format: int32 */
            readonly currentBaseId: null | number | string;
        };
        readonly MeScopeItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
        };
        readonly MessageItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly sender: components["schemas"]["PortalMessageSender"];
            readonly senderName: null | string;
            readonly content: string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly MeUser: {
            /** Format: int32 */
            readonly id: number | string;
            readonly username: string;
            readonly displayName: string;
            readonly roles: readonly string[];
        };
        readonly ModelRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly category: components["schemas"]["DeviceCategory"];
            /** Format: int32 */
            readonly classId: null | number | string;
            readonly className: null | string;
            readonly signalType: null | string;
            readonly formula: null | string;
            /** Format: double */
            readonly rangeMax: null | number | string;
            /** Format: double */
            readonly rangeMin: null | number | string;
            /** Format: double */
            readonly paramValue: null | number | string;
            readonly dataUnit: null | string;
            readonly supplier: null | string;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
        };
        readonly ModelSaveRequest: {
            readonly name?: string;
            readonly category?: components["schemas"]["DeviceCategory"];
            /** Format: int32 */
            readonly classId?: null | number | string;
            readonly signalType?: null | string;
            readonly formula?: null | string;
            /** Format: double */
            readonly rangeMax?: null | number | string;
            /** Format: double */
            readonly rangeMin?: null | number | string;
            /** Format: double */
            readonly paramValue?: null | number | string;
            readonly dataUnit?: null | string;
            readonly supplier?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly MonthCountRow: {
            readonly month: string;
            /** Format: int32 */
            readonly count: number | string;
        };
        readonly MyAcceptanceItem: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly applyId: number | string;
            readonly applyTitle: string;
            readonly publicityTitle: string;
            readonly digest: string;
            readonly passed: boolean;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly MyApplyItem: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly publicityId: number | string;
            readonly publicityTitle: string;
            readonly title: string;
            readonly status: components["schemas"]["PortalProjectItemStatus"];
            readonly rejectReason: null | string;
            readonly acceptanceDigest: null | string;
            readonly acceptancePassed: null | boolean;
            /** Format: date-time */
            readonly acceptanceTime: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly MySupplyDetail: {
            /** Format: int32 */
            readonly id: number | string;
            readonly category: components["schemas"]["PortalSupplyCategory"];
            readonly title: string;
            readonly content: string;
            readonly contactName: null | string;
            readonly contactPhone: string;
            readonly images: null | string;
            readonly status: components["schemas"]["PortalSupplyStatus"];
            readonly rejectReason: null | string;
            /** Format: date-time */
            readonly createTime: string;
            /** Format: date-time */
            readonly updateTime: string;
        };
        readonly MySupplyItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly category: components["schemas"]["PortalSupplyCategory"];
            readonly title: string;
            readonly status: components["schemas"]["PortalSupplyStatus"];
            readonly rejectReason: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly NameValueRow: {
            readonly name: string;
            /** Format: int64 */
            readonly area: number | string;
        };
        readonly NodeSensorRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly className: null | string;
            readonly online: string;
            /** Format: double */
            readonly latest: null | number | string;
            readonly unit: null | string;
            /** Format: date-time */
            readonly time: null | string;
        };
        readonly NonglianwangConfigRequest: {
            readonly baseUrl: null | string;
            readonly username: null | string;
            readonly password: null | string;
        };
        readonly NoticeItem: {
            readonly title: string;
            readonly content: string;
            readonly date: string;
        };
        readonly NoticeListRequest: {
            readonly items: null | readonly components["schemas"]["NoticeItem"][];
        };
        readonly OutputRankingRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly industry: string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly OutputRankingSaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            readonly industry: string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly PagedResultOfAlertEventRow: {
            readonly items: readonly components["schemas"]["AlertEventRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfAnnualStatRow: {
            readonly items: readonly components["schemas"]["AnnualStatRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfArticleListItem: {
            readonly items: readonly components["schemas"]["ArticleListItem"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfAuditRow: {
            readonly items: readonly components["schemas"]["AuditRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfBaseRow: {
            readonly items: readonly components["schemas"]["BaseRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfCameraRow: {
            readonly items: readonly components["schemas"]["CameraRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfCensusEntityRow: {
            readonly items: readonly components["schemas"]["CensusEntityRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfCommRow: {
            readonly items: readonly components["schemas"]["CommRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfControllerRow: {
            readonly items: readonly components["schemas"]["ControllerRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfDvrRow: {
            readonly items: readonly components["schemas"]["DvrRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfIndustrialAreaRow: {
            readonly items: readonly components["schemas"]["IndustrialAreaRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfLandProportionRow: {
            readonly items: readonly components["schemas"]["LandProportionRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfModelRow: {
            readonly items: readonly components["schemas"]["ModelRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfMyApplyItem: {
            readonly items: readonly components["schemas"]["MyApplyItem"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfMySupplyItem: {
            readonly items: readonly components["schemas"]["MySupplyItem"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfOutputRankingRow: {
            readonly items: readonly components["schemas"]["OutputRankingRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPlantItemRow: {
            readonly items: readonly components["schemas"]["PlantItemRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPlotRow: {
            readonly items: readonly components["schemas"]["PlotRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPortalAcceptanceRow: {
            readonly items: readonly components["schemas"]["PortalAcceptanceRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPortalAdminSupplyRow: {
            readonly items: readonly components["schemas"]["PortalAdminSupplyRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPortalAdminUserRow: {
            readonly items: readonly components["schemas"]["PortalAdminUserRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPortalApplyRow: {
            readonly items: readonly components["schemas"]["PortalApplyRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPortalPublicityRow: {
            readonly items: readonly components["schemas"]["PortalPublicityRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfPublicityListItem: {
            readonly items: readonly components["schemas"]["PublicityListItem"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfQualityDetailRow: {
            readonly items: readonly components["schemas"]["QualityDetailRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfQuarantineRow: {
            readonly items: readonly components["schemas"]["QuarantineRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfReadingRow: {
            readonly items: readonly components["schemas"]["ReadingRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfSensorRow: {
            readonly items: readonly components["schemas"]["SensorRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfSupplyListItem: {
            readonly items: readonly components["schemas"]["SupplyListItem"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfSyncRunRow: {
            readonly items: readonly components["schemas"]["SyncRunRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfUserRow: {
            readonly items: readonly components["schemas"]["UserRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PagedResultOfVarietySurveyRow: {
            readonly items: readonly components["schemas"]["VarietySurveyRow"][];
            /** Format: int32 */
            readonly total: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly pageSize: number | string;
        };
        readonly PasswordPolicyDescription: {
            readonly description: string;
        };
        readonly PasswordPolicySettings: {
            readonly customDenyTokens: null | string;
        };
        readonly PasswordRandomSuggestion: {
            readonly password: string;
        };
        readonly PlantItemOptionRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly categoryId: null | number | string;
        };
        readonly PlantItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly categoryId: null | number | string;
            readonly categoryName: null | string;
            /** Format: int32 */
            readonly year: null | number | string;
            /** Format: int64 */
            readonly outputValue: null | number | string;
            /** Format: int64 */
            readonly yield: null | number | string;
            readonly unitValue: null | string;
            readonly unitYield: null | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly PlantItemSaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly categoryId?: null | number | string;
            /** Format: int32 */
            readonly year?: null | number | string;
            /** Format: int64 */
            readonly outputValue?: null | number | string;
            /** Format: int64 */
            readonly yield?: null | number | string;
            readonly unitValue?: null | string;
            readonly unitYield?: null | string;
            readonly image?: null | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly PlotItemRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            /** Format: int32 */
            readonly baseId: number | string;
        };
        readonly PlotRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly baseId: number | string;
            readonly baseName: string;
            readonly name: string;
            readonly usage: null | string;
            /** Format: double */
            readonly acreage: null | number | string;
            /** Format: double */
            readonly centerLng: null | number | string;
            /** Format: double */
            readonly centerLat: null | number | string;
            readonly isMonitor: boolean;
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PlotSaveRequest: {
            /** Format: int32 */
            readonly baseId: number | string;
            readonly name?: string;
            readonly usage?: null | string;
            /** Format: double */
            readonly acreage?: null | number | string;
            /** Format: double */
            readonly centerLng?: null | number | string;
            /** Format: double */
            readonly centerLat?: null | number | string;
            /** @default false */
            readonly isMonitor: boolean;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly PortalAcceptanceCreateRequest: {
            /** Format: int32 */
            readonly applyId: number | string;
            readonly digest: string;
            /** @default false */
            readonly passed: boolean;
        };
        readonly PortalAcceptanceRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly applyId: number | string;
            readonly applyTitle: string;
            readonly loginName: string;
            readonly digest: string;
            readonly passed: boolean;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalAdminSupplyRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly category: components["schemas"]["PortalSupplyCategory"];
            readonly content: string;
            readonly contactPhone: string;
            readonly images: null | string;
            readonly status: components["schemas"]["PortalSupplyStatus"];
            readonly rejectReason: null | string;
            readonly loginName: string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalAdminUserRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly loginName: string;
            readonly customerName: null | string;
            readonly mobilePhone: string;
            readonly level: components["schemas"]["PortalUserLevel"];
            readonly companyName: null | string;
            readonly status: components["schemas"]["PortalUserStatus"];
            readonly rejectReason: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalApplyRequest: {
            /** Format: int32 */
            readonly publicityId: number | string;
            readonly title: string;
            readonly digest?: null | string;
            readonly attachments?: null | string;
        };
        readonly PortalApplyReviewRequest: {
            readonly approve: boolean;
            readonly reason?: null | string;
        };
        readonly PortalApplyRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly publicityTitle: string;
            readonly loginName: string;
            readonly customerName: null | string;
            readonly title: string;
            readonly digest: null | string;
            readonly attachments: null | string;
            readonly status: components["schemas"]["PortalProjectItemStatus"];
            readonly rejectReason: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalChangePasswordRequest: {
            readonly oldPassword: string;
            readonly newPassword: string;
        };
        readonly PortalLoginRequest: {
            readonly loginName: string;
            readonly password: string;
            readonly altcha: string;
        };
        readonly PortalMessageRequest: {
            readonly content: string;
        };
        readonly PortalMessageRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly sender: number | string;
            readonly senderName: null | string;
            readonly content: string;
            /** Format: date-time */
            readonly createTime: string;
        };
        /** @enum {unknown} */
        readonly PortalMessageSender: "User" | "Staff" | "Expert";
        readonly PortalProfile: {
            /** Format: int32 */
            readonly id: number | string;
            readonly loginName: string;
            readonly customerName: null | string;
            /** Format: int32 */
            readonly idCardType: number | string;
            readonly idCardNo: string;
            readonly mobilePhone: string;
            readonly email: null | string;
            readonly level: components["schemas"]["PortalUserLevel"];
            readonly companyName: null | string;
            readonly companyTaxNo: null | string;
            readonly bio: null | string;
            readonly status: components["schemas"]["PortalUserStatus"];
        };
        readonly PortalProfileUpdateRequest: {
            readonly customerName: null | string;
            readonly email: null | string;
            readonly companyName: null | string;
            readonly companyTaxNo: null | string;
            readonly bio: null | string;
        };
        /** @enum {unknown} */
        readonly PortalProjectItemStatus: "Pending" | "Approved" | "Withdrawn" | "Rejected";
        readonly PortalPublicityDetail: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly author: null | string;
            readonly digest: null | string;
            readonly contentHtml: string;
            readonly coverImage: null | string;
            readonly sourceUrl: null | string;
            readonly active: boolean;
            /** Format: date-time */
            readonly startDate: null | string;
            /** Format: date-time */
            readonly endDate: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalPublicityRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly author: null | string;
            readonly digest: null | string;
            readonly coverImage: null | string;
            readonly sourceUrl: null | string;
            readonly active: boolean;
            /** Format: date-time */
            readonly startDate: null | string;
            /** Format: date-time */
            readonly endDate: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PortalPublicitySaveRequest: {
            readonly title: string;
            readonly content: string;
            readonly author?: null | string;
            readonly digest?: null | string;
            readonly coverImage?: null | string;
            /** Format: uri */
            readonly sourceUrl?: null | string;
            /** Format: date-time */
            readonly startDate?: null | string;
            /** Format: date-time */
            readonly endDate?: null | string;
        };
        readonly PortalRegisterRequest: {
            readonly loginName: string;
            readonly password: string;
            readonly altcha: string;
            readonly mobilePhone: string;
            readonly level: components["schemas"]["PortalUserLevel"];
            readonly customerName?: null | string;
            readonly email?: null | string;
            readonly companyName?: null | string;
            readonly companyTaxNo?: null | string;
            readonly bio?: null | string;
        };
        readonly PortalReplyRequest: {
            readonly content: string;
        };
        readonly PortalReviewRequest: {
            readonly approve: boolean;
            readonly reason: null | string;
            /** @default false */
            readonly grantExpert: boolean;
        };
        readonly PortalSessionUser: {
            /** Format: int32 */
            readonly id: number | string;
            readonly loginName: string;
            readonly customerName: null | string;
            readonly level: components["schemas"]["PortalUserLevel"];
        };
        readonly PortalStateResponse: {
            readonly authenticated: boolean;
            readonly user: null | components["schemas"]["PortalSessionUser"];
            /**
             * Format: int32
             * @default 0
             */
            readonly unreadMessages: number | string;
        };
        /** @enum {unknown} */
        readonly PortalSupplyCategory: "Land" | "FarmInput" | "Product" | "Logistics" | "Labor" | "Machinery" | "Other";
        readonly PortalSupplyPublishRequest: {
            readonly category: components["schemas"]["PortalSupplyCategory"];
            readonly title: string;
            readonly content: string;
            readonly contactName?: null | string;
            readonly contactPhone: string;
            readonly images?: null | string;
        };
        /** @enum {unknown} */
        readonly PortalSupplyStatus: "PendingReview" | "Published" | "Rejected" | "Withdrawn";
        readonly PortalThreadRow: {
            /** Format: int32 */
            readonly userId: number | string;
            readonly loginName: string;
            readonly customerName: null | string;
            /** Format: int32 */
            readonly unread: number | string;
            readonly lastContent: string;
            /** Format: date-time */
            readonly lastTime: string;
        };
        /** @enum {unknown} */
        readonly PortalUserLevel: "Enterprise" | "Personal" | "Expert";
        /** @enum {unknown} */
        readonly PortalUserStatus: "Pending" | "Approved" | "Rejected";
        readonly PowerAlarmRow: {
            readonly stationName: string;
            readonly channelName: string;
            readonly deviceName: string;
            readonly logTime: string;
        };
        readonly ProxyProbeResult: {
            readonly reachable: boolean;
            /** Format: int32 */
            readonly upstreamStatus: null | number | string;
        };
        readonly PublicityDetailItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly author: null | string;
            readonly digest: null | string;
            readonly contentHtml: string;
            readonly coverImage: null | string;
            readonly sourceUrl: null | string;
            /** Format: date-time */
            readonly startDate: null | string;
            /** Format: date-time */
            readonly endDate: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly PublicityListItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly title: string;
            readonly author: null | string;
            readonly digest: null | string;
            readonly coverImage: null | string;
            /** Format: date-time */
            readonly startDate: null | string;
            /** Format: date-time */
            readonly endDate: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly QualityDetailRow: {
            readonly subject: string;
            readonly metric: null | string;
            /** Format: date-time */
            readonly at: null | string;
            readonly detail: null | string;
        };
        readonly QualitySummaryRow: {
            readonly metric: string;
            /** Format: int64 */
            readonly count: number | string;
        };
        readonly QuarantineHandleRequest: {
            readonly ids: null | readonly components["schemas"]["QuarantineKey"][];
            readonly reason: null | string;
            readonly status: null | string;
            /** Format: date-time */
            readonly from: null | string;
            /** Format: date-time */
            readonly to: null | string;
            readonly note: null | string;
        };
        readonly QuarantineKey: {
            readonly legacyTable: string;
            /** Format: int64 */
            readonly legacyId: number | string;
        };
        readonly QuarantineRow: {
            readonly legacyTable: string;
            /** Format: int64 */
            readonly legacyId: number | string;
            /** Format: int64 */
            readonly deviceId: null | number | string;
            readonly deviceCode: null | string;
            /** Format: date-time */
            readonly reportTime: null | string;
            readonly reportValue: null | string;
            readonly reason: string;
            /** Format: date-time */
            readonly batchAt: string;
            readonly status: string;
            readonly claimedBy: null | string;
            /** Format: date-time */
            readonly claimedAt: null | string;
            /** Format: date-time */
            readonly handledAt: null | string;
            readonly handleNote: null | string;
        };
        readonly QuarantineSummaryRow: {
            readonly reason: string;
            readonly status: string;
            /** Format: int64 */
            readonly count: number | string;
        };
        readonly ReadingItem: {
            /** Format: int32 */
            readonly sensorId: number | string;
            /** Format: double */
            readonly value: number | string;
            /** Format: date-time */
            readonly recordedAt?: null | string;
        };
        readonly ReadingPoint: {
            /** Format: date-time */
            readonly time: string;
            /** Format: double */
            readonly value: number | string;
        };
        readonly ReadingRow: {
            /** Format: int64 */
            readonly id: number | string;
            /** Format: int32 */
            readonly sensorId: number | string;
            /** Format: double */
            readonly value: number | string;
            /** Format: date-time */
            readonly recordedAt: string;
        };
        readonly ResetPwdRequest: {
            readonly password?: string;
        };
        readonly RoleRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly remark: null | string;
            readonly state: boolean;
            readonly dataScopeAll: boolean;
            /** Format: date-time */
            readonly createTime: string;
            /** Format: int32 */
            readonly userCount: number | string;
            /** Format: int32 */
            readonly menuCount: number | string;
        };
        readonly RoleSaveRequest: {
            readonly name?: string;
            readonly remark?: null | string;
            /** @default true */
            readonly state: boolean;
            /** @default false */
            readonly dataScopeAll: boolean;
        };
        readonly RunsSummaryRow: {
            readonly jobKey: string;
            /** Format: int64 */
            readonly totalRuns: number | string;
            /** Format: int64 */
            readonly successRuns: number | string;
            /** Format: int64 */
            readonly failedRuns: number | string;
            /** Format: int64 */
            readonly runningRuns: number | string;
            readonly avgDuration: null | string;
            /** Format: int64 */
            readonly insertedRows: number | string;
            /** Format: int64 */
            readonly quarantinedRows: number | string;
        };
        readonly SaveMachineryConfig: {
            readonly baseUrl: null | string;
            readonly username: null | string;
            readonly password: null | string;
        };
        readonly SensorHistoryRow: {
            readonly unit: null | string;
            readonly points: readonly components["schemas"]["SensorPointRow"][];
        };
        readonly SensorPointRow: {
            /** Format: date-time */
            readonly time: string;
            /** Format: double */
            readonly value: number | string;
        };
        readonly SensorRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly code: string;
            readonly name: string;
            /** Format: int32 */
            readonly modelId: number | string;
            readonly modelName: string;
            /** Format: int32 */
            readonly commDeviceId: null | number | string;
            readonly commDeviceName: null | string;
            /** Format: int32 */
            readonly portNum: null | number | string;
            /** Format: double */
            readonly correctValue: null | number | string;
            /** Format: int32 */
            readonly plotId: null | number | string;
            readonly plotName: null | string;
            readonly baseName: null | string;
            /** Format: double */
            readonly upLimit: null | number | string;
            /** Format: double */
            readonly downLimit: null | number | string;
            readonly dataUnit: null | string;
            /** Format: double */
            readonly rangeMin: null | number | string;
            /** Format: double */
            readonly rangeMax: null | number | string;
            readonly alertEnabled: boolean;
            readonly onlineState: components["schemas"]["DeviceOnlineState"];
            readonly state: boolean;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly memo: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly SensorSaveRequest: {
            readonly code?: string;
            readonly name?: string;
            /**
             * Format: int32
             * @default 0
             */
            readonly modelId: number | string;
            /** Format: int32 */
            readonly commDeviceId?: null | number | string;
            /** Format: int32 */
            readonly portNum?: null | number | string;
            /** Format: double */
            readonly correctValue?: null | number | string;
            /** Format: int32 */
            readonly plotId?: null | number | string;
            /** Format: double */
            readonly upLimit?: null | number | string;
            /** Format: double */
            readonly downLimit?: null | number | string;
            /** @default true */
            readonly alertEnabled: boolean;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly SensorStatRow: {
            readonly name: string;
            readonly className: null | string;
            readonly unit: null | string;
            /** Format: double */
            readonly latest: null | number | string;
            /** Format: double */
            readonly max: null | number | string;
            /** Format: double */
            readonly min: null | number | string;
            /** Format: double */
            readonly avg: null | number | string;
        };
        readonly SetStateRequest: {
            readonly state: boolean;
        };
        readonly SetupRequest: {
            readonly password?: string;
        };
        readonly SetupStateResponse: {
            readonly required: boolean;
        };
        readonly SiteInfo: {
            readonly icpNumber: string;
            readonly policeNumber: string;
        };
        readonly StatisticsAnnualTrendRow: {
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int64 */
            readonly yield: number | string;
        };
        readonly StatisticsAreaRegion: {
            /** Format: int32 */
            readonly geographyId: number | string;
            readonly name: string;
        };
        readonly StatisticsEntitiesDistribution: {
            readonly byIndustry: readonly components["schemas"]["StatisticsIndustryCountRow"][];
            readonly byGeography: readonly components["schemas"]["StatisticsGeographyIndustryCountRow"][];
        };
        readonly StatisticsEntityCountRow: {
            readonly entityType: string;
            /** Format: int32 */
            readonly count: number | string;
        };
        readonly StatisticsGeographyIndustryCountRow: {
            /** Format: int32 */
            readonly geographyId: number | string;
            readonly name: string;
            readonly industry: string;
            /** Format: int32 */
            readonly count: number | string;
        };
        readonly StatisticsIndustryAreaRow: {
            readonly industry: string;
            /** Format: int64 */
            readonly area: number | string;
        };
        readonly StatisticsIndustryCountRow: {
            readonly industry: string;
            /** Format: int32 */
            readonly count: number | string;
        };
        readonly StatisticsLandProportionRow: {
            readonly town: string;
            /** Format: int64 */
            readonly area: number | string;
        };
        readonly StatisticsLatestYear: {
            /** Format: int32 */
            readonly year: null | number | string;
            readonly items: readonly components["schemas"]["StatisticsLatestYearItemRow"][];
        };
        readonly StatisticsLatestYearItemRow: {
            readonly industry: string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
        };
        readonly StatisticsOutputRankingRow: {
            readonly industry: string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int32 */
            readonly year: null | number | string;
        };
        readonly StatisticsScreenOverview: {
            readonly landProportions: readonly components["schemas"]["StatisticsLandProportionRow"][];
            readonly industryAreas: readonly components["schemas"]["StatisticsIndustryAreaRow"][];
            readonly areaRegions: readonly components["schemas"]["StatisticsAreaRegion"][];
            readonly outputRankings: readonly components["schemas"]["StatisticsOutputRankingRow"][];
            readonly entitiesDistribution: components["schemas"]["StatisticsEntitiesDistribution"];
            readonly entitiesStats: readonly components["schemas"]["StatisticsEntityCountRow"][];
        };
        readonly StatisticsYieldRow: {
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            readonly unit: string;
        };
        readonly SupplyListItem: {
            /** Format: int32 */
            readonly id: number | string;
            readonly category: components["schemas"]["PortalSupplyCategory"];
            readonly title: string;
            readonly content: string;
            readonly contactName: null | string;
            readonly contactPhone: string;
            readonly images: null | string;
            /** Format: date-time */
            readonly createTime: string;
        };
        readonly SyncRunRow: {
            /** Format: int64 */
            readonly id: number | string;
            readonly jobKey: string;
            /** Format: date-time */
            readonly startedAt: string;
            /** Format: date-time */
            readonly finishedAt: null | string;
            readonly status: string;
            /** Format: int64 */
            readonly sourceMaxIdBefore: null | number | string;
            /** Format: int64 */
            readonly sourceMaxIdAfter: null | number | string;
            /** Format: int64 */
            readonly watermarkBefore: null | number | string;
            /** Format: int64 */
            readonly watermarkAfter: null | number | string;
            /** Format: int64 */
            readonly readRows: null | number | string;
            /** Format: int64 */
            readonly insertedRows: null | number | string;
            /** Format: int64 */
            readonly skippedRows: null | number | string;
            /** Format: int64 */
            readonly quarantinedRows: null | number | string;
            readonly error: null | string;
        };
        readonly TwoFactorConfirmRequest: {
            readonly setupTicket?: string;
            readonly code?: string;
            readonly password?: string;
        };
        readonly TwoFactorConfirmResult: {
            readonly recoveryCodes: readonly string[];
        };
        readonly TwoFactorDisableRequest: {
            readonly password?: string;
        };
        readonly TwoFactorSetup: {
            readonly setupTicket: string;
            readonly otpauthUri: string;
            readonly secretBase32: string;
        };
        readonly TwoFactorStatusResult: {
            readonly enabled: boolean;
        };
        readonly TwoFactorVerifyRequest: {
            readonly ticket?: string;
            readonly code?: string;
        };
        readonly UserEditRequest: {
            readonly displayName?: string;
            /** @default true */
            readonly state: boolean;
            readonly remark?: null | string;
        };
        readonly UserRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly username: string;
            readonly displayName: string;
            readonly state: boolean;
            readonly remark: null | string;
            /** Format: date-time */
            readonly createTime: string;
            readonly roles: readonly string[];
            readonly baseNames: readonly string[];
        };
        readonly UserSaveRequest: {
            readonly username?: string;
            readonly displayName?: string;
            readonly password?: string;
            readonly remark?: null | string;
        };
        readonly ValveAdjudicationRequest: {
            readonly outcome: string;
            readonly basis: string;
        };
        readonly ValveCommandHistoryRow: {
            /** Format: int64 */
            readonly id: number | string;
            readonly actOrder: string;
            readonly state: string;
            readonly stateLabel: string;
            readonly executeResult: null | string;
            /** Format: date-time */
            readonly createTime: string;
            /** Format: date-time */
            readonly dispatchedAt: null | string;
            /** Format: date-time */
            readonly executedAt: null | string;
            readonly holdReason: null | string;
            /** Format: int32 */
            readonly reconciledBy: null | number | string;
            /** Format: date-time */
            readonly reconciledAt: null | string;
            readonly reconcileBasis: null | string;
            /** Format: int64 */
            readonly supersededBy: null | number | string;
            readonly supersedeReason: null | string;
        };
        readonly ValveCommandRequest: {
            /** Format: int32 */
            readonly deviceId: number | string;
            readonly actOrder: string;
        };
        readonly ValveCommandResult: {
            /** Format: int64 */
            readonly id: number | string;
            readonly state: string;
            readonly stateLabel: string;
        };
        readonly ValveRow: {
            /** Format: int32 */
            readonly id: number | string;
            readonly name: string;
            readonly onOff: boolean;
            readonly pending: boolean;
            readonly travelOperation: null | string;
            readonly state: string;
            readonly stateLabel: string;
            /** Format: int64 */
            readonly activeCommandId: null | number | string;
            readonly activeActOrder: null | string;
            /** Format: date-time */
            readonly activeCreatedAt: null | string;
            readonly holdReason: null | string;
            readonly overdue: boolean;
        };
        readonly VarietySurveyRow: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            readonly geographyName: null | string;
            /** Format: int32 */
            readonly plantItemId: null | number | string;
            readonly plantItemName: null | string;
            readonly industry: string;
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            /** Format: int64 */
            readonly area: number | string;
            /** Format: int32 */
            readonly sortOrder: number | string;
            readonly state: boolean;
            readonly memo: null | string;
        };
        readonly VarietySurveySaveRequest: {
            /** Format: int32 */
            readonly id: number | string;
            /** Format: int32 */
            readonly geographyId: null | number | string;
            /** Format: int32 */
            readonly plantItemId: null | number | string;
            readonly industry: string;
            /** Format: int32 */
            readonly year: number | string;
            /** Format: int64 */
            readonly outputValue: number | string;
            /** Format: int64 */
            readonly yield: number | string;
            /** Format: int64 */
            readonly area: number | string;
            /**
             * Format: int32
             * @default 0
             */
            readonly sortOrder: number | string;
            readonly memo?: null | string;
        };
        readonly WeatherRow: {
            readonly city: string;
            readonly text: string;
            /** Format: double */
            readonly temperature: number | string;
            /** Format: int32 */
            readonly humidity: number | string;
            readonly wind: string;
        };
    };
}
