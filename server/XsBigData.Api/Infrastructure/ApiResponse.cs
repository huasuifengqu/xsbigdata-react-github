using System.Text.Json.Serialization;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 统一响应信封:业务失败用 Success=false + Message;
/// 框架级错误(401/403/验证 400)保持 ASP.NET Core 原生状态码与 ProblemDetails,不做双重包装。
/// Code 是机器可读的分支码(可空,缺省 null):少数「前端须按状态分派而非中文文案子串」的
/// 交互(两步验证票据/绑定会话失效)经它下发;null 恒省略,既有端点响应形状零变化。
/// </summary>
public sealed record ApiResponse<T>(bool Success, T? Data, string? Message,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Code = null)
{
    public static ApiResponse<T> Ok(T data, string? message = null) => new(true, data, message);

    public static ApiResponse<T> Fail(string message, string? code = null) => new(false, default, message, code);
}

/// <summary>无载荷响应(操作类接口用)。Code 口径同 <see cref="ApiResponse{T}"/>。</summary>
public sealed record ApiResult(bool Success, string? Message,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Code = null)
{
    public static ApiResult Ok(string? message = null) => new(true, message);

    public static ApiResult Fail(string message, string? code = null) => new(false, message, code);
}
