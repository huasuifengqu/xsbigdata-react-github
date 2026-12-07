# xsbigdata-react

锡山区农业数字化综合运营服务管理平台前端(React 迁移版)。

自 `xsbigdata`(Vue 3 + Element Plus)全量迁移至 **React 19.3.0 + Ant Design 6.6.5**
(UI 层 2026-09-20 自 MUI 全量迁移至 antd),
后端(.NET 10,端口 5210)保持不变:管理端生产同源部署,门户独立部署。

## 工程结构

- `web/` — 管理端 SPA:工作台、系统管理(用户/角色授权树/审计/设置/贴图标定)、资源普查、
  基础档案、门户管理(六页)、设备七类台账、告警记录(SignalR 推送)、监控中心(HLS 视频 +
  阀门控制 + 历史曲线)、数据治理三页、四大屏(产业大屏 geo 地图/产业详情/综合用电/设备信息)
- `portal/` — 门户公网 SPA:登录注册(图形验证码)、首页、资讯/政策、供需对接(发布/修改/撤销)、
  项目申报(附件上传)、咨询留言、专家回复、我的信息;整站登录后可见
- `shared/` — 纯 TS 源码内部包(alias `@shared/*`):HTTP 封装(信封解包/CSRF 双提交/双错误口径)、
  契约类型、格式化工具

## 技术栈

React 19.3 + antd 6.6 + react-router 8.4 + TanStack Query 5 + zustand +
react-hook-form/valibot + ECharts 6(仅 web)+ @microsoft/signalr + hls.js(仅 web)+
Vite 8(React Compiler)+ TypeScript 7 + oxlint/oxfmt。

## 常用命令

```bash
npm install            # 根安装(workspaces)

npm run dev:web        # 管理端开发服(5173,代理 /api 与 /alert-hub → 127.0.0.1:5210)
npm run dev:portal     # 门户开发服(5174,代理 /api → 127.0.0.1:5210)
npm run build          # 双端构建(web/dist、portal/dist)
npm run lint           # 全仓 oxlint
npm run test           # vitest(菜单授权语义/农田图层几何等纯函数单测)
npm run test:watch     # vitest watch 模式
pwsh scripts/publish.ps1 -WwwrootTarget server/XsBigData.Api/wwwroot  # 构建并同步管理端至仓内后端
```

后端联调:先启动 `xsbigdata` 后端(`dotnet run --project server/XsBigData.Api`,端口 5210);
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
