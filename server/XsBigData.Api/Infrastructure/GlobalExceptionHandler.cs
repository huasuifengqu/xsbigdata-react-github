using System.Diagnostics;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 全局异常兜底(安全审查补充报告 B2 / TODO.md:50)。
///
/// 此前 <c>Program.cs</c> 管线无任何异常处理中间件,未捕获异常的行为完全取决于环境:
///   - Development(<c>launchSettings.json</c> 固定为 Development,<c>dotnet run</c> 会读它):
///     自动挂 DeveloperExceptionPage,回传完整堆栈与 SQL —— README:51 的"生产构建步骤"恰是
///     <c>dotnet run</c>,等于生产环境也在漏堆栈;
///   - Production:裸 500,无任何说明,前端只能显示"请求失败(500)"。
///
/// 本处理器让 Production 侧有确定行为:统一回 <see cref="ProblemDetails"/>,
/// 已知异常类型给业务可读的标题(<see cref="DbUpdateException"/> 即 TODO.md:50 提的 FK 冲突裸 500)。
/// Development 仍保留 DeveloperExceptionPage(WebApplication 会把它插在本中间件之前),便于本地排障。
///
/// 细节:响应里只给标题与 traceId,**不含异常消息/堆栈/SQL**——异常文本可能携带连接串片段、
/// 表结构与约束名,直接回传即是信息泄露。
/// </summary>
public sealed class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception exception, CancellationToken ct)
    {
        logger.LogError(exception, "未处理异常 {Method} {Path}", http.Request.Method, http.Request.Path);

        // 响应已开始写出,状态码无法再改;让框架按原路径终止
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

            // 任务取消属客户端断开/停机,不是故障,交给框架按 499 语义静默终止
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
