namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 端点响应元数据(OpenAPI 契约)的统一挂载点(R1 契约生成单源):薄壳端点的运行期出参是
/// <c>IResult</c>(不承载静态类型),openapi.json 里的响应 schema 因此全靠链式 Produces 显式声明。
/// 扩展按 <c>ApiResponse&lt;T&gt;</c> / <c>ApiResult</c> 两档信封命名,让"文档档位"与"实际写出档位"
/// 一一对应:新增/改动端点在链上声明自己会回哪些档,手写裸 Produces 另起口径等于把契约从统一出口分走。
/// 声明与写出不一致时以写出为准(文档会漂移,`npm run contracts` 重跑 diff 与守卫测试会暴露)。
/// </summary>
internal static class ApiContractExtensions
{
    /// <summary>信封带数据档(缺省 200):ApiResponse&lt;T&gt;。data 本就可空,
    /// 同一档上的业务拒绝(200 + Success=false + data=null)由它一并覆盖,不必另标;
    /// 拒绝分支经 ApiResult.Fail 写出(无 data 键)与声明的 data:null 容差一致</summary>
    public static RouteHandlerBuilder ProducesEnvelope<T>(this RouteHandlerBuilder builder,
        int statusCode = StatusCodes.Status200OK)
        => builder.Produces<ApiResponse<T>>(statusCode);

    /// <summary>信封无数据档:写操作成功(message 可空)与业务拒绝共用一档</summary>
    public static RouteHandlerBuilder ProducesEnvelope(this RouteHandlerBuilder builder,
        int statusCode = StatusCodes.Status200OK)
        => builder.Produces<ApiResult>(statusCode);
}
