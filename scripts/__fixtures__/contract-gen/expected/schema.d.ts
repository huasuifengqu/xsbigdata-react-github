// 生成产物勿手改 —— 由 `npm run contracts`（scripts/gen-contracts.mjs）从 server/XsBigData.Api/obj/XsBigData.Api.json 生成。
// 类型层：本脚本的 emitter 遍历 components.schemas（属性与数组一律 readonly）；运行时守卫见 ./guards/。
//
export interface components {
    schemas: {
        /** @enum {string} */
        readonly ReviewState: "draft" | "approving" | "approved" | "rejected";
        /** @enum {string} */
        readonly ActorKind: "system" | "employee";
        readonly Actor: {
            readonly id: string;
            /** @description 显示名 */
            readonly name: string;
            readonly kind: components["schemas"]["ActorKind"];
        };
        readonly DocumentPage: {
            /** Format: int32 */
            readonly index: number;
            /** @description 页签名，未命名时为 null */
            readonly label: string | null;
            readonly signers: readonly components["schemas"]["Actor"][];
        };
        readonly HomeStats: {
            /** Format: int32 */
            readonly documentCount: number | string;
            /** Format: int32 */
            readonly openCount: number;
            readonly byCategory: {
                readonly [key: string]: number;
            };
        };
        readonly HomeSummary: {
            readonly stats: components["schemas"]["HomeStats"];
            readonly recentDocuments: readonly components["schemas"]["PlotBrief"][];
            readonly generatedAt: string;
        };
        readonly Announcement: {
            /** 公告正文 */
            readonly text: string;
            readonly publisher: components["schemas"]["Actor"];
            /** @default false */
            readonly pinned: boolean;
        };
        readonly SaveReceipt: {
            readonly id: string;
            /** Format: date-time */
            readonly savedAt: string;
        };
        readonly ApiResponseDocumentList: {
            readonly success: boolean;
            readonly data: components["schemas"]["DocumentList"];
            /** @description 失败文案；成功时为 null */
            readonly error?: string | null;
            readonly code: string;
        };
        readonly ApiResponseDocumentDetail: {
            readonly success: boolean;
            readonly data: components["schemas"]["DocumentDetail"];
            readonly error?: string | null;
            readonly code: string;
        };
        readonly ApiResponseAnnouncement: {
            readonly success: boolean;
            readonly data: null | components["schemas"]["Announcement"];
            readonly message: string | null;
        };
        readonly ApiResponseHomeSummary: {
            readonly success: boolean;
            readonly data: components["schemas"]["HomeSummary"];
            readonly message: string | null;
        };
        readonly ApiResponseSaveReceipt: {
            readonly success: boolean;
            readonly data: components["schemas"]["SaveReceipt"];
            readonly message: string | null;
        };
        readonly RenderApTrue: {
            readonly [key: string]: unknown;
        };
        readonly RenderApEmptyObj: {
            readonly [key: string]: unknown;
        };
        readonly RenderApFalse: Record<string, never>;
        readonly RenderBareObject: Record<string, never>;
        readonly RenderNoType: unknown;
        readonly RenderNoTypeWithProps: {
            readonly a: string;
        };
        readonly RenderBoolean: boolean;
        readonly RenderNestedArray: readonly (readonly string[])[];
        readonly RenderUnionScalars: string | number | null;
        readonly RenderNullableUnionBase: (string | number) | null;
        readonly RenderIntersection: {
            readonly a: string;
        } & {
            readonly [key: string]: number;
        };
        readonly RenderHyphenKey: {
            readonly "x-total"?: number;
        };
        /** @constant */
        readonly RenderConst: "fixed";
        readonly RenderNullableArray: readonly string[] | null;
        readonly RenderArrayOfUnionItems: readonly (string | null)[];
        readonly RenderArrayOfIntersectionItems: readonly ({
            readonly a: string;
        } & {
            readonly [key: string]: number;
        })[];
        /** @enum {string|null} */
        readonly RenderEnumNullable: "a" | "b" | null;
        /**
         * 标题
         * 摘要
         * Format: uuid
         * @deprecated
         * @description 描述
         * @default 
         * @example 1
         */
        readonly RenderTagOrder: string;
        /**
         * 首行
         *     次行
         */
        readonly RenderMultilineTitle: string;
        readonly ApiResponsePlotList: {
            readonly success: boolean;
            readonly data: components["schemas"]["PlotList"];
            readonly message: string | null;
        };
        readonly ApiResponsePlotDetail: {
            readonly success: boolean;
            readonly data: components["schemas"]["PlotDetail"];
            readonly message: string | null;
        };
        readonly PlotList: {
            readonly items: readonly components["schemas"]["PlotDetail"][];
            /** Format: int32 */
            readonly total: number;
        };
        readonly PlotDetail: {
            readonly id: string;
            /**
             * @description 标题
             *     第二行说明保持原样换行
             */
            readonly title: string;
            readonly category: components["schemas"]["PlotCategory"];
            readonly state: components["schemas"]["ReviewState"];
            /** Format: int32 */
            readonly revision: number | string;
            /** Format: date-time */
            readonly createdAt: string;
            readonly pages: readonly components["schemas"]["DocumentPage"][];
            readonly notes: readonly string[];
            readonly meta: {
                readonly [key: string]: string | null;
            };
            readonly ccRecipients: {
                readonly [key: string]: components["schemas"]["Actor"];
            };
            readonly flagsByStep: readonly (readonly ("x" | "y")[])[];
        };
        readonly PlotBrief: {
            readonly id: string;
            readonly title: string;
            readonly state: components["schemas"]["PlotCategory"];
        };
        /**
         * @description 类别码:由后端枚举经 JsonStringEnumConverter 序列化而来
         * @enum {string}
         */
        readonly PlotCategory: "official" | "workOrder12345";
    };
}
