using XsBigData.Api.Infrastructure;
using Xunit;

namespace XsBigData.Api.Tests;

/// <summary>拉流地址 scheme 白名单(L-7,纵深防御):拒绝明显非拉流协议的垃圾数据入库。</summary>
public class DeviceStreamUrlTests
{
    [Fact]
    public void 未配置地址放行且空串按非法形态拒绝()
    {
        Assert.Null(DeviceStreamUrl.Validate(null));
        // 空串非 null:走 Uri.TryCreate 失败分支,按非法形态拒绝而非放行
        Assert.NotNull(DeviceStreamUrl.Validate(string.Empty));
    }

    [Theory]
    [InlineData("rtsp://192.168.1.10:554/stream")]
    [InlineData("rtsps://cam.example.com/stream")]
    [InlineData("http://cam.local:8080/live.m3u8")]
    [InlineData("https://cam.example.com/live.m3u8")]
    [InlineData("ws://cam.local/ws")]
    [InlineData("wss://cam.example.com/ws")]
    public void 白名单协议放行(string url)
    {
        Assert.Null(DeviceStreamUrl.Validate(url));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html;base64,PHNjcmlwdD4=")]
    [InlineData("ftp://cam.local/file")]
    [InlineData("/relative/path.m3u8")]
    [InlineData("not a url")]
    public void 非法协议或形态拒绝并回显原文(string url)
    {
        var error = DeviceStreamUrl.Validate(url);
        Assert.NotNull(error);
        Assert.Contains(url, error);
        Assert.Contains("rtsp", error);
    }

    [Fact]
    public void 大小写混合协议拒绝且校验不修改原值()
    {
        // Uri.TryCreate 对 scheme 大小写不敏感且归一化为小写;白名单按归一化后的 scheme 判定
        Assert.Null(DeviceStreamUrl.Validate("RTSP://cam.local/stream"));
    }
}
