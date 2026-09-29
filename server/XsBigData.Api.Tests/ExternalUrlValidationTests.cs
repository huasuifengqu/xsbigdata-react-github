using Xunit;
using XsBigData.Api.Features.Settings;

namespace XsBigData.Api.Tests;

/// <summary>
/// 外部服务地址校验(安全审查 M-5,2026-09-10):私网/保留地址阻断——
/// 防持 systemSetting:manage 者把上游指向云元数据端点/本机服务做内网探测。
/// </summary>
public class ExternalUrlValidationTests
{
    [Theory]
    [InlineData("http://169.254.169.254/latest/meta-data")]   // 云元数据端点
    [InlineData("http://127.0.0.1:6379")]                     // 本机 Redis
    [InlineData("http://10.1.2.3/")]
    [InlineData("http://172.16.0.1/")]
    [InlineData("http://172.31.255.255/")]
    [InlineData("http://192.168.1.1/")]
    [InlineData("http://100.64.0.1/")]                        // CGNAT
    [InlineData("http://0.0.0.0/")]
    [InlineData("http://localhost:8080/")]
    [InlineData("http://metadata.localhost/")]
    [InlineData("http://[::1]/")]
    [InlineData("http://[fe80::1]/")]                         // v6 链路本地
    [InlineData("http://[fc00::1]/")]                         // v6 ULA
    [InlineData("http://[::ffff:10.0.0.1]/")]                 // v4-mapped v6
    public void 私网保留地址_拒绝(string url)
    {
        Assert.NotNull(SettingEndpoints.ValidateExternalUrl(url));
    }

    [Theory]
    [InlineData("http://api.weather.cn/v1")]
    [InlineData("https://open.example.com:8443/path")]
    [InlineData("http://172.32.0.1/")]                        // 172.16/12 之外(172.32 起为公网)
    [InlineData("http://100.128.0.1/")]                       // CGNAT 之外(100.64/10 止于 100.127)
    [InlineData("https://192.169.1.1/")]                      // 192.168 只拦 .168
    public void 公网地址_通过(string url)
    {
        Assert.Null(SettingEndpoints.ValidateExternalUrl(url));
    }

    [Fact]
    public void 未配置与格式非法_维持原口径()
    {
        Assert.Null(SettingEndpoints.ValidateExternalUrl(null));
        Assert.NotNull(SettingEndpoints.ValidateExternalUrl("ftp://x.example"));
        Assert.NotNull(SettingEndpoints.ValidateExternalUrl("不是地址"));
    }
}
