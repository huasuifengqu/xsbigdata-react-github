using System.Security.Claims;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 当前登录用户读取(各端点此前各自复制一份,统一收敛到这里):
/// 审计日志的操作人 id/姓名,取自 Cookie 认证写入的 NameIdentifier/Name Claim。
/// C# 14 扩展属性(extension members):调用点从方法调用变为属性读取,与"读一个 claim 值"的语义一致。
/// </summary>
public static class CurrentUser
{
    extension(ClaimsPrincipal user)
    {
        /// <summary>当前用户 id;Claim 缺失或非数字时返回 0(后台任务等无请求上下文兜底)。</summary>
        public int CurrentUserId => int.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : 0;

        /// <summary>当前用户姓名;未登录返回空串。</summary>
        public string CurrentUserName => user.FindFirstValue(ClaimTypes.Name) ?? string.Empty;
    }
}
