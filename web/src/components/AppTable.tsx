import { Table } from 'antd'
import type { TableProps } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import type { Key, ReactElement } from 'react'

/** 默认分页档位 */
const PAGE_SIZE_OPTIONS = [10, 20, 50]

export type AppTableProps<R extends object> = Omit<
  TableProps<R>,
  'dataSource' | 'columns' | 'loading' | 'rowKey'
> & {
  rows: readonly R[]
  columns: ColumnsType<R>
  /** 加载态(antd 原生还接受 SpinProps 对象,页面统一用布尔即可) */
  loading?: boolean | undefined
  /** 行键:缺省取 'id';行无 id(复合键)必须显式传函数——契约由重载表达 */
  rowKey?: string | ((r: R) => Key) | undefined
  /** 初始每页行数(默认 10;透传 pagination 可整体覆盖分页配置) */
  initialPageSize?: number | undefined
}

/**
 * 统一 antd Table 封装,全站列表页的表格底座。默认行为约定:
 * - rowKey 缺省取行字段 'id',行无 id 的行型必须显式传函数(quarantine 的
 *   legacyTable:legacyId 等复合键);
 * - size="small" 紧凑密度(透传 size 可覆盖);
 * - 客户端分页默认开启:初始 10 条/页、档位 10/20/50;showTotal 自渲染「共 N 条」
 *   (zhCN locale 的 Pagination 段不含 total 文案),其余文案由 locale 提供;
 *   服务端分页由调用方透传 pagination={{ current, pageSize, total, onChange }} 整体覆盖;
 * - 列省略:任一列 ellipsis 时 rc-table 自动切 fixed 布局,ellipsis 配 width 生效;
 * - 排序/筛选按 antd 语义:列不配 sorter/filters 即不可排序筛选;
 * - 其余 TableProps 原样透传,透传值优先于默认值。
 */

/** 行自带 id:可不传 rowKey(缺省取 row.id)。 */
export function AppTable<R extends { id: Key }>(
  props: AppTableProps<R> & { rowKey?: string | ((r: R) => Key) },
): ReactElement
/** 行无 id:必须显式提供 rowKey(如 quarantine 的 legacyTable:legacyId 复合键)。 */
export function AppTable<R extends object>(
  props: AppTableProps<R> & { rowKey: string | ((r: R) => Key) },
): ReactElement
export function AppTable<R extends object>({
  rows,
  columns,
  loading,
  initialPageSize = 10,
  rowKey,
  ...rest
}: AppTableProps<R> & { rowKey?: string | ((r: R) => Key) }): ReactElement {
  return (
    // exactOptionalPropertyTypes:TableProps['loading'] 未显式含 undefined,条件展开代替直传
    <Table<R>
      rowKey={rowKey ?? 'id'}
      dataSource={rows}
      columns={columns}
      size="small"
      pagination={{
        defaultPageSize: initialPageSize,
        pageSizeOptions: PAGE_SIZE_OPTIONS,
        showSizeChanger: true,
        showTotal: (total) => `共 ${total} 条`,
      }}
      {...(loading !== undefined ? { loading } : {})}
      {...rest}
    />
  )
}
