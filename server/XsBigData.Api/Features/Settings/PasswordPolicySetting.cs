using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Settings;

/// <summary>
/// 口令策略的系统设置项:管理员自定义违禁词存 SystemSetting KV(键 <see cref="CustomDenyTokensKey"/>),
/// 复用 <see cref="SettingEndpoints"/> 既有的按键集读写机制,零 EF 迁移;
/// 值为空删行 = 清空恢复默认(仅内置词表生效)。词表内容与录入规则见
/// <see cref="XsBigData.Api.Infrastructure.PasswordDenyList"/>(保存侧全量校验归一化后入库)。
/// 设密入口每次实时读词——管理端改词即刻生效;登录路径不读词,零开销。
/// </summary>
internal static class PasswordPolicySetting
{
    /// <summary>自定义违禁词的存储键(多行文本,每行一词)。</summary>
    public const string CustomDenyTokensKey = "security.password.custom_deny_tokens";

    /// <summary>
    /// 读取当前生效的自定义违禁词;未配置返回空集。存储串在保存时已按
    /// ParseCustomTokens 全量校验并归一化,此处只做还原,不做防御性拒绝。
    /// </summary>
    public static async Task<IReadOnlyList<string>> LoadCustomTokensAsync(XsBigDataDbContext db, CancellationToken ct)
    {
        var rows = await SettingEndpoints.ReadSettingsAsync(db, [CustomDenyTokensKey], ct);
        return PasswordDenyList.FromStored(rows.GetValueOrDefault(CustomDenyTokensKey));
    }
}
