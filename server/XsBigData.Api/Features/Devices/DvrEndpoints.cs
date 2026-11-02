using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using XsBigData.Api.Domain.Device;
using XsBigData.Api.Infrastructure;
using XsBigData.Api.Infrastructure.Data;

namespace XsBigData.Api.Features.Devices;

/// <summary>
/// 硬盘录像机台账(M-2:标准 CRUD 由 LedgerCrud 泛型骨架注册,本文件只剩 DTO、密码加密与下拉项)。
/// 登录密码经 DataProtection 加密入库(目的串隔离),接口永不回传明文;编辑留空 = 不改密。
/// </summary>
public static class DvrEndpoints
{
    private const string ProtectorPurpose = "XsBigData:DvrCredential";

    public static IEndpointRouteBuilder MapDvrEndpoints(this IEndpointRouteBuilder app)
    {
        var mapped = app.MapLedgerCrud(new LedgerSpec<Dvr, DvrRow, DvrSaveRequest>
        {
            RoutePrefix = "/api/dvrs",
            Tag = "硬盘录像机",
            AuditLabel = "硬盘录像机",
            EntityNoun = "录像机",
            PermissionPrefix = "dvr",
            DisablePermission = AppPermissions.DvrDisable,
            // B-4:投影不再用 null-forgiving——FK 悬空数据(如 Base 被异常删除)时回空而非 NRE→500;
            // 条件表达式同时让 EF 生成 LEFT JOIN,正常数据行为不变
            ProjectTo = d => new DvrRow(
                d.Id, d.Name, d.ModelId, d.Model != null ? d.Model.Name : null, d.DomainIp, d.SignalType,
                d.Username, d.ChannelCount, d.HttpPort, d.HttpsPort, d.RtspPort, d.ServerPort,
                d.PlatType, d.InitChannelNo, d.BaseId, d.Base != null ? d.Base.Name : null,
                d.PasswordEnc != null, d.State, d.SortOrder, d.Memo, d.CreateTime),
            SearchFilter = (query, keyword) => query.Where(d => EF.Functions.Like(d.Name, LikeEscape.ContainsPattern(keyword), @"\")),
            ScopeFilter = (query, baseId) => query.Where(d => d.BaseId == baseId),
            // 按基地数据范围:录像机直接挂基地
            BasePath = d => (int?)d.BaseId,
            ResolveBaseAsync = (db, entity, ct) => Task.FromResult<int?>(entity.BaseId),
            ValidateAsync = (db, req, excludeId, ct) => LedgerCrud.CheckDuplicateAsync(
                db.Dvrs,
                d => d.Name == req.Name && (excludeId == null || d.Id != excludeId),
                "录像机名称已存在", ct),
// 2026-09-28 攻击面审查(B13):引用型外键存在性校验,提交不存在 id 不再落 FK 500(对齐 SensorEndpoints)
            FkValidateAsync = async (db, req, ct) =>
            {
                if (!await db.DeviceModels.AnyAsync(m => m.Id == req.ModelId, ct))
                {
                    return "设备型号不存在";
                }
                if (!await db.Bases.AnyAsync(b => b.Id == req.BaseId, ct))
                {
                    return "所属基地不存在";
                }
                return null;
            },
            CreateEntity = (sp, req) => new Dvr
            {
                Name = req.Name,
                ModelId = req.ModelId,
                DomainIp = req.DomainIp,
                SignalType = req.SignalType,
                Username = req.Username,
                PasswordEnc = Encrypt(req.Password, sp.GetRequiredService<IDataProtectionProvider>()),
                ChannelCount = req.ChannelCount,
                HttpPort = req.HttpPort,
                HttpsPort = req.HttpsPort,
                RtspPort = req.RtspPort,
                ServerPort = req.ServerPort,
                PlatType = req.PlatType,
                InitChannelNo = req.InitChannelNo,
                BaseId = req.BaseId,
                SortOrder = req.SortOrder,
                Memo = req.Memo,
            },
            ApplyEntity = (sp, entity, req) =>
            {
                entity.Name = req.Name;
                entity.ModelId = req.ModelId;
                entity.DomainIp = req.DomainIp;
                entity.SignalType = req.SignalType;
                entity.Username = req.Username;
                // 密码留空 = 保持原值;填了才重新加密
                if (!string.IsNullOrEmpty(req.Password))
                {
                    entity.PasswordEnc = Encrypt(req.Password, sp.GetRequiredService<IDataProtectionProvider>());
                }

                entity.ChannelCount = req.ChannelCount;
                entity.HttpPort = req.HttpPort;
                entity.HttpsPort = req.HttpsPort;
                entity.RtspPort = req.RtspPort;
                entity.ServerPort = req.ServerPort;
                entity.PlatType = req.PlatType;
                entity.InitChannelNo = req.InitChannelNo;
                entity.BaseId = req.BaseId;
                entity.SortOrder = req.SortOrder;
                entity.Memo = req.Memo;
            },
            DeleteGuardAsync = async (db, id, ct) =>
                await db.Cameras.AnyAsync(c => c.DvrId == id, ct)
                    ? "仍有摄像机挂接该录像机,请先迁移"
                    : null,
            Describe = d => d.Name,
        });

        MapItems(mapped);
        return mapped;
    }

    /// <summary>
    /// 下拉项(启用),供摄像机页挂接选择。唯一消费方是摄像机表单,故挂 camera:list(补充报告 B4);
    /// 仅回传 Id/Name/BaseId,不暴露 DVR 的 IP/端口/凭据。按基地数据范围过滤。
    /// </summary>
    private static void MapItems(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/dvrs/items", async (
            XsBigDataDbContext db, DataScopeContext scopeCtx, CancellationToken ct) =>
        {
            var query = db.Dvrs.AsNoTracking().Where(d => d.State);
            if (await scopeCtx.GetAsync(ct) is { } dataScope
                && dataScope.ToPredicate<Dvr>(d => (int?)d.BaseId) is { } inScope)
            {
                query = query.Where(inScope);
            }

            var items = await query
                .OrderBy(d => d.SortOrder).ThenBy(d => d.Id)
                .Select(d => new DvrItemRow(d.Id, d.Name, d.BaseId))
                .ToListAsync(ct);
            return Results.Ok(ApiResponse<IReadOnlyList<DvrItemRow>>.Ok(items));
        }).RequirePermission(AppPermissions.CameraList)
        .ProducesEnvelope<IReadOnlyList<DvrItemRow>>()
        .WithDataScopeEnforced();
    }

    /// <summary>加密明文密码;空值直接返回 null(允许不配凭据)。</summary>
    private static string? Encrypt(string? plain, IDataProtectionProvider provider) =>
        string.IsNullOrEmpty(plain)
            ? null
            : provider.CreateProtector(ProtectorPurpose).Protect(plain);

    /// <summary>录像机下拉项(GET /api/dvrs/items)。</summary>
    public sealed record DvrItemRow(int Id, string Name, int BaseId);

    public sealed record DvrRow(
        int Id, string Name, int ModelId, string? ModelName, string? DomainIp, string? SignalType,
        string? Username, int? ChannelCount, int? HttpPort, int? HttpsPort, int? RtspPort, int? ServerPort,
        string? PlatType, int? InitChannelNo, int BaseId, string? BaseName,
        bool HasCredential, bool State, int SortOrder, string? Memo, DateTime CreateTime);

    public sealed record DvrSaveRequest(
        [Required] string Name = null!,
        [Range(1, int.MaxValue)] int ModelId = 0,
        string? DomainIp = null,
        string? SignalType = null,
        string? Username = null,
        /// <summary>明文仅出现在请求里,入库前加密;编辑时留空 = 保持原密码。</summary>
        string? Password = null,
        [Range(0, 1024)] int? ChannelCount = null,
        [Range(0, 65535)] int? HttpPort = null,
        [Range(0, 65535)] int? HttpsPort = null,
        [Range(0, 65535)] int? RtspPort = null,
        [Range(0, 65535)] int? ServerPort = null,
        string? PlatType = null,
        [Range(0, 65535)] int? InitChannelNo = null,
        [Range(1, int.MaxValue)] int BaseId = 0,
        int SortOrder = 0,
        string? Memo = null);
}
