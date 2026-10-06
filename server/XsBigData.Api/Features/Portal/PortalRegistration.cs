using System.ComponentModel.DataAnnotations;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Features.Portal;

/// <summary>
/// 注册请求(字段清单沿老门户注册表单;头像 photos 随统一附件批补)。
/// 证件类型/证件号不采集(个人信息最小化,2026-09-09);实体列保留用于展示存量老数据。
/// </summary>
public sealed record PortalRegisterRequest(
    [property: Required, MinLength(2), MaxLength(64)] string LoginName = null!,
    [property: Required, MaxLength(128)] string Password = null!,
    [property: Required, MaxLength(4096)] string Altcha = null!,
    [property: Required, RegularExpression(@"^1[3-9]\d{9}$", ErrorMessage = "手机号格式不正确")] string MobilePhone = null!,
    [property: Required] PortalUserLevel Level = PortalUserLevel.Personal,
    [property: MaxLength(50)] string? CustomerName = null,
    [property: MaxLength(100), EmailAddress] string? Email = null,
    [property: MaxLength(100)] string? CompanyName = null,
    [property: MaxLength(50)] string? CompanyTaxNo = null,
    [property: MaxLength(1024)] string? Bio = null);

/// <summary>注册业务规则(纯函数,单测覆盖;DataAnnotations 形状校验由 .NET 10 AddValidation 自动 400)。</summary>
public static class PortalRegistration
{
    /// <summary>
    /// 返回 null = 通过;否则为可操作的错误文案。
    /// loginName 参与「密码不得包含登录账号」比对(<3 位跳过);customTokens 为管理员自定义
    /// 违禁词,由调用方(RegisterAsync)在 ALTCHA 验证后实时读库传入——纯函数本体不做 IO。
    /// </summary>
    public static string? Check(PortalRegisterRequest req, string loginName, IReadOnlyCollection<string>? customTokens = null)
    {
        if (PasswordPolicy.ValidateForAccount(loginName, req.Password, null, customTokens) is { } policyError)
        {
            return policyError;
        }

        // 2026-09-28 攻击面审查 A1:注册只收个人/企业两种自选类型。专家是可读取全站
        // 咨询线程并回复的特权身份,唯一授予口在管理端审核动作(ReviewUser 的 GrantExpert)——
        // 此前 Level 客户端自选,人工审核通过一次即越权
        if (req.Level is not (PortalUserLevel.Personal or PortalUserLevel.Enterprise))
        {
            return "用户类型无效,请选择个人用户或企业用户";
        }

        if (req.Level == PortalUserLevel.Enterprise
            && (string.IsNullOrWhiteSpace(req.CompanyName) || string.IsNullOrWhiteSpace(req.CompanyTaxNo)))
        {
            return "企业用户必须填写公司名称与公司税号";
        }

        return null;
    }
}
