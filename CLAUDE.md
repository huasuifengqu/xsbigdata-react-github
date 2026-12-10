# CLAUDE.md

本文件为 xsbigdata-react 工作区约定总纲(对话/注释/提交信息一律使用简体中文)。

## 工程结构

前后端同仓:React 19.3 + antd 6.7 前端(2026-09-20 自 MUI 9.4 全量迁移)+ 配套 .NET 10 后端 `server/`(2026-09-20 自独立项目 xsbigdata 复制解耦;端口 5210。原项目 xsbigdata 与本仓库自此独立演进,互不影响)。

- `web/` — 管理端 SPA(5173;代理 `/api`、`/alert-hub` → 127.0.0.1:5210;生产同源托管)
- `portal/` — 门户公网 SPA(5174;代理 `/api`;独立部署,刻意不引 echarts/signalr/hls)
- `shared/` — 纯 TS 源码内部包(alias `@shared/*`):HTTP 封装(信封/CSRF)、契约类型、格式化
- `server/` — 配套 .NET 10 后端(XsBigData.Api + Tests 两工程，使用 PostgreSQL)。ETL migrator 位于独立仓库 `xsbigdata-migrator-github`。本项目从仓内 `packages/` 还原锁定版本的 `XsBigData.Contracts`，本地与 CI 均可独立检出和构建。
- npm workspaces;`.npmrc` 固定 `legacy-peer-deps=true`(valibot/TS7 生态 peer 冲突)

## 常用命令

```bash
npm install            # 根安装(web + portal workspaces)
npm run dev:web        # 管理端开发服(联调需先起仓内后端 5210)
npm run dev:portal     # 门户开发服
npm run build          # 双端构建(web/dist、portal/dist)
npm run lint           # 全仓 oxlint(类型感知变体:npm run lint:type-aware)
npm run test           # vitest 三端(web/portal/shared)
pwsh scripts/publish.ps1   # 构建双端并同步管理端至仓内后端 wwwroot(默认目标即仓内后端)
```

生产部署先读 **`docs/部署指南.md`**(部署形态、前置条件、发布步骤、配置清单、启动校验、回滚)。

## 权威约定

1. **API 层为深模块**:原生 fetch 管线统一解包 `{success,data,message}` 信封(业务失败可携第四可选项 `code` 机器码,如两步验证 `TwoFactorTicketInvalid`——前端按 `err.code` 判分支,禁对中文文案做子串匹配)、写请求注入 `X-XSRF-TOKEN`(读 XSRF-REQUEST cookie,swapped 语义)、双错误口径(ProblemDetails.title / ApiResponse.message)、30s 超时(FormData 自动落 300s 上传档)、401 各端注入跳转。页面不得绕过 `createXsHttp` 的产物裸写 fetch。
2. **路由**(@tanstack/react-router 代码式路由树 `web/src/routes/route-tree.tsx` + portal 同构,getParentRoute 链 + addChildren 装配 + 文件尾 Register 声明合并注册全局类型,无生成器):`navigate({ to })` 只接受注册过的路径,拼错编译红;守卫跳转一律 `useGuardRedirect`(effect + 稳定目标串,严禁 `<Navigate>` 组件做守卫落点——TanStack 转场窗口按 props 身份去重会无限重启导航),RequireAuth 折叠探测就绪位(未就绪不跳);登录页 redirect 查询参数经 `@shared/schema/search` 的 loginSearchSchema validateSearch 类型化(脏值回落空串交 safeRedirect 白名单);菜单可见性由后端 `/api/auth/me` 菜单树折算的 navItems 控制;页面级 `RequirePermission(permission)` 复刻"未授权直链落 404"。路由 path 与后端 DbSeeder 菜单种子契约一致(/nyzy/system/user 等),route-tree 快照测试常驻对账。
3. **表单值类型** `web/src/types/form.ts` 的 FormValues 是组件层(EntityFormDialog)与 API 层的唯一交换形态;配置驱动字段(FormField)新增控件先扩判别联合再消费。
4. **antd v6 红线**:布局原语用 Flex/Space/普通 div,禁用 MUI Stack/Box/sx;Alert 用 `title`(message 已废弃);Modal 关闭守卫走 `busyModalClose(busy)`(mask.closable/keyboard/closable),销毁用 `destroyOnHidden`;Space `orientation`、size 枚举 `medium`;Tag 无默认外边距,多 Tag 外层 `Space size={[4,4]} wrap`;Table 列 ellipsis 必配 width、fixed 列必配 scroll.x,v6 分页枚举 `placement`;**rhf 表单一律 Controller 受控**——antd Input 的 ref 是命令式句柄对象,register 直展会把键入值刷成 undefined(2026-09-20 走查实测);`exactOptionalPropertyTypes` 开启,可选 prop 禁显式传 undefined(status 无错传 '' 空串,InputStatus 联合含 '');List 已废弃,新列表用 Table。
5. **React Compiler 已开启**(vite plugin-react `compiler: true`):禁止渲染期改 ref、effect 内同步 setState、条件 hooks;数据回显一律"外件加载 → 内件 useState 初始化"模式。
6. **安全契约不回退**:CSRF 双提交、cookie 仅内存镜像(zustand 不持久化)、401 整页跳转带 redirect(开放重定向白名单)、contentHtml 仅服务端消毒后才可 dangerouslySetInnerHTML(仅文章/公示详情两处)、附件/图片 URL 走 safeAttachmentHref 白名单;绝对会话上限按登录时刻 claim `xs:orig` 判定(不得改回 IssuedUtc)、口令 15 位四类+ASCII 白名单+三层黑名单(内置词/leet 形近/键盘重复顺序串)+自定义违禁词(SystemSetting 键 `security.password.custom_deny_tokens`,设密入口实时读词;PasswordPolicy/PasswordDenyList 收口,随机建议走 PasswordRandomizer)、口令哈希 Argon2id(m=64MiB/t=3/p=1,Infrastructure/PasswordHasher)+派生并发闸(PasswordDerivationGate,超并发回 429+Retry-After)、人机验证为 ALTCHA 工作量证明(管理端登录渐进:失败 3 次强制;门户登录/注册强制;挑战端点裸 JSON 供 widget 直连、nonce 一次性消费防重放,见 Infrastructure/AltchaGuard)、门户上传统一登记 portal_doc_files + 100MB/用户配额、专家身份唯一授予口在审核动作(GrantExpert)、**两步验证 TOTP 全用户可选自助开关**(已启用登录回 `LoginResult` 票据走 `/api/auth/2fa/verify` 收口,绑定即开启无独立开关位;seed 走 Data Protection 用途串 `XsBigData.TotpSeed.v1` 密文落库、恢复码只存 SHA256 摘要;失败预算两层=票据 5 次作废+用户级 15 分钟滚动窗;Otp.NET 校验必须传 UTC 形态时刻;重置密码幂等连带关闭=唯一救援口)。后端机制全量见 docs/项目手册.md §4,安全基线见 §9。
7. **登录态口径**:管理端 401 → 整页跳 /login?redirect=…;门户 loadState 单飞、logout 整页跳 login(重签防伪令牌对);SignalR 连接随布局挂载(有 alertEvent:list 权限),登出显式 stop。
8. **提交信息**:`feat(web)`/`feat(portal)`/`feat(shared)`/`fix`/`chore` 前缀 + 简体中文;每阶段一提交并推送 origin(GitHub)。
9. **CSRF 双提交映射(联调实测教训固化)**:写请求由 fetch 管线直控头——读 `XSRF-REQUEST` cookie(request 形态)回填 `X-XSRF-TOKEN` 头,后端校验用的 cookie 形态是 `XSRF-TOKEN`,两形态禁混用。历史教训:axios 时代默认 `xsrfCookieName='XSRF-TOKEN'` 会用会话 cookie 覆盖头值,后端校验必 400;P6 换原生 fetch 后适配器时序坑不复存在,但 cookie 名约定不变。
10. **useChart 为 callback ref**(容器挂载即 init):图表容器允许条件渲染,不要改回对象 ref + 首挂 init 的写法(数据晚到场景图永远空白,联调实测)。
11. **开发期双应用同域(5173/5174→5210)共享 cookie jar**:管理端与门户的 `XSRF-REQUEST` 令牌相互顶替,跨 tab 混用写操作会 400"防伪令牌缺失或无效"——刷新对方页面(重新 loadState/登录重签)即恢复;生产门户独立域名无此问题。

## 大屏要点

- `/screen/*` 套 ScreenTheme(嵌套 ConfigProvider 深色主题,`inherit:false` 与全局明暗隔离)+ ScreenLayout;产业详情 path 用产业码(liangyou/shucai/…),中文名亦可直入。
- 锡山 geo 地图:public/map/map.json + lib/xishanMap.registerXishanMap(模块级单例);贴图农田层的数学全部收敛在 lib/farmland.ts(纯函数,有单测),页面只做编排。
- 腾讯地图:lib/tmap.ts(Key 经 /api/settings/map,注入白名单校验,bd09ToGcj02,waitMapReady)+ hooks/useTMap(实例存 ref,卸载 destroy)。

## 文档落位

- `docs/部署指南.md`:**生产部署唯一入口**(部署形态、前置条件、发布步骤、配置清单、启动校验、回滚)。
- `docs/项目手册.md`:机制细节权威文本(前后端架构/测试与 CI 门禁/安全基线);重大机制变更落地时须同步回填,勿只写进本文件。
- `server/docs/`:多实例改造表与生产检查清单、生产数据库发布与恢复。
- `docs/` 下带日期的审查/评估报告是**历史快照**,结论已回填手册,不要当现行口径引用。
