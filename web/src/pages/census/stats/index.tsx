import { censusApi, type AnnualRow, type AreaRow, type LandRow, type RankRow } from '@/api/census'
import { INDUSTRIES, PERMS } from '@/api/perms'
import { AppTable } from '@/components/AppTable'
import { Can } from '@/components/Can'
import { EntityFormDialog, type FormField, type FormValues } from '@/components/EntityFormDialog'
import { PagedTable } from '@/components/PagedTable'
import { toast } from '@/stores/toast'
import { PlusOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { censusKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Card, Flex, Tabs } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'

type StatKind = 'annual' | 'areas' | 'lands' | 'ranks'

/** 四类统计的差异化配置:列表行提取/保存体白名单/删除标签/表单字段。 */
interface StatConfig<R extends { id: number }> {
  key: string
  label: string
  pageSize: number
  list: (
    q: { page: number; pageSize: number },
    signal: AbortSignal,
  ) => Promise<{ items: R[]; total: number } | null>
  save: (body: FormValues) => Promise<unknown>
  remove: (id: number) => Promise<unknown>
  columns: ColumnsType<R>
  deleteLabel: (row: R) => string
  fields: readonly FormField[]
  toForm: (row: R | null) => FormValues
  toBody: (values: FormValues, row: R | null) => FormValues
}

const industryOptions = INDUSTRIES.map((i) => ({ value: i, label: i }))

/** 分页口径(L-x6):常规统计页签 20 行/页;产业面积页签无分页脚,一次拉 50 行铺满即可。 */
const STAT_PAGE_SIZE = 20
const AREAS_PAGE_SIZE = 50

const geoField: FormField = { name: 'geographyId', label: '地理域', control: 'select', options: [] }
const industryField: FormField = {
  name: 'industry',
  label: '产业',
  control: 'select',
  required: true,
  options: industryOptions,
}
const areaField: FormField = { name: 'area', label: '面积(亩)', control: 'number', min: 0 }
const yieldField: FormField = { name: 'yield', label: '产量(吨)', control: 'number', min: 0 }
const outputField: FormField = { name: 'outputValue', label: '产值(万)', control: 'number', min: 0 }
const yearField: FormField = {
  name: 'year',
  label: '年度',
  control: 'number',
  min: 2000,
  max: 2100,
}
const memoField: FormField = { name: 'memo', label: '备注', control: 'textarea' }
const townField: FormField = { name: 'townName', label: '镇名', control: 'text', required: true }

/** 产业面积表:四页签(年度统计/产业面积/土地占比/产值排行),统一编辑弹窗按 kind 白名单提交。 */
export function StatsPage() {
  const [tab, setTab] = useState<StatKind>('annual')
  const geoTree = useQuery({
    queryKey: censusKeys.geographyTree(),
    queryFn: ({ signal }) => censusApi.geographies.tree(signal),
  })
  const geoOptions = (geoTree.data ?? []).map((g) => ({ value: g.id, label: g.name }))
  return (
    <Flex vertical gap={16}>
      <Tabs
        activeKey={tab}
        onChange={(v) => setTab(v as StatKind)}
        items={[
          { key: 'annual', label: '年度统计' },
          { key: 'areas', label: '产业面积' },
          { key: 'lands', label: '土地占比' },
          { key: 'ranks', label: '产值排行' },
        ]}
      />
      {tab === 'annual' && <StatTab config={annualConfig} geoOptions={geoOptions} />}
      {tab === 'areas' && <StatTab config={areasConfig} geoOptions={geoOptions} />}
      {tab === 'lands' && <StatTab config={landsConfig} geoOptions={geoOptions} />}
      {tab === 'ranks' && <StatTab config={ranksConfig} geoOptions={geoOptions} />}
    </Flex>
  )
}

/** 单页签通用实现:分页表 + 新增/编辑/删除(权限统一 censusSurvey)。 */
function StatTab<R extends { id: number }>({
  config,
  geoOptions,
}: {
  config: StatConfig<R>
  geoOptions: { value: number; label: string }[]
}) {
  const queryClient = useQueryClient()
  const queryKey = censusKeys.statTable(config.key)
  const list = usePagedQuery<R, Record<string, never>>({
    queryKey,
    initialFilters: {},
    initialPageSize: config.pageSize,
    fetch: (q, signal) => config.list(q, signal),
  })
  // 弹窗"地理域"下拉注入当前选项(字段配置为模块级静态,选项为运行时数据)
  const fields = config.fields.map((f) =>
    f.name === 'geographyId' ? { ...f, options: geoOptions } : f,
  )

  const [dlg, setDlg] = useState<{ row: R | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<R | null>(null)

  const save = useMutation({
    mutationFn: (values: FormValues) => config.save(config.toBody(values, dlg?.row ?? null)),
    onSuccess: () => {
      toast.success('保存成功')
      setDlg(null)
      void queryClient.invalidateQueries({ queryKey })
    },
  })

  const remove = useMutation({
    mutationFn: (id: number) => config.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const columns: ColumnsType<R> = [
    ...config.columns,
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <Flex gap={4}>
          <Can permission={PERMS.censusSurvey.edit}>
            <Button size="small" variant="text" onClick={() => setDlg({ row })}>
              编辑
            </Button>
          </Can>
          <Can permission={PERMS.censusSurvey.delete}>
            <Button size="small" color="danger" variant="text" onClick={() => setDeleteRow(row)}>
              删除
            </Button>
          </Can>
        </Flex>
      ),
    },
  ]

  return (
    <Flex vertical gap={16}>
      <Flex>
        <Can permission={PERMS.censusSurvey.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setDlg({ row: null })}
          >
            新增
          </Button>
        </Can>
      </Flex>
      {/* 产业面积页签原本隐藏分页脚,antd 对应 pagination={false} */}
      {config.key === 'areas' ? (
        <Card size="small">
          <AppTable<R>
            rows={list.rows}
            columns={columns}
            loading={list.isPending}
            pagination={false}
            scroll={{ x: 610 }}
          />
        </Card>
      ) : (
        <PagedTable<R>
          rows={list.rows}
          columns={columns}
          loading={list.isPending}
          page={list.page}
          pageSize={list.pageSize}
          total={list.total}
          onPageChange={(pg, ps) => {
            list.setPageSize(ps)
            list.setPage(pg)
          }}
        />
      )}

      {dlg && (
        <EntityFormDialog
          title={dlg.row ? '编辑统计数字' : '新增统计数字'}
          width={480}
          saving={save.isPending}
          fields={fields}
          values={config.toForm(dlg.row)}
          onSave={(values) => void save.mutateAsync(values)}
          onClose={() => setDlg(null)}
          extra={save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除「${config.deleteLabel(deleteRow)}」?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}

/** 数字字段取值:空串/null → null(后端 long? 可空)。 */
const num = (v: unknown): number | null =>
  v === null || v === '' || v === undefined ? null : Number(v)

const annualConfig: StatConfig<AnnualRow> = {
  key: 'annual-stats',
  label: '年度统计',
  pageSize: STAT_PAGE_SIZE,
  list: censusApi.stats.annual.list,
  save: censusApi.stats.annual.save,
  remove: censusApi.stats.annual.remove,
  columns: [
    {
      title: '地理域',
      dataIndex: 'geographyName',
      key: 'geographyName',
      width: 110,
      render: (_, row) => row.geographyName ?? '',
    },
    { title: '产业', dataIndex: 'industry', key: 'industry', width: 80 },
    { title: '年度', dataIndex: 'year', key: 'year', width: 70 },
    { title: '面积(亩)', dataIndex: 'area', key: 'area', width: 100 },
    { title: '产量(吨)', dataIndex: 'yield', key: 'yield', width: 100 },
    { title: '产值(万)', dataIndex: 'outputValue', key: 'outputValue', width: 100 },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 120,
      render: (_, row) => row.memo ?? '',
    },
  ],
  deleteLabel: (row) => `${row.industry}-${row.year}`,
  fields: [geoField, industryField, yearField, areaField, yieldField, outputField, memoField],
  toForm: (row) =>
    row
      ? {
          geographyId: row.geographyId ?? '',
          industry: row.industry,
          year: row.year,
          area: row.area,
          yield: row.yield,
          outputValue: row.outputValue,
          memo: row.memo ?? '',
        }
      : {
          geographyId: '',
          industry: '',
          year: new Date().getFullYear() - 1,
          area: null,
          yield: null,
          outputValue: null,
          memo: '',
        },
  toBody: (values, row) => ({
    id: row?.id ?? 0,
    geographyId: values.geographyId || null,
    industry: String(values.industry ?? ''),
    year: Number(values.year ?? 0),
    area: num(values.area),
    yield: num(values.yield),
    outputValue: num(values.outputValue),
    sortOrder: 0,
    memo: String(values.memo ?? ''),
  }),
}

const areasConfig: StatConfig<AreaRow> = {
  key: 'industrial-areas',
  label: '产业面积',
  pageSize: AREAS_PAGE_SIZE,
  list: censusApi.stats.areas.list,
  save: censusApi.stats.areas.save,
  remove: censusApi.stats.areas.remove,
  columns: [
    {
      title: '地理域',
      dataIndex: 'geographyName',
      key: 'geographyName',
      width: 120,
      render: (_, row) => row.geographyName ?? '',
    },
    { title: '产业', dataIndex: 'industry', key: 'industry', width: 100 },
    { title: '面积(亩)', dataIndex: 'area', key: 'area', width: 120 },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 140,
      render: (_, row) => row.memo ?? '',
    },
  ],
  deleteLabel: (row) => row.industry,
  fields: [geoField, industryField, areaField, memoField],
  toForm: (row) =>
    row
      ? {
          geographyId: row.geographyId ?? '',
          industry: row.industry,
          area: row.area,
          memo: row.memo ?? '',
        }
      : { geographyId: '', industry: '', area: null, memo: '' },
  toBody: (values, row) => ({
    id: row?.id ?? 0,
    geographyId: values.geographyId || null,
    industry: String(values.industry ?? ''),
    area: num(values.area),
    sortOrder: 0,
    memo: String(values.memo ?? ''),
  }),
}

const landsConfig: StatConfig<LandRow> = {
  key: 'land-proportions',
  label: '土地占比',
  pageSize: STAT_PAGE_SIZE,
  list: censusApi.stats.lands.list,
  save: censusApi.stats.lands.save,
  remove: censusApi.stats.lands.remove,
  columns: [
    { title: '镇名', dataIndex: 'townName', key: 'townName', width: 160 },
    { title: '面积(亩)', dataIndex: 'area', key: 'area', width: 140 },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 140,
      render: (_, row) => row.memo ?? '',
    },
  ],
  deleteLabel: (row) => row.townName,
  fields: [townField, areaField, memoField],
  toForm: (row) =>
    row
      ? { townName: row.townName, area: row.area, memo: row.memo ?? '' }
      : { townName: '', area: null, memo: '' },
  toBody: (values, row) => ({
    id: row?.id ?? 0,
    townName: String(values.townName ?? ''),
    area: num(values.area),
    sortOrder: 0,
    memo: String(values.memo ?? ''),
  }),
}

const ranksConfig: StatConfig<RankRow> = {
  key: 'output-rankings',
  label: '产值排行',
  pageSize: STAT_PAGE_SIZE,
  list: censusApi.stats.ranks.list,
  save: censusApi.stats.ranks.save,
  remove: censusApi.stats.ranks.remove,
  columns: [
    { title: '产业', dataIndex: 'industry', key: 'industry', width: 140 },
    { title: '产值(万)', dataIndex: 'outputValue', key: 'outputValue', width: 140 },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 140,
      render: (_, row) => row.memo ?? '',
    },
  ],
  deleteLabel: (row) => row.industry,
  fields: [industryField, outputField, memoField],
  toForm: (row) =>
    row
      ? { industry: row.industry, outputValue: row.outputValue, memo: row.memo ?? '' }
      : { industry: '', outputValue: null, memo: '' },
  toBody: (values, row) => ({
    id: row?.id ?? 0,
    industry: String(values.industry ?? ''),
    outputValue: num(values.outputValue),
    sortOrder: 0,
    memo: String(values.memo ?? ''),
  }),
}
