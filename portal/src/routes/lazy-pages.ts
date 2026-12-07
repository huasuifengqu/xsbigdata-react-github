import { lazy } from 'react'

/** 门户懒加载页面注册表(与路由表分文件,满足 react-refresh 约束)。 */
export const PortalLayout = lazy(() =>
  import('../layouts/PortalLayout').then((m) => ({ default: m.PortalLayout })),
)
export const LoginPage = lazy(() =>
  import('../pages/auth/Login').then((m) => ({ default: m.LoginPage })),
)
export const RegisterPage = lazy(() =>
  import('../pages/auth/Register').then((m) => ({ default: m.RegisterPage })),
)
export const HomePage = lazy(() => import('../pages/home').then((m) => ({ default: m.HomePage })))
export const ArticleListView = lazy(() =>
  import('../pages/article').then((m) => ({ default: m.ArticleListView })),
)
export const ArticleDetailView = lazy(() =>
  import('../pages/article').then((m) => ({ default: m.ArticleDetailView })),
)
export const SupplyListView = lazy(() =>
  import('../pages/supply/SupplyListView').then((m) => ({ default: m.SupplyListView })),
)
export const SupplyDetailView = lazy(() =>
  import('../pages/supply/SupplyDetailView').then((m) => ({ default: m.SupplyDetailView })),
)
export const SupplyPublishView = lazy(() =>
  import('../pages/supply/SupplyPublishView').then((m) => ({ default: m.SupplyPublishView })),
)
export const MySupplyView = lazy(() =>
  import('../pages/supply/MySupplyView').then((m) => ({ default: m.MySupplyView })),
)
export const ProjectListView = lazy(() =>
  import('../pages/project/ProjectListView').then((m) => ({ default: m.ProjectListView })),
)
export const ProjectDetailView = lazy(() =>
  import('../pages/project/ProjectDetailView').then((m) => ({ default: m.ProjectDetailView })),
)
export const ApplyFormView = lazy(() =>
  import('../pages/project/ApplyFormView').then((m) => ({ default: m.ApplyFormView })),
)
export const MyProjectView = lazy(() =>
  import('../pages/project/MyProjectView').then((m) => ({ default: m.MyProjectView })),
)
export const MyMessagesView = lazy(() =>
  import('../pages/messages/MyMessagesView').then((m) => ({ default: m.MyMessagesView })),
)
export const ExpertMessagesView = lazy(() =>
  import('../pages/messages/ExpertMessagesView').then((m) => ({ default: m.ExpertMessagesView })),
)
export const ProfileView = lazy(() =>
  import('../pages/profile/ProfileView').then((m) => ({ default: m.ProfileView })),
)
export const NotFound = lazy(() =>
  import('../pages/not-found/NotFound').then((m) => ({ default: m.NotFound })),
)
export const OpenSourceLicensesPage = lazy(() =>
  import('../pages/legal').then((m) => ({ default: m.OpenSourceLicensesPage })),
)
