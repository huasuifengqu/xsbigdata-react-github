using Xunit;
using XsBigData.Api.Features.Settings;
using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// SettingEndpoints 内部纯函数直测(覆盖率批次 S3):代理响应体上限、空白归一、
/// 使用侧保留地址兜底断言(审查 B9 的最后一道防线,直写库绕过写入校验时的出站拦截)。
/// 审查修复 2026-10-07 Q-4:响应体限长读取已下沉 Infrastructure/HttpBodyReader,直测随迁。
/// </summary>
public class SettingEndpointsUnitTests
{
    [Fact]
    public void Normalize_空白归一为未配置_其余去首尾()
    {
        Assert.Null(SettingEndpoints.Normalize(null));
        Assert.Null(SettingEndpoints.Normalize(""));
        Assert.Null(SettingEndpoints.Normalize("   "));
        Assert.Equal("https://a.example.com", SettingEndpoints.Normalize("  https://a.example.com  "));
    }

    [Fact]
    public async Task 响应体封顶读取_小体积原样返回()
    {
        var payload = System.Text.Encoding.UTF8.GetBytes("{\"ok\":true}");
        using var body = new MemoryStream(payload);

        var read = await HttpBodyReader.ReadCappedBodyAsync(body, CancellationToken.None);

        Assert.Equal(payload, read);
    }

    [Fact]
    public async Task 响应体封顶读取_超上限抛出待上游转502()
    {
        // 8MB 上限 + 1MB 超额:流式读取逐块累计,超限即抛,不再整体进内存
        var oversized = new RepeatingStream(HttpBodyReader.MaxResponseBytes + 1024);

        var ex = await Assert.ThrowsAsync<InvalidOperationException>(() =>
            HttpBodyReader.ReadCappedBodyAsync(oversized, CancellationToken.None));
        Assert.Contains("字节上限", ex.Message);
    }

    [Fact]
    public void 使用侧保留地址兜底_私网抛出_公网与空值放行()
    {
        var reserved = Assert.Throws<InvalidOperationException>(
            () => SettingEndpoints.AssertNotReservedHost("http://192.168.10.20:9000/"));
        Assert.Contains("内网/保留地址", reserved.Message);

        Assert.Throws<InvalidOperationException>(
            () => SettingEndpoints.AssertNotReservedHost("http://[fc00::15]/"));

        // 公网/未配置路径不抛
        SettingEndpoints.AssertNotReservedHost("https://api.example.com/v1");
        SettingEndpoints.AssertNotReservedHost(null);
        SettingEndpoints.AssertNotReservedHost("  ");
        SettingEndpoints.AssertNotReservedHost("非绝对串不解析直接放行");
    }

    /// <summary>按块重复生成指定总长的只读流(避免一次性分配 9MB 字节数组)。</summary>
    private sealed class RepeatingStream(long total) : Stream
    {
        // CS9124:主构造参数被字段捕获后又直接在成员中使用——统一经只读字段消费,行为等价
        private readonly long _total = total;
        private long remaining = total;
        private static readonly byte[] Chunk = new byte[81920];

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length => _total;
        public override long Position { get => _total - remaining; set => throw new NotSupportedException(); }

        public override int Read(byte[] buffer, int offset, int count)
        {
            if (remaining <= 0)
            {
                return 0;
            }

            var take = (int)Math.Min(count, remaining);
            Array.Fill(buffer, (byte)'x', offset, take);
            remaining -= take;
            return take;
        }

        public override void Flush() { }
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();
    }
}
