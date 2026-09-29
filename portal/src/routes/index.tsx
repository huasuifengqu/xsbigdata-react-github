import { createBrowserRouter } from 'react-router'
import { PortalLayout } from '../layouts/PortalLayout'
import { IfPortalAuthedToHome, RequirePortalAuth, RouteError } from './guards'
import {
  ArticleListView,
  ExpertMessagesView,
  HomePage,
  LoginPage,
  MyMessagesView,
  MyProjectView,
  MySupplyView,
  NotFound,
  ProfileView,
  ProjectListView,
  RegisterPage,
  SupplyListView,
  SupplyPublishView,
} from './lazy-pages'
import {
  ApplyRoute,
  ArticleDetailRoute,
  ProjectDetailRoute,
  SupplyDetailRoute,
  SupplyEditRoute,
} from './param-routes'

/**
 * 门户路由:除 login/register 外整站登录后可见(RequirePortalAuth 统一拦截)。
 * /news↔/policy 共用列表组件,经 path 区分栏目。
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <RequirePortalAuth />,
    // data router 的错误由路由树内部就地捕获,不会冒泡到 RouterProvider 外层
    // ErrorBoundary(main.tsx)——懒加载 chunk 失败必须依赖此处才有人接
    errorElement: <RouteError />,
    children: [
      {
        element: <PortalLayout />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'news', element: <ArticleListView /> },
          { path: 'policy', element: <ArticleListView /> },
          { path: 'article/:id', element: <ArticleDetailRoute /> },
          { path: 'supply', element: <SupplyListView /> },
          { path: 'supply/:id', element: <SupplyDetailRoute /> },
          { path: 'supply/publish', element: <SupplyPublishView /> },
          { path: 'supply/:id/edit', element: <SupplyEditRoute /> },
          { path: 'my-supply', element: <MySupplyView /> },
          { path: 'projects', element: <ProjectListView /> },
          { path: 'projects/:id', element: <ProjectDetailRoute /> },
          { path: 'projects/:id/apply', element: <ApplyRoute /> },
          { path: 'my-projects', element: <MyProjectView /> },
          { path: 'my-messages', element: <MyMessagesView /> },
          { path: 'expert-messages', element: <ExpertMessagesView /> },
          { path: 'me', element: <ProfileView /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  {
    path: '/login',
    errorElement: <RouteError />,
    element: (
      <IfPortalAuthedToHome>
        <LoginPage />
      </IfPortalAuthedToHome>
    ),
  },
  {
    path: '/register',
    errorElement: <RouteError />,
    element: (
      <IfPortalAuthedToHome>
        <RegisterPage />
      </IfPortalAuthedToHome>
    ),
  },
])
