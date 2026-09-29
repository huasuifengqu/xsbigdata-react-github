namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 统一响应信封:业务失败用 Success=false + Message;
/// 框架级错误(401/403/验证 400)保持 ASP.NET Core 原生状态码与 ProblemDetails,不做双重包装。
/// </summary>
public sealed record ApiResponse<T>(bool Success, T? Data, string? Message)
{
    public static ApiResponse<T> Ok(T data, string? message = null) => new(true, data, message);

    public static ApiResponse<T> Fail(string message) => new(false, default, message);
}

/// <summary>无载荷响应(操作类接口用)。</summary>
public sealed record ApiResult(bool Success, string? Message)
{
    public static ApiResult Ok(string? message = null) => new(true, message);

    public static ApiResult Fail(string message) => new(false, message);
}
