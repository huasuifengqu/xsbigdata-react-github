using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using XsBigData.Api.Bootstrap;
using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>
/// 启动期配置防呆单元测试(安全审查 H-1/L-1,2026-10-07):bootstrap 口令的公开示例值拦截
/// (DbSeeder.EnsureNotSamplePassword)与 AllowedHosts 模板占位符拦截
/// (ServiceRegistration.EnsureAllowedHostsUsable)。两处防呆都是纯函数判定,internal 直读
/// (同 AltchaGuard 先例,InternalsVisibleTo 已授予测试工程),不拉起整宿主;防呆在
/// SeedAsync/装配段的真实接线由 AuthFlowIntegrationTests 的占位符 fail-fast 集成用例钉死。
/// </summary>
public class BootstrapConfigGuardTests
{
    // ---- H-1:bootstrap 口令防呆 ----

    [Theory]
    [InlineData("REPLACE_ME_StrongPassword_15chars+")] // 生产模板占位符(2026-10-07 起的形态)
    [InlineData("__REPLACE_ME_BOOTSTRAP_PASSWORD__")]  // 旧占位符形态(存量已复制的模板)
    [InlineData("Harvest#Example2026")]                // 旧模板示例值字面量
    [InlineData("Harvest#Xishan2026")]                 // 旧测试夹具值字面量
    [InlineData("harvest#MyOwnStrong15!")]             // 同族前缀小写变体(大小写不敏感)
    [InlineData("HARVEST#MyOwnStrong15!")]             // 同族前缀大写变体
    public void 已公开的示例口令_启动即拒绝(string sample)
    {
        // Arrange + Act
        var ex = Record.Exception(() => DbSeeder.EnsureNotSamplePassword(sample));

        // Assert
        var invalid = Assert.IsType<InvalidOperationException>(ex);
        Assert.Contains("示例口令", invalid.Message);
        Assert.Contains("占位符", invalid.Message); // 与既有占位符 fail-fast 集成断言同源口径
    }

    [Theory]
    [InlineData("Windsor$Mill2026x")]   // 现行测试夹具口令
    [InlineData("Glacier#Watch2027z")]  // 自拟强口令
    [InlineData("Meadow#Harvest2027q")] // 仅中段含 harvest(非前缀)不在拒绝面——前缀语义在此钉死
    public void 合法自拟口令_放行(string candidate)
    {
        // Arrange + Act + Assert(不抛即放行)
        DbSeeder.EnsureNotSamplePassword(candidate);
    }

    [Fact]
    public void 未配置bootstrap口令_防呆放行()
    {
        // Arrange + Act + Assert(null 走"无密码 admin + 首设"工作流,生产另有 H-7 fail-fast 兜底)
        DbSeeder.EnsureNotSamplePassword(null);
    }

    // ---- L-1:AllowedHosts 防呆 ----

    [Theory]
    [InlineData(null)]
    [InlineData("*")]
    public void 生产AllowedHosts缺失或通配_启动即拒绝(string? allowedHosts)
    {
        // Arrange + Act
        var ex = Record.Exception(() => ServiceRegistration.EnsureAllowedHostsUsable(
            allowedHosts, isContractGen: false, isDevelopment: false));

        // Assert
        var invalid = Assert.IsType<InvalidOperationException>(ex);
        Assert.Contains("未显式配置", invalid.Message);
    }

    [Theory]
    [InlineData("请填写实际访问主机名或IP;分号分隔")] // 生产模板的中文占位符原样
    [InlineData("localhost;示例")]                   // 真实清单里混入中文占位段
    public void 生产AllowedHosts含非ASCII占位符_启动即拒绝(string allowedHosts)
    {
        // Arrange + Act
        var ex = Record.Exception(() => ServiceRegistration.EnsureAllowedHostsUsable(
            allowedHosts, isContractGen: false, isDevelopment: false));

        // Assert
        var invalid = Assert.IsType<InvalidOperationException>(ex);
        Assert.Contains("占位符", invalid.Message);
        Assert.Contains("拒答", invalid.Message);
    }

    [Theory]
    [InlineData("localhost;127.0.0.1;192.168.1.10")]
    [InlineData("screen.xishan-agri.example.com")]
    public void 生产AllowedHosts真实主机名清单_放行(string allowedHosts)
    {
        // Arrange + Act + Assert(不抛即放行)
        ServiceRegistration.EnsureAllowedHostsUsable(allowedHosts, isContractGen: false, isDevelopment: false);
    }

    [Fact]
    public void 契约生成模式与开发环境_豁免AllowedHosts防呆()
    {
        // Arrange + Act + Assert(两豁免口径下,通配/缺失/中文占位值均不拦)
        ServiceRegistration.EnsureAllowedHostsUsable("*", isContractGen: true, isDevelopment: false);
        ServiceRegistration.EnsureAllowedHostsUsable(null, isContractGen: false, isDevelopment: true);
        ServiceRegistration.EnsureAllowedHostsUsable("请填写实际访问主机名或IP", isContractGen: true, isDevelopment: true);
    }

    // ---- ALTCHA 主密钥最小长度(2026-11 评审) ----

    [Theory]
    [InlineData(null)]
    [InlineData(" ")]
    public void ALTCHA未配置或空白_进程内随机生成(string? configured)
    {
        // Arrange + Act
        var key = ServiceRegistration.ResolveAltchaHmacKey(configured);

        // Assert:64 位十六进制随机串,重启即换(单实例语义)
        Assert.Equal(64, key.Length);
        Assert.DoesNotContain(" ", key);
    }

    [Theory]
    [InlineData("x")]                                    // 1 字符密钥(评审点名的最坏形态)
    [InlineData("0123456789abcdef0123456789abcde")]     // 31 字符,差 1 位
    public void ALTCHA主密钥过短_启动即拒绝(string configured)
    {
        // Arrange + Act
        var ex = Record.Exception(() => ServiceRegistration.ResolveAltchaHmacKey(configured));

        // Assert
        var invalid = Assert.IsType<InvalidOperationException>(ex);
        Assert.Contains("至少 32", invalid.Message);
    }

    [Fact]
    public void ALTCHA主密钥达到最小长度_原样采纳()
    {
        // Arrange
        const string key = "0123456789abcdef0123456789abcdef"; // 32 字符

        // Act + Assert
        Assert.Equal(key, ServiceRegistration.ResolveAltchaHmacKey(key));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    public void 分区密钥缺省关闭机器入口(string? key) =>
        Assert.Null(ServiceRegistration.ResolvePartitionApiKey(key));

    [Fact]
    public void 分区密钥最少32字符()
    {
        var key = new string('x', 32);
        Assert.Throws<InvalidOperationException>(() => ServiceRegistration.ResolvePartitionApiKey(key[..31]));
        Assert.Equal(key, ServiceRegistration.ResolvePartitionApiKey(key));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void 证书相对路径按内容根解析并要求私钥(bool absolutePath)
    {
        var root = Directory.CreateTempSubdirectory("xs-dp-");
        try
        {
            using var rsa = RSA.Create(2048);
            var request = new CertificateRequest("CN=xs-test", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            using var full = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(1));
            using var publicOnly = X509CertificateLoader.LoadCertificate(full.Export(X509ContentType.Cert));
            var certificatePath = Path.Combine(root.FullName, "cert.pfx");
            var publicPath = Path.Combine(root.FullName, "public.pfx");
            File.WriteAllBytes(certificatePath, full.Export(X509ContentType.Pfx));
            File.WriteAllBytes(publicPath, publicOnly.Export(X509ContentType.Pfx));
            var configured = absolutePath ? certificatePath : "cert.pfx";

            using var loaded = ServiceRegistration.LoadDataProtectionCertificate(configured, root.FullName, null);
            Assert.True(loaded.HasPrivateKey);
            Assert.Equal(full.Thumbprint, loaded.Thumbprint);
            var error = Assert.Throws<InvalidOperationException>(() =>
                ServiceRegistration.LoadDataProtectionCertificate("public.pfx", root.FullName, null));
            Assert.Contains(publicPath, error.Message);
        }
        finally
        {
            root.Delete(recursive: true);
        }
    }
}
