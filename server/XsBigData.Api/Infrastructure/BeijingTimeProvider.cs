namespace XsBigData.Api.Infrastructure;

/// <summary>
/// 北京业务时钟的 TimeProvider 适配(技术债清单 3.5/A-16 剩余,.NET 9+ 内置抽象):
/// LocalTimeZone 固定 Asia/Shanghai,GetUtcNow 走系统时钟。业务代码两种取时口径:
/// ① 静态 BeijingClock.Now(存量 84 处调用点不变);② 注入 TimeProvider 后经
/// <see cref="BeijingNow"/> 换算(可被 DI 替换;测试注入固定时钟即可确定性覆盖
/// 分区月边界等时间敏感判定)。
/// </summary>
public sealed class BeijingTimeProvider : TimeProvider
{
    /// <summary>进程级默认实例(LocalTimeZone=北京;GetUtcNow 走系统时钟)。命名避开基类 System 属性。</summary>
    public static readonly BeijingTimeProvider Instance = new();

    public static readonly TimeZoneInfo BeijingZone = ResolveBeijingZone();

    public override TimeZoneInfo LocalTimeZone => BeijingZone;

    /// <summary>provider 当前时刻的北京时间墙钟(Kind=Unspecified,直写 timestamp without time zone 列)。</summary>
    public static DateTime BeijingNow(TimeProvider provider) =>
        TimeZoneInfo.ConvertTime(provider.GetUtcNow().UtcDateTime, BeijingZone);

    private static TimeZoneInfo ResolveBeijingZone()
    {
        // IANA 与 Windows 时区 ID 双兜底:Linux 原生认 "Asia/Shanghai",
        // Windows 在带 ICU 的 .NET 6+ 同样能解析 IANA;解析不到再退 Windows ID
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Asia/Shanghai");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.FindSystemTimeZoneById("China Standard Time");
        }
    }
}
