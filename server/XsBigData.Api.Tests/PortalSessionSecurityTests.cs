using System.Security.Claims;
using Xunit;
using XsBigData.Api.Domain.Portal;
using XsBigData.Api.Features.Portal;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>门户 Cookie 安全戳与会话吊销测试。</summary>
public class PortalSessionSecurityTests
{
    [Fact]
    public void 门户票据包含用户标识类型和安全戳()
    {
        var user = ApprovedUser("stamp-a");

        var principal = PortalAuthEndpoints.BuildPrincipal(user);

        Assert.Equal("42", principal.FindFirstValue(ClaimTypes.NameIdentifier));
        Assert.Equal("portal-user", principal.FindFirstValue(ClaimTypes.Name));
        Assert.Equal(((int)PortalUserLevel.Expert).ToString(),
            principal.FindFirstValue(PortalAuth.LevelClaimType));
        Assert.Equal("stamp-a", AuthSession.StampOf(principal));
    }

    [Fact]
    public void 安全戳一致且账号已审核时会话有效()
    {
        var user = ApprovedUser("stamp-a");

        Assert.False(PortalSessionValidator.IsRevoked(user, PrincipalWithStamp("stamp-a")));
    }

    [Fact]
    public void 安全戳不一致时吊销旧会话()
    {
        var user = ApprovedUser("stamp-new");

        Assert.True(PortalSessionValidator.IsRevoked(user, PrincipalWithStamp("stamp-old")));
    }

    [Fact]
    public void 旧票据缺少安全戳时吊销会话()
    {
        var user = ApprovedUser("stamp-new");

        Assert.True(PortalSessionValidator.IsRevoked(user, new ClaimsPrincipal(new ClaimsIdentity(PortalAuth.SchemeName))));
    }

    [Fact]
    public void 账号不存在时吊销会话()
    {
        Assert.True(PortalSessionValidator.IsRevoked(null, PrincipalWithStamp("stamp-a")));
    }

    [Theory]
    [InlineData(PortalUserStatus.Pending)]
    [InlineData(PortalUserStatus.Rejected)]
    public void 非审核通过账号吊销会话(PortalUserStatus status)
    {
        var user = ApprovedUser("stamp-a");
        user.Status = status;

        Assert.True(PortalSessionValidator.IsRevoked(user, PrincipalWithStamp("stamp-a")));
    }

    private static PortalUser ApprovedUser(string stamp) => new()
    {
        Id = 42,
        LoginName = "portal-user",
        PasswordHash = "hash",
        SecurityStamp = stamp,
        Level = PortalUserLevel.Expert,
        Status = PortalUserStatus.Approved,
    };

    private static ClaimsPrincipal PrincipalWithStamp(string stamp)
    {
        var identity = new ClaimsIdentity(PortalAuth.SchemeName);
        AuthSession.AddStampClaim(identity, stamp);
        return new ClaimsPrincipal(identity);
    }
}
