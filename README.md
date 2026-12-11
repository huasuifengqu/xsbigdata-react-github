# xsbigdata-react

锡山区农业数字化综合运营服务管理平台前端(React 迁移版)。

自 `xsbigdata`(Vue 3 + Element Plus)全量迁移至 **React 19.3 + Ant Design 6.7**
(UI 层 2026-09-20 自 MUI 全量迁移至 antd),
后端(.NET 10,端口 5210)同仓配套:管理端生产同源部署,门户独立部署。

> **生产部署请先读 [`docs/部署指南.md`](docs/部署指南.md)** —— 部署形态、前置条件、
> 发布步骤、配置清单、启动校验与回滚。机制细节见 [`docs/项目手册.md`](docs/项目手册.md)。

## 工程结构

- `web/` — 管理端 SPA:工作台、系统管理(用户/角色授权树/审计/设置/贴图标定)、资源普查、
  基础档案、门户管理(六页)、设备七类台账、告警记录(SignalR 推送)、监控中心(HLS 视频 +
  阀门控制 + 历史曲线)、数据治理三页、四大屏(产业大屏 geo 地图/产业详情/综合用电/设备信息)
- `portal/` — 门户公网 SPA:登录注册(图形验证码)、首页、资讯/政策、供需对接(发布/修改/撤销)、
  项目申报(附件上传)、咨询留言、专家回复、我的信息;整站登录后可见
- `shared/` — 纯 TS 源码内部包(alias `@shared/*`):HTTP 封装(信封解包/CSRF 双提交/双错误口径)、
  契约类型、格式化工具
- `server/` — 配套 .NET 10 后端(XsBigData.Api + Tests,PostgreSQL)

## 技术栈

React 19.3 + antd 6.7 + @tanstack/react-router + TanStack Query 5 + zustand +
react-hook-form/valibot + ECharts 6(仅 web)+ @microsoft/signalr + hls.js(仅 web)+
Vite 8(React Compiler)+ TypeScript 7 + oxlint/oxfmt。

## 常用命令

```bash
npm install            # 根安装(workspaces)

npm run dev:web        # 管理端开发服(5173,代理 /api 与 /alert-hub → 127.0.0.1:5210)
npm run dev:portal     # 门户开发服(5174,代理 /api → 127.0.0.1:5210)
npm run build          # 双端构建(web/dist、portal/dist)
npm run lint           # 全仓 oxlint
npm run test           # vitest 三端(web/portal/shared)
npm run test:watch     # vitest watch 模式
pwsh scripts/publish.ps1   # 本地联调用:构建双端并同步管理端至仓内后端 wwwroot
npm run release:pack   # 生产发布包(见下节;判据不过不出包)
```

## 发布打包(release:pack)

生产包由 `npm run release:pack` 生成,一条命令走完「构建双端 → `dotnet publish -c Release`
→ 合成交付面 → 三道判据 → 清单 → 归档」,只收白名单来源(`web/dist`、`portal/dist`、
publish 输出),不从工作区拷散件:

```bash
npm run release:pack                          # 构建 + 发布 + 判据扫描 + 归档
npm run release:pack -- --runtime linux-x64   # 指定 RID(默认框架依赖、当前平台)
npm run release:pack -- --skip-build          # 复用现有 web/dist 与 portal/dist
npm run release:pack -- --skip-publish        # 复用上一轮暂存的 server/
npm run release:pack -- --no-archive          # 只产出 release/xsbigdata-react-bundle/
npm run release:pack -- --allow-dirty         # 放宽“工作树必须干净”
npm run release:pack -- --help                # 选项速查
```

产物:`release/xsbigdata-react-bundle/{server,portal}` + `RELEASE-MANIFEST.json`
(逐文件 sha256、提交号、运行时),以及 `xsbigdata-react-<commit>-<时间戳>.tar.gz` 与 `.sha256`。

判据 fail-closed:路径黑名单(`appsettings.Production.json`、`portal-files/`、
`portal-files-staging/`、`*.pdb`、`*.map`、前后端源码)、本机凭据真值比对(取
`.env.local` 与 `appsettings.Production.json` 里的口令当 needle)、凭据形态扫描、
DataProtection 密文前缀。生产配置真身**不进包**,只带 `.example` 模板,真值在现场按
[`docs/部署指南.md`](docs/部署指南.md) §3.1 填写。自测:`npm run test:release-pack`。


后端联调:先启动仓内后端(`cd server && dotnet run --launch-profile development`,端口 5210);
门户/管理端开发服均反代同源,Cookie 语义不跨站,无需 CORS。
腾讯地图需在后端"系统设置 → 外部服务地址"配置 Key(经 `/api/settings/map` 下发)。

## 架构要点(详见 CLAUDE.md)

- 静态路由 + 后端菜单控侧栏:`/api/auth/me` 菜单树折算 navItems 渲染 Drawer;
  页面级 RequirePermission 复刻"未授权直链落 404",数据越权由后端端点策略兜底。
- 配置驱动 CRUD:`CrudListPage`(web)一份字段/列配置生成列表 + 表单弹窗 + 启停/删除,
  设备七类台账、档案与普查多数页面均由其派生。
- 深模块分层:shared(HTTP/契约)→ api/*(域接口)→ hooks(useChart/useTMap/useHlsPlayer/
  usePagedQuery)→ components(EntityFormDialog/CrudListPage/MenuCheckTree/ReviewDialog)→ pages。
- 安全:CSRF 双提交(XSRF-REQUEST cookie → X-XSRF-TOKEN 头)、登录态仅内存、
  401 整页跳转带同源 redirect 白名单、contentHtml 仅服务端消毒后注入(文章/公示详情)。

## 文档

| 文档                                   | 用途                                       |
| -------------------------------------- | ------------------------------------------ |
| [`docs/部署指南.md`](docs/部署指南.md) | **生产部署入口**:形态/前置/步骤/配置/回滚  |
| [`docs/项目手册.md`](docs/项目手册.md) | 前后端架构、测试与 CI 门禁、安全基线       |
| [`CLAUDE.md`](CLAUDE.md)               | 工程约定总纲(红线速查)                     |
| [`server/docs/`](server/docs/)         | 多实例改造表、生产检查清单、数据库发布恢复 |
| `docs/*-2026-*.md`                     | 历史审查/评估快照,结论已回填手册           |
