using System.Text;
using Microsoft.AspNetCore.Http;
using Xunit;

using XsBigData.Api.Infrastructure;

namespace XsBigData.Api.Tests;

/// <summary>
/// 请求体指纹的认领口径(不经 HTTP,直调闸里的静态判据):只认领"声明为 JSON、
/// 长度已知且不超过上限"的体,其余一律 null——multipart 取指纹要把整段附件字节缓冲下来
/// (代价正压在附件上传这条最热最慢的路径上),分块传输判不了大小就无从决定要不要缓冲,
/// 超限体不该为一条判据付缓冲。null 在判据里是"证据不足"而不是"冲突",认领面收窄不会误拒。
/// 认领时必须把流转回 0:端点的模型绑定随后要读同一份体,读完不回卷就是发起即 500。
/// </summary>
public sealed class IdempotencyBodyFingerprintTests
{
    private const string JsonPayload = """{"purpose":"管线回归-指纹","amount":1}""";

    /// <summary>上面那份 UTF-8 载荷的 SHA-256(独立算出的期望值,不用实现自己的算法当 oracle)</summary>
    private const string JsonPayloadDigest = "681ac67f625b7e0a2a34f132466596e8fd944a6eac368bf31ef817d5bc2118d3";

    private static DefaultHttpContext JsonRequest(string body)
    {
        var http = new DefaultHttpContext();
        var bytes = Encoding.UTF8.GetBytes(body);
        http.Request.ContentType = "application/json;charset=utf-8";
        http.Request.ContentLength = bytes.LongLength;
        http.Request.Body = new MemoryStream(bytes);
        return http;
    }

    [Fact]
    public async Task Json_体被摘要且回卷供模型绑定复读()
    {
        var http = JsonRequest(JsonPayload);
        var fingerprint = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(http.Request, default);

        Assert.Equal(JsonPayloadDigest, fingerprint);
        // 形态与库列同源:SHA-256 十六进制小写恒长 64
        Assert.Equal(64, fingerprint!.Length);
        Assert.Equal(fingerprint.ToLowerInvariant(), fingerprint);

        // 回卷:指纹读过一遍之后,端点的模型绑定必须还能从头读到同一份体
        Assert.Equal(0, http.Request.Body.Position);
        using var reader = new StreamReader(http.Request.Body, Encoding.UTF8, leaveOpen: true);
        Assert.Equal(JsonPayload, await reader.ReadToEndAsync());
    }

    [Fact]
    public async Task 同体摘要一致_异体摘要不同()
    {
        var a = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(JsonRequest(JsonPayload).Request, default);
        var b = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(JsonRequest(JsonPayload).Request, default);
        var c = await IdempotencyKeyGate.ComputeBodyFingerprintAsync(
            JsonRequest("""{"purpose":"管线回归-换体","amount":2}""").Request, default);

        Assert.Equal(a, b);
        Assert.NotEqual(a, c);
    }

    [Fact]
    public async Task Multipart_与分块与超限体不认领()
    {
        var multipart = new DefaultHttpContext();
        multipart.Request.ContentType = "multipart/form-data; boundary=---x";
        multipart.Request.ContentLength = 128;
        Assert.Null(await IdempotencyKeyGate.ComputeBodyFingerprintAsync(multipart.Request, default));

        var chunked = new DefaultHttpContext();
        chunked.Request.ContentType = "application/json";
        chunked.Request.Headers.TransferEncoding = "chunked";
        Assert.Null(await IdempotencyKeyGate.ComputeBodyFingerprintAsync(chunked.Request, default));

        var oversize = new DefaultHttpContext();
        oversize.Request.ContentType = "application/json";
        oversize.Request.ContentLength = IdempotencyKeyGate.FingerprintMaxBodyBytes + 1;
        Assert.Null(await IdempotencyKeyGate.ComputeBodyFingerprintAsync(oversize.Request, default));
    }

    /// <summary>真实请求体是只进不退的推送流(Kestrel 与 TestServer 都不给 seek),
    /// 内存夹具里的 MemoryStream 骗过了这条:摘掉 CanSeek 才能验出指纹判据对真实流的正确性</summary>
    [Fact]
    public async Task 只进推送流也能完整摘要()
    {
        var http = new DefaultHttpContext();
        var bytes = Encoding.UTF8.GetBytes(JsonPayload);
        http.Request.ContentType = "application/json";
        http.Request.ContentLength = bytes.LongLength;
        http.Request.Body = new PushOnlyStream(new MemoryStream(bytes));

        Assert.Equal(JsonPayloadDigest,
            await IdempotencyKeyGate.ComputeBodyFingerprintAsync(http.Request, default));
        Assert.Equal(0, http.Request.Body.Position);
    }

    /// <summary>宿主把体交到手上时读位已在末尾(TestServer 就是这份形态——它先整段写进内存流再派发)。
    /// 回卷只做在包装层,包装层不会替底层倒带——EnableBuffering 的缓冲读必须从底层读到完整体</summary>
    [Fact]
    public async Task 读位在末尾的请求体仍完整摘要()
    {
        var http = new DefaultHttpContext();
        var bytes = Encoding.UTF8.GetBytes(JsonPayload);
        http.Request.ContentType = "application/json";
        http.Request.ContentLength = bytes.LongLength;
        var tail = new MemoryStream();
        tail.Write(bytes);
        tail.Position = tail.Length; // 模拟 TestServer:读位停在末尾
        http.Request.Body = tail;

        Assert.Equal(JsonPayloadDigest,
            await IdempotencyKeyGate.ComputeBodyFingerprintAsync(http.Request, default));
    }

    /// <summary>去掉 seek 能力的包装流(模拟 Kestrel 推送流语义)。</summary>
    private sealed class PushOnlyStream(Stream inner) : Stream
    {
        public override bool CanRead => inner.CanRead;
        public override bool CanSeek => false;
        public override bool CanWrite => inner.CanWrite;
        public override long Length => inner.Length;
        public override long Position { get => inner.Position; set => throw new NotSupportedException(); }
        public override void Flush() => inner.Flush();
        public override int Read(byte[] buffer, int offset, int count) => inner.Read(buffer, offset, count);
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => inner.SetLength(value);
        public override void Write(byte[] buffer, int offset, int count) => inner.Write(buffer, offset, count);
    }
}
