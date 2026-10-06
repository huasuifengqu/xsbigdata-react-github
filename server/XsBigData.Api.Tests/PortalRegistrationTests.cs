using Xunit;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 门户注册业务规则(纯函数;DataAnnotations 形状校验由框架负责,不在单测覆盖面)。
/// Check 签名(批次 2):loginName 参与包含比对,customTokens 由调用方实时读库传入,
/// 纯函数本体不做 IO——单测以 null 词表直调。
/// </summary>
public class PortalRegistrationTests
{
    /// <summary>合规基线样本(不在词表、不含登录名)。</summary>
    private const string Strong = "Harvest#Xishan2026";

    private static PortalRegisterRequest Personal() => new()
    {
        LoginName = "portaluser",
        Password = Strong,
        Altcha = "test-payload",
        MobilePhone = "13801380000",
        Level = PortalUserLevel.Personal,
    };

    private static string CheckMessage(PortalRegisterRequest req) =>
        PortalRegistration.Check(req, req.LoginName, null) ?? string.Empty;

    [Fact]
    public void 个人注册_信息齐全_通过()
    {
        Assert.Null(PortalRegistration.Check(Personal(), "portaluser", null));
    }

    [Fact]
    public void 企业注册_缺公司名或税号_拒绝()
    {
        var noName = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = Strong,
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
        }, "portaluser", null);
        Assert.NotNull(noName);

        var noTax = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = Strong,
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
            CompanyName = "锡山某农业公司",
        }, "portaluser", null);
        Assert.NotNull(noTax);
    }

    [Fact]
    public void 企业注册_公司信息齐全_通过()
    {
        var verdict = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = Strong,
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Enterprise,
            CompanyName = "锡山某农业公司",
            CompanyTaxNo = "91320205MA1XXXXX0X",
        }, "portaluser", null);
        Assert.Null(verdict);
    }

    [Fact]
    public void 密码不满足强度策略_拒绝()
    {
        // 纯数字过短(击穿 15 位四类)
        var pureDigits = CheckMessage(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "12345678",
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        });
        Assert.NotNull(pureDigits);

        var tooShort = CheckMessage(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = "Ab1",
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        });
        Assert.NotNull(tooShort);
    }

    [Fact]
    public void 密码包含登录账号_拒绝()
    {
        // 登录名与密码都不得含词表子串(校验顺序 IsValid→IsWeak→username):ploughman 无词表词
        var message = CheckMessage(new PortalRegisterRequest
        {
            LoginName = "ploughman",
            Password = "Harvest#Ploughman2026",
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        });
        Assert.Equal("密码不能包含登录账号", message);
    }

    [Fact]
    public void 自定义违禁词命中_拒绝()
    {
        PortalRegisterRequest Req() => new()
        {
            LoginName = "portaluser",
            Password = "Harvest#Lychee2026",
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Personal,
        };

        // 无词表时通过;配自定义违禁词后同一请求被拒(词表由调用方传入)
        Assert.Null(PortalRegistration.Check(Req(), "portaluser", null));
        Assert.Equal(PasswordDenyList.WeakMessage, PortalRegistration.Check(Req(), "portaluser", ["lychee"]));
    }

    [Fact]
    public void 专家类型注册_被白名单拒绝()
    {
        // 2026-09-28 攻击面审查 A1:专家是可读全站咨询线程的特权身份,唯一授予口在
        // 管理端审核动作(GrantExpert),注册自选 Expert 必须被拒
        var verdict = PortalRegistration.Check(new PortalRegisterRequest
        {
            LoginName = "portaluser",
            Password = Strong,
            Altcha = "test-payload",
            MobilePhone = "13801380000",
            Level = PortalUserLevel.Expert,
        }, "portaluser", null);
        Assert.NotNull(verdict);
        Assert.Contains("用户类型无效", verdict);
    }
}
