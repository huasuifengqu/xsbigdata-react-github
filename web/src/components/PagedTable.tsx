import { apiErrorMessage } from '@shared/api/http'
import { Alert, Card } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Key, ReactElement } from 'react'
import { AppTable } from './AppTable'
import type { AppTableProps } from './AppTable'

type PagedTableBase<R extends object> = {
  page: number
  pageSize: number
  total: number
  /** 页码变化(业务页码 1 基;antd pagination 同为 1 基,无需换算)。 */
  onPageChange: (page: number, pageSize: number) => void
  /** 错误对象:传入且非空时整体降级为 Alert;文案经 apiErrorMessage 收口
   * (ApiError 透传服务端中文,其余异常落兜底),不直出 error.message。 */
  error?: unknown
  showError?: boolean
  initialPageSize?: number | undefined
  /** 横向滚动总宽(fixed 列必配;透传 antd Table scroll)。 */
  scroll?: AppTableProps<R>['scroll']
} & {
  rows: readonly R[]
  columns: ColumnsType<R>
  loading?: boolean | undefined
}

/**
 * 服务端分页表格统一壳(Card 内衬 + Alert 错误态 + 受控分页),收敛各页重复的
 * 装载样板;业务页码 1 基直传 antd pagination。
 * rowKey 契约与 AppTable 一致的重载:行无 id 时必须显式传 rowKey。
 */

/** 行自带 id:可不传 rowKey(缺省取 row.id)。 */
export function PagedTable<R extends { id: Key }>(
  props: PagedTableBase<R> & { rowKey?: string | ((r: R) => Key) },
): ReactElement
/** 行无 id:必须显式提供 rowKey(如 quarantine 的 legacyTable:legacyId 复合键)。 */
export function PagedTable<R extends object>(
  props: PagedTableBase<R> & { rowKey: string | ((r: R) => Key) },
): ReactElement
export function PagedTable<R extends object>({
  rows,
  columns,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  error,
  showError,
  scroll,
  ...rest
}: PagedTableBase<R> & { rowKey?: string | ((r: R) => Key) }): ReactElement {
  if (showError && error) {
    return <Alert type="error" title={apiErrorMessage(error, '加载失败')} />
  }
  // R 是泛型:这里无法静态证明 props 满足 AppTable 的哪个重载,行键契约已由本组件
  // 对外的重载把守,向内转发时收窄为单一签名
  const Table = AppTable as (
    props: AppTableProps<R> & { rowKey?: string | ((r: R) => Key) },
  ) => ReactElement
  return (
    <Card size="small">
      <Table
        rows={rows}
        columns={columns}
        loading={loading}
        // exactOptionalPropertyTypes:scroll 可选,条件展开代替显式 undefined
        {...(scroll !== undefined ? { scroll } : {})}
        pagination={{
          current: page,
          pageSize,
          total,
          showSizeChanger: true,
          showTotal: (t) => `共 ${t} 条`,
          onChange: (p, ps) => onPageChange(p, ps),
        }}
        {...rest}
      />
    </Card>
  )
}
