import { useParams } from '@tanstack/react-router'

import {
  ArticleDetailView,
  ProjectDetailView,
  ApplyFormView,
  SupplyDetailView,
  SupplyPublishView,
} from './lazy-pages'

/**
 * 路径参数 → 视图 id prop 的装配层(lazy 组件保持纯 prop 契约;独立文件满足 react-refresh)。
 * useParams 用 strict:false 宽松形态(全键 optional):这几个组件被 route-tree 的
 * 布局组(pathless 组 id 计入注册路径前缀)挂载,from 精确形态要写
 * '/portal-guarded/portal-layout/...' 长前缀,不值当;页面 id 由取值兜底折算。
 */
export function ArticleDetailRoute() {
  const { id } = useParams({ strict: false })
  return <ArticleDetailView id={id ?? ''} />
}
export function SupplyDetailRoute() {
  const { id } = useParams({ strict: false })
  return <SupplyDetailView id={id ?? ''} />
}
export function SupplyEditRoute() {
  const { id } = useParams({ strict: false })
  // exactOptionalPropertyTypes:有 id 传 id,无 id 不传
  return id ? <SupplyPublishView id={id} /> : <SupplyPublishView />
}
export function ProjectDetailRoute() {
  const { id } = useParams({ strict: false })
  return <ProjectDetailView id={id ?? ''} />
}
export function ApplyRoute() {
  const { id } = useParams({ strict: false })
  return <ApplyFormView id={id ?? ''} />
}
