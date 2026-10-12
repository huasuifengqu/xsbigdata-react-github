using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;

namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 自动验证 400 的文案中文化(门户公网高频表单的体验收口)。
///
/// 背景:.NET 10 <c>AddValidation()</c>(record + DataAnnotations 自动 400)产出的
/// <see cref="HttpValidationProblemDetails"/> 携带框架英文默认消息——title 恒为
/// "One or more validation errors occurred.",errors 值形如
/// "The Title field is required."。项目未接 IStringLocalizer 资源本地化
/// (见 aspnetcore 源码 ValidatableInfo.ResolveAttributeErrorMessage:无
/// IStringLocalizerFactory 时直接回退 attribute 默认消息),故在
/// <see cref="Microsoft.AspNetCore.Mvc.ProblemDetailsOptions.CustomizeProblemDetails"/>
/// 单点后处理:验证过滤器产出 400 时经 IProblemDetailsService 写响应
/// (ValidationEndpointFilterFactory),DefaultProblemDetailsWriter 在序列化**前**回调本类,
/// title 与 errors 值改写为中文化文案,无需缓冲/重写响应体。
///
/// 维护口径:映射按"仓内实际用到的注解种类"收口(Required/MinLength/MaxLength/Range/
/// EmailAddress/RegularExpression),采用正则匹配英文默认模板并携带字段名/边界值重排中文;
/// **新增验证注解种类时须在此补映射**,未命中的消息原样透传——端点里显式写了中文
/// ErrorMessage 的(如 PortalRegistration 的手机号正则)本就不进英文模板,自动透传不受影响。
/// </summary>
public static partial class ValidationMessages
{
    /// <summary>验证 400 的统一中文标题(替代框架默认 "One or more validation errors occurred.")。</summary>
    public const string Title = "参数校验失败";

    /// <summary>把 HttpValidationProblemDetails 的标题与错误消息就地改写为中文(未命中映射的值透传)。</summary>
    public static void Customize(ProblemDetailsContext context)
    {
        if (context.ProblemDetails is not HttpValidationProblemDetails problem)
        {
            return;
        }

        problem.Title = Title;
        foreach (var key in problem.Errors.Keys.ToArray())
        {
            var values = problem.Errors[key];
            if (values.Length == 0)
            {
                continue;
            }

            problem.Errors[key] = [.. values.Select(Translate)];
        }
    }

    /// <summary>单条错误消息的英文默认模板 → 中文映射;未命中原样返回(自定义中文消息不受影响)。</summary>
    public static string Translate(string message)
    {
        foreach (var rule in Rules)
        {
            var match = rule.Pattern.Match(message);
            if (match.Success)
            {
                return rule.Render(match);
            }
        }

        return message;
    }

    private static readonly (Regex Pattern, Func<Match, string> Render)[] Rules =
    [
        // [Required]:"The MobilePhone field is required."
        (RequiredPattern(), m => $"「{Field(m)}」不能为空"),
        // [MaxLength]:"The field Bio must be a string or array type with a maximum length of '1024'."
        (MaxLengthPattern(), m => $"「{Field(m)}」长度不能超过 {m.Groups[2].Value} 个字符"),
        // [MinLength]:"The field Title must be a string or array type with a minimum length of '5'."
        (MinLengthPattern(), m => $"「{Field(m)}」长度不能少于 {m.Groups[2].Value} 个字符"),
        // [Range]:"The field ModelId must be between 1 and 2147483647."
        // 上限为 int.MaxValue(本仓 [Range(1, int.MaxValue)] 的常见形)时改述为下限约束,避免空洞大数
        (RangePattern(), m => m.Groups[3].Value == int.MaxValue.ToString()
            ? $"「{Field(m)}」必须大于等于 {m.Groups[2].Value}"
            : $"「{Field(m)}」必须在 {m.Groups[2].Value} 到 {m.Groups[3].Value} 之间"),
        // [EmailAddress]:"The Email field is not a valid e-mail address."
        (EmailAddressPattern(), m => $"「{Field(m)}」不是有效的邮箱地址"),
        // [RegularExpression]:"The field X must match the regular expression '…'."——
        // 不回显正则本身(对用户是噪音;仓内正则注解均已显式写中文 ErrorMessage,此条为兜底)
        (RegularExpressionPattern(), m => $"「{Field(m)}」格式不正确"),
    ];

    // 模板词序:Required/EmailAddress 用 "{name} field",其余用 "field {name}"(框架资源原文如此,分别匹配)
    [GeneratedRegex("^The (.+) field is required\\.$")]
    private static partial Regex RequiredPattern();

    [GeneratedRegex("^The field (.+) must be a string or array type with a maximum length of '(.+)'\\.$")]
    private static partial Regex MaxLengthPattern();

    [GeneratedRegex("^The field (.+) must be a string or array type with a minimum length of '(.+)'\\.$")]
    private static partial Regex MinLengthPattern();

    [GeneratedRegex("^The field (.+) must be between (.+) and (.+)\\.$")]
    private static partial Regex RangePattern();

    [GeneratedRegex("^The (.+) field is not a valid e-mail address\\.$")]
    private static partial Regex EmailAddressPattern();

    [GeneratedRegex("^The field (.+) must match the regular expression '(.+)'\\.$")]
    private static partial Regex RegularExpressionPattern();

    private static string Field(Match m) => m.Groups[1].Value;
}
