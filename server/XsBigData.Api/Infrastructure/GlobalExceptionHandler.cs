using System.Diagnostics;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 记录交给此处理器的异常。响应尚未开始时返回 <see cref="ProblemDetails"/>，含状态、标题、请求路径和 traceId。
/// 已知数据约束冲突返回可读标题。响应不包含异常详情，可通过 traceId 关联日志。
/// </summary>
public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
    {
        logger.LogError(exception, "未处理异常 {Method} {Path}", http.Request.Method, http.Request.Path);

        // 响应已开始时标记异常已处理，保留已写出的状态和响应体。
        if (http.Response.HasStarted)
        {
            return true;
        }

        var (status, title) = exception switch
        {
            // 数据完整性问题:给可理解的提示,而非"服务器内部错误"。
            // S-12:按 SqlState 细分唯一键/外键/非空冲突,前端弹出的 title 直接可操作;
            // 仍不回传约束名/列名等原始细节(可能暴露表结构与内部命名),
            // 字段级精确定位由端点的业务预检负责(如台账查重已在保存前返回具体字段提示)
            DbUpdateException when exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation }
                => (StatusCodes.Status409Conflict, "数据保存失败:编号或名称已存在,请修改后重试"),

            DbUpdateException when exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation }
                => (StatusCodes.Status409Conflict, "数据保存失败:关联数据不存在或仍被其他数据引用"),

            DbUpdateException when exception.InnerException is PostgresException { SqlState: PostgresErrorCodes.NotNullViolation }
                => (StatusCodes.Status409Conflict, "数据保存失败:存在未填写的必填字段"),

            // 其余数据更新异常(并发冲突、约束缺失等)维持通用 409 文案
            DbUpdateException => (StatusCodes.Status409Conflict, "数据保存失败:可能存在重复编号或仍被引用的关联数据"),

            // 取消异常进入本处理器时，映射为 499。
            OperationCanceledException => (StatusCodes.Status499ClientClosedRequest, "请求已取消"),

            _ => (StatusCodes.Status500InternalServerError, "服务器内部错误"),
        };

        var problem = new ProblemDetails
        {
            Status = status,
            Title = title,
            Instance = http.Request.Path,
        };
        problem.Extensions["traceId"] = Activity.Current?.Id ?? http.TraceIdentifier;

        http.Response.StatusCode = status;
        await http.Response.WriteAsJsonAsync(problem, ct);
        return true;
    }
}
