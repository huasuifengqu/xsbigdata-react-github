import { useParams } from 'react-router'
import {
  ArticleDetailView,
  ProjectDetailView,
  ApplyFormView,
  SupplyDetailView,
  SupplyPublishView,
} from './lazy-pages'

/** 路径参数 → 视图 id prop 的装配层(lazy 组件保持纯 prop 契约;独立文件满足 react-refresh)。 */
export function ArticleDetailRoute() {
  const { id } = useParams()
  return <ArticleDetailView id={id ?? ''} />
}
export function SupplyDetailRoute() {
  const { id } = useParams()
  return <SupplyDetailView id={id ?? ''} />
}
export function SupplyEditRoute() {
  const { id } = useParams()
  // exactOptionalPropertyTypes:有 id 传 id,无 id 不传
  return id ? <SupplyPublishView id={id} /> : <SupplyPublishView />
}
export function ProjectDetailRoute() {
  const { id } = useParams()
  return <ProjectDetailView id={id ?? ''} />
}
export function ApplyRoute() {
  const { id } = useParams()
  return <ApplyFormView id={id ?? ''} />
}
