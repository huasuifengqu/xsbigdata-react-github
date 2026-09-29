using Xunit;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Features.Portal;

namespace XsBigData.Api.Tests;

/// <summary>门户注册业务规则(纯函数;DataAnnotations 形状校验由框架负责,不在单测覆盖面)。</summary>
public class PortalRegistrationTests
{
    private static PortalRegisterRequest Personal() => new()
    {
        LoginName = "portaluser",
        Password = "Abcdef1234",
        CaptchaId = "captcha-id",
        CaptchaCode = "AB12",
        MobilePhone = "13801380000",
        Level = PortalUserLevel.Personal,
    };

    [Fact]
    public void 个人注册_信息齐全_通过()
    {
        Assert.Null(PortalRegistration.Check(Personal()));
    }

    [Fact]
    public void 企业注册_缺公司名或税号_拒绝()
    {
        var noName = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Abcdef1234",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
        });
        Assert.NotNull(noName);

        var noTax = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Abcdef1234",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
            CompanyName = "锡山某农业公司",
        });
        Assert.NotNull(noTax);
    }

    [Fact]
    public void 企业注册_公司信息齐全_通过()
    {
        var verdict = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Abcdef1234",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
            CompanyName = "锡山某农业公司",
            CompanyTaxNo = "91320205MA1XXXXX0X",
        });
        Assert.Null(verdict);
    }

    [Fact]
    public void 密码不满足字母数字组合策略_拒绝()
    {
        var pureDigits = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "12345678",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        });
        Assert.NotNull(pureDigits);

        var tooShort = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Ab1",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        });
        Assert.NotNull(tooShort);
    }

    [Fact]
    public void 专家类型注册_被白名单拒绝()
    {
        // 2026-09-28 攻击面审查 A1:专家是可读全站咨询线程的特权身份,唯一授予口在
        // 管理端审核动作(GrantExpert),注册自选 Expert 必须被拒
        var verdict = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Abcdef1234",
            CaptchaId = "captcha-id",
            CaptchaCode = "AB12",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Expert,
        });
        Assert.NotNull(verdict);
        Assert.Contains("用户类型无效", verdict);
    }
}
