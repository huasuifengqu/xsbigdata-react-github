using System.Reflection;
using Microsoft.OpenApi;

namespace XsBigData.Api.Bootstrap;

/// <summary>
/// 契约生成模式(环境变量 <c>XS_CONTRACT_GEN=1</c>)下手工运行的文档产出:
/// 解析 AddOpenApi 为构建期 dotnet-getdocument 注册的文档装配服务(与 <c>/openapi/v1.json</c>
/// 端点、构建期生成同源),把 v1 文档序列化成 JSON 落盘后进程退出。
/// 构建期生成(MSBuild GenerateOpenApiDocuments)不经过这里:那条路由拉起进程的
/// dotnet-getdocument 自己解析文档服务写文件;本入口服务"手工跑一次看形状"(R1 前置清单的
/// 信封/序列化口径核对就靠它)。
/// </summary>
internal static class OpenApiContractGeneration
{
    /// <summary>文档名:与 Program.cs 的 AddOpenApi("v1") 和开发期
    /// /openapi/v1.json 路径口径同源,手工产出与在线端点是同一份文档</summary>
    private const string DocumentName = "v1";

    /// <summary>输出路径环境变量(<c>XS_CONTRACT_OUT</c>);未设置时落
    /// 应用二进制目录下的 openapi/v1.json(临时产物,不入库不入部署产物)</summary>
    private const string OutputPathEnvVar = "XS_CONTRACT_OUT";

    /// <summary>文档装配接口(Microsoft.Extensions.ApiDescriptions.IDocumentProvider)与实现
    /// OpenApiDocumentProvider 都是包内 internal 类型,对外只承诺"按类型名解析"——构建期工具
    /// 正是这样消费的(见该接口的官方备注)。此处沿用同一约定:从 DI 按接口解析 AddOpenApi
    /// 注册的实例(它持有端点元数据解析所需的宿主侧依赖)。</summary>
    private const string DocumentProviderInterfaceTypeName =
        "Microsoft.Extensions.ApiDescriptions.IDocumentProvider";
    private const string DocumentProviderTypeName =
        "Microsoft.Extensions.ApiDescriptions.OpenApiDocumentProvider";

    public static async Task WriteAsync(WebApplication app, CancellationToken ct = default)
    {
        var outputPath = Environment.GetEnvironmentVariable(OutputPathEnvVar);
        if (string.IsNullOrWhiteSpace(outputPath))
            outputPath = Path.Combine(AppContext.BaseDirectory, "openapi", $"{DocumentName}.json");

        var openApiAssembly = typeof(Microsoft.AspNetCore.OpenApi.OpenApiOptions).Assembly;
        var providerType = openApiAssembly.GetType(DocumentProviderTypeName, throwOnError: true)!;
        var interfaceType = openApiAssembly.GetType(DocumentProviderInterfaceTypeName, throwOnError: true)!;
        var provider = app.Services.GetService(interfaceType)
            ?? Activator.CreateInstance(providerType, app.Services)!;

        // 端点数据源在宿主启动(请求管线构建)时才装配进 DI——启动、产文档、立即停机。
        // 契约模式监听固定为回环 + 端口 0(见 Program.cs),这一启一停不存在对外的监听面
        await app.StartAsync(ct);
        try
        {
            var generate = providerType.GetMethod("GenerateAsync",
                [typeof(string), typeof(TextWriter), typeof(OpenApiSpecVersion)])!;
            await using var writer = new StringWriter();
            await (Task)generate.Invoke(provider, [DocumentName, writer, OpenApiSpecVersion.OpenApi3_0])!;

            var outputDirectory = Path.GetDirectoryName(outputPath)!;
            Directory.CreateDirectory(outputDirectory);
            await File.WriteAllTextAsync(outputPath, writer.ToString(), ct);
        }
        finally
        {
            await app.StopAsync(ct);
        }

        app.Logger.LogInformation("契约生成模式:OpenAPI 文档已产出 {Path},进程即将退出", outputPath);
    }

    /// <summary>契约生成模式下是否为 dotnet-getdocument 以设计期参数拉起的入口。
    /// 工具执行 Program.cs 时以 HostAbortedException 在宿主处中止流程(EF 设计期同款机制)——
    /// 走到 app.Run() 说明本框架版本的中止点在其之后,正常调用 Run 让工具截走即可;
    /// 手工运行(无该参数)则走进程内产文档路径退出(见上方 WriteAsync)</summary>
    public static bool IsDesignTimeToolLaunch(string[] args) =>
        args.Any(a => a == "--applicationName" || a.StartsWith("--applicationName=", StringComparison.Ordinal));
}
