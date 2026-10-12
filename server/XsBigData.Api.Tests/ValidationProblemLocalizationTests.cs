using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 自动验证 400 中文化·集成腿(文案修复批次 #8,2026-10-13):经真实管线(门户注册的
/// DataAnnotations 自动 400 → HttpValidationProblemDetails → ProblemDetailsService →
/// CustomizeProblemDetails 改写)断言 title/errors 已是中文。映射规则逐条钉死见
/// ValidationMessageTemplateTests(纯函数,不入容器集合)。
/// </summary>
[Collection(ServerFixture.CollectionName)]
public class ValidationProblemLocalizationTests(ServerFixture fixture)
{
    // ============ 集成:真实管线产出 ============

    [Fact]
    public async Task 自动验证400_标题与错误消息中文化()
    {
        // 缺必填 + 超长,一次请求同时触发 MinLength/MaxLength/EmailAddress 三类模板
        var client = fixture.Factory.CreateClient();
        var res = await client.PostAsJsonAsync("/api/portal/auth/register", new
        {
            loginName = "x",                       // MinLength(2) 不满足
            password = "x",
            altcha = "x",
            mobilePhone = "13801380000",
            email = "not-an-email",                // EmailAddress 不通过
            bio = new string('长', 2000),          // MaxLength(1024) 不满足
        });

        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Equal("application/problem+json", res.Content.Headers.ContentType?.MediaType);

        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        Assert.Equal("参数校验失败", root.GetProperty("title").GetString());

        var messages = root.GetProperty("errors").EnumerateObject()
            .SelectMany(e => e.Value.EnumerateArray())
            .Select(m => m.GetString() ?? string.Empty)
            .ToList();

        // 全量无英文默认模板残留
        Assert.DoesNotContain(messages, m => m.StartsWith("The ", StringComparison.Ordinal));
        // 各类模板映射到位(字段名保留原文,便于定位)
        Assert.Contains(messages, m => m.StartsWith("「LoginName」", StringComparison.Ordinal)
            && m.Contains("长度不能少于", StringComparison.Ordinal));
        Assert.Contains(messages, m => m.StartsWith("「Email」", StringComparison.Ordinal)
            && m.Contains("不是有效的邮箱地址", StringComparison.Ordinal));
        Assert.Contains(messages, m => m.Contains("长度不能超过 1024 个字符", StringComparison.Ordinal));

        // 缺字段场景:Required 映射(单独一发,保证只触发 Required)
        var missing = await client.PostAsJsonAsync("/api/portal/auth/register", new { });
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode);
        using var missingDoc = JsonDocument.Parse(await missing.Content.ReadAsStringAsync());
        var missingMessages = missingDoc.RootElement.GetProperty("errors").EnumerateObject()
            .SelectMany(e => e.Value.EnumerateArray())
            .Select(m => m.GetString() ?? string.Empty)
            .ToList();
        Assert.Contains(missingMessages, m => m == "「MobilePhone」不能为空");
    }
}

/// <summary>验证消息映射的纯函数腿:英文默认模板逐条钉死 + "未命中透传"口径
/// (显式中文 ErrorMessage 与未收录模板都不得被误改;维护口径见 ValidationMessages)。</summary>
public class ValidationMessageTemplateTests
{
    [Theory]
    [InlineData("The Title field is required.", "「Title」不能为空")]
    [InlineData("The field Title must be a string or array type with a minimum length of '5'.",
        "「Title」长度不能少于 5 个字符")]
    [InlineData("The field Bio must be a string or array type with a maximum length of '1024'.",
        "「Bio」长度不能超过 1024 个字符")]
    [InlineData("The field ModelId must be between 1 and 2147483647.", "「ModelId」必须大于等于 1")]
    [InlineData("The field ChannelCount must be between 0 and 65535.", "「ChannelCount」必须在 0 到 65535 之间")]
    [InlineData("The Email field is not a valid e-mail address.", "「Email」不是有效的邮箱地址")]
    [InlineData("The field Name must match the regular expression '^1[3-9]\\d{9}$'.", "「Name」格式不正确")]
    public void 英文默认模板_映射为中文(string english, string expected)
    {
        Assert.Equal(expected, ValidationMessages.Translate(english));
    }

    [Theory]
    [InlineData("手机号格式不正确")]                              // 显式中文 ErrorMessage:不命中映射,原样透传
    [InlineData("Some unknown english message")]                  // 未收录的英文:原样透传(新增注解时补映射)
    [InlineData("")]
    public void 未命中映射_原样透传(string message)
    {
        Assert.Equal(message, ValidationMessages.Translate(message));
    }
}
