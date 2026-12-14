import { useAuthStore } from '@/stores/auth'
import { censusApi, type CategoryNode, type PlantRow, type SurveyRow } from '@/api/census'
import { INDUSTRIES, PERMS } from '@/api/perms'
import { Can } from '@/components/Can'
import { EntityFormDialog, type FormField, type FormValues } from '@/components/EntityFormDialog'
import { PagedTable } from '@/components/PagedTable'
import { toast } from '@/stores/toast'
import { PlusOutlined, SearchOutlined } from '@ant-design/icons'
import { apiErrorMessage } from '@shared/api/http'
import { censusKeys } from '@shared/api/queries'
import { ConfirmDialog } from '@shared/components/ConfirmDialog'
import { toVarietyPlantBody, toVarietySurveyBody } from '@shared/domain/census'
import { usePagedQuery } from '@shared/hooks/usePagedQuery'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Button, Flex, Input, Table, Tabs } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { useState } from 'react'

type TabKey = 'survey' | 'plant' | 'category'

/** 分页口径(L-x6):普查/品种库两页签统一 20 行/页。 */
const VARIETY_PAGE_SIZE = 20

// 新增行的默认统计年(上一年)。模块加载时求值一次:oxlint 1.86 的渲染期纯度规则
// 禁止在渲染中调 new Date(跨年边界两次渲染默认值会漂移);跨年会话内该默认值
// 过期无实际影响——年份在表单中可改,保存走服务端校验
const DEFAULT_SURVEY_YEAR = new Date().getFullYear() - 1

const SURVEY_FIELDS: readonly FormField[] = [
  { name: 'geographyId', label: '地理域', control: 'select', options: [] },
  { name: 'plantItemId', label: '品种', control: 'select', options: [] },
  {
    name: 'industry',
    label: '产业',
    control: 'select',
    required: true,
    options: INDUSTRIES.map((i) => ({ value: i, label: i })),
  },
  { name: 'year', label: '年度', control: 'number', min: 2000, max: 2100 },
  { name: 'area', label: '面积(亩)', control: 'number', min: 0 },
  { name: 'yield', label: '产量(吨)', control: 'number', min: 0 },
  { name: 'outputValue', label: '产值(万)', control: 'number', min: 0 },
  { name: 'memo', label: '备注', control: 'textarea' },
]

const PLANT_FIELDS: readonly FormField[] = [
  { name: 'name', label: '品种名称', control: 'text', required: true },
  { name: 'categoryId', label: '类别', control: 'select', options: [] },
  { name: 'unitValue', label: '产值单位', control: 'text' },
  { name: 'unitYield', label: '产量单位', control: 'text' },
  { name: 'sortOrder', label: '排序', control: 'number', precision: 0 },
  { name: 'year', label: '基准年度', control: 'number', min: 2000, max: 2100 },
  { name: 'outputValue', label: '产值(万)', control: 'number', min: 0 },
  { name: 'yield', label: '产量(吨)', control: 'number', min: 0 },
  { name: 'memo', label: '备注', control: 'textarea' },
]

/** 普查、品种和类别维护。 */
export function VarietyPage() {
  const canCatalog = useAuthStore((s) => s.me?.permissions.includes(PERMS.censusCatalog.list))
  const [tab, setTab] = useState<TabKey>('survey')
  return (
    <Flex vertical gap={16}>
      <Tabs
        activeKey={tab}
        onChange={(v) => setTab(v as TabKey)}
        items={[
          { key: 'survey', label: '品种普查' },
          ...(canCatalog
            ? [
                { key: 'plant', label: '品种库' },
                { key: 'category', label: '品种类别' },
              ]
            : []),
        ]}
      />
      {!canCatalog || tab === 'survey' ? (
        <SurveyTab />
      ) : tab === 'plant' ? (
        <PlantTab />
      ) : (
        <CategoryTab />
      )}
    </Flex>
  )
}

/** 品种普查页签:地理域/品种/产业/年度 + 面积产量产值。 */
function SurveyTab() {
  const queryClient = useQueryClient()
  const list = usePagedQuery<SurveyRow, Record<string, never>>({
    queryKey: censusKeys.varietySurveys(),
    initialFilters: {},
    initialPageSize: VARIETY_PAGE_SIZE,
    fetch: (q, signal) => censusApi.surveys.list(q, signal),
  })
  const geoTree = useQuery({
    queryKey: censusKeys.geographyTree(),
    queryFn: ({ signal }) => censusApi.geographies.tree(signal),
  })
  const plantItems = useQuery({
    queryKey: censusKeys.plantItems(),
    queryFn: ({ signal }) => censusApi.plants.items(signal),
  })
  const geoOptions = (geoTree.data ?? []).map((g) => ({ value: g.id, label: g.name }))
  const plantOptions = (plantItems.data ?? []).map((p) => ({ value: p.id, label: p.name }))
  const surveyFields = SURVEY_FIELDS.map((f) =>
    f.name === 'geographyId'
      ? { ...f, options: geoOptions }
      : f.name === 'plantItemId'
        ? { ...f, options: plantOptions }
        : f,
  )

  const [dlg, setDlg] = useState<{ row: SurveyRow | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<SurveyRow | null>(null)

  const save = useMutation({
    // body 组装收敛到 @shared/domain/census(R3-3),页面只做编排(id=0 新增/行 id 编辑)
    mutationFn: (values: FormValues) =>
      censusApi.surveys.save(toVarietySurveyBody(values, dlg?.row ? dlg.row.id : 0)),
    onSuccess: () => {
      toast.success('保存成功')
      setDlg(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.varietySurveys() })
    },
  })

  const remove = useMutation({
    mutationFn: (id: number) => censusApi.surveys.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.varietySurveys() })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const columns: ColumnsType<SurveyRow> = [
    {
      title: '地理域',
      dataIndex: 'geographyName',
      key: 'geographyName',
      width: 110,
      render: (_, row) => row.geographyName ?? '',
    },
    {
      title: '品种',
      dataIndex: 'plantItemName',
      key: 'plantItemName',
      width: 110,
      render: (_, row) => row.plantItemName ?? '',
    },
    { title: '产业', dataIndex: 'industry', key: 'industry', width: 80 },
    { title: '年度', dataIndex: 'year', key: 'year', width: 70 },
    { title: '面积(亩)', dataIndex: 'area', key: 'area', width: 90 },
    { title: '产量(吨)', dataIndex: 'yield', key: 'yield', width: 90 },
    { title: '产值(万)', dataIndex: 'outputValue', key: 'outputValue', width: 90 },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 110,
      render: (_, row) => row.memo ?? '',
    },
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
            新增品种普查
          </Button>
        </Can>
      </Flex>
      <PagedTable<SurveyRow>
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

      {dlg && (
        <EntityFormDialog
          title={dlg.row ? '编辑品种普查' : '新增品种普查'}
          width={480}
          saving={save.isPending}
          fields={surveyFields}
          values={
            dlg.row
              ? {
                  geographyId: dlg.row.geographyId ?? '',
                  plantItemId: dlg.row.plantItemId ?? '',
                  industry: dlg.row.industry,
                  year: dlg.row.year,
                  area: dlg.row.area,
                  yield: dlg.row.yield,
                  outputValue: dlg.row.outputValue,
                  memo: dlg.row.memo ?? '',
                }
              : {
                  geographyId: '',
                  plantItemId: '',
                  industry: '',
                  year: DEFAULT_SURVEY_YEAR,
                  area: null,
                  yield: null,
                  outputValue: null,
                  memo: '',
                }
          }
          onSave={(values) => save.mutate(values)}
          onClose={() => setDlg(null)}
          extra={save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除「${deleteRow.plantItemName ?? deleteRow.industry}」?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}

/** 品种库页签:关键词筛选 + upsert(保存后刷新品种下拉选项)。 */
function useCategories() {
  return useQuery({
    queryKey: censusKeys.categories(),
    queryFn: ({ signal }) => censusApi.categories.list(signal),
  })
}

function CategoryTab() {
  const q = useCategories()
  const rows = q.data ?? []
  const client = useQueryClient()
  const [dlg, setDlg] = useState<{ row: CategoryNode | null } | null>(null)
  const [pending, setPending] = useState<CategoryNode | null>(null)
  const reload = () => {
    void client.invalidateQueries({ queryKey: censusKeys.categories() })
    void client.invalidateQueries({ queryKey: censusKeys.plants() })
  }
  const save = useMutation({
    mutationFn: (v: FormValues) =>
      censusApi.categories.save({
        ...v,
        id: dlg?.row?.id ?? 0,
        parentId: v.parentId || null,
        sortOrder: Number(v.sortOrder ?? 0),
      }),
    onSuccess: () => {
      setDlg(null)
      reload()
      toast.success('类别已保存')
    },
  })
  const remove = useMutation({
    mutationFn: censusApi.categories.remove,
    onSuccess: () => {
      setPending(null)
      reload()
      toast.success('类别已删除')
    },
    onError: (e) => {
      setPending(null)
      toast.error(apiErrorMessage(e))
    },
  })
  const row = dlg?.row
  return (
    <Flex vertical gap={12}>
      <Can permission={PERMS.censusCatalog.add}>
        <Button
          style={{ alignSelf: 'end' }}
          type="primary"
          onClick={() => {
            save.reset()
            setDlg({ row: null })
          }}
        >
          新增类别
        </Button>
      </Can>
      {q.isError && <Alert type="error" title={apiErrorMessage(q.error)} />}
      <Table<CategoryNode>
        rowKey="id"
        loading={q.isPending}
        dataSource={rows}
        columns={[
          { title: '类别名称', dataIndex: 'name' },
          {
            title: '上级类别',
            render: (_, r) => rows.find((p) => p.id === r.parentId)?.name ?? '顶级',
          },
          { title: '排序', dataIndex: 'sortOrder' },
          {
            title: '操作',
            render: (_, r) => (
              <Flex gap={8}>
                <Can permission={PERMS.censusCatalog.add}>
                  <Can permission={PERMS.censusCatalog.edit}>
                    <Button
                      size="small"
                      onClick={() => {
                        save.reset()
                        setDlg({ row: r })
                      }}
                    >
                      编辑
                    </Button>
                  </Can>
                </Can>
                <Can permission={PERMS.censusCatalog.delete}>
                  <Button danger size="small" onClick={() => setPending(r)}>
                    删除
                  </Button>
                </Can>
              </Flex>
            ),
          },
        ]}
      />
      {dlg && (
        <EntityFormDialog
          title={row ? '编辑类别' : '新增类别'}
          width={480}
          saving={save.isPending}
          fields={[
            { name: 'name', label: '类别名称', control: 'text', required: true },
            {
              name: 'parentId',
              label: '上级类别',
              control: 'select',
              options: [
                { value: 0, label: '顶级' },
                ...rows
                  .filter((r) => r.id !== row?.id)
                  .map((r) => ({ label: r.name, value: r.id })),
              ],
            },
            { name: 'sortOrder', label: '排序', control: 'number', precision: 0 },
            { name: 'isLeaf', label: '末级类别', control: 'switch' },
          ]}
          values={{
            name: row?.name ?? '',
            parentId: row?.parentId ?? 0,
            sortOrder: row?.sortOrder ?? 0,
            isLeaf: row?.isLeaf ?? true,
          }}
          onClose={() => setDlg(null)}
          onSave={(v) => save.mutate(v)}
          extra={save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        />
      )}
      {pending && (
        <ConfirmDialog
          open
          title="删除类别"
          message={`确认删除「${pending.name}」？`}
          onConfirm={() => remove.mutate(pending.id)}
          busy={remove.isPending}
          onClose={() => setPending(null)}
        />
      )}
    </Flex>
  )
}
function PlantTab() {
  const categories = useCategories()
  const queryClient = useQueryClient()
  const [keyword, setKeyword] = useState('')
  const list = usePagedQuery<PlantRow, { keyword: string }>({
    queryKey: censusKeys.plants(),
    initialFilters: { keyword: '' },
    initialPageSize: VARIETY_PAGE_SIZE,
    fetch: (q, signal) => censusApi.plants.list(q, signal),
  })

  const [dlg, setDlg] = useState<{ row: PlantRow | null } | null>(null)
  const [deleteRow, setDeleteRow] = useState<PlantRow | null>(null)

  const save = useMutation({
    // body 组装收敛到 @shared/domain/census(R3-3),页面只做编排(id=0 新增/行 id 编辑)
    mutationFn: (values: FormValues) =>
      censusApi.plants.save(toVarietyPlantBody(values, dlg?.row ? dlg.row.id : 0)),
    onSuccess: () => {
      toast.success('保存成功')
      setDlg(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.plants() })
    },
  })

  const remove = useMutation({
    mutationFn: (id: number) => censusApi.plants.remove(id),
    onSuccess: () => {
      toast.success('删除成功')
      setDeleteRow(null)
      void queryClient.invalidateQueries({ queryKey: censusKeys.plants() })
    },
    onError: (e) => {
      toast.error(apiErrorMessage(e))
      setDeleteRow(null)
    },
  })

  const columns: ColumnsType<PlantRow> = [
    { title: '品种名称', dataIndex: 'name', key: 'name', width: 140 },
    {
      title: '类别',
      dataIndex: 'categoryName',
      key: 'categoryName',
      width: 110,
      render: (_, row) => row.categoryName ?? '',
    },
    {
      title: '基准年度',
      dataIndex: 'year',
      key: 'year',
      width: 90,
      render: (_, row) => row.year ?? '',
    },
    {
      title: '产值(万)',
      dataIndex: 'outputValue',
      key: 'outputValue',
      width: 100,
      render: (_, row) => row.outputValue ?? '',
    },
    {
      title: '产量(吨)',
      dataIndex: 'yield',
      key: 'yield',
      width: 100,
      render: (_, row) => row.yield ?? '',
    },
    {
      title: '备注',
      dataIndex: 'memo',
      key: 'memo',
      width: 110,
      render: (_, row) => row.memo ?? '',
    },
    {
      title: '操作',
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <Flex gap={4}>
          <Can permission={PERMS.censusCatalog.edit}>
            <Button size="small" variant="text" onClick={() => setDlg({ row })}>
              编辑
            </Button>
          </Can>
          <Can permission={PERMS.censusCatalog.delete}>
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
      <Flex align="center" gap={8}>
        <Input
          size="small"
          style={{ width: 220 }}
          placeholder="品种名称"
          prefix={<SearchOutlined />}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onPressEnter={() => list.commit({ keyword })}
          allowClear
        />
        <Button onClick={() => list.commit({ keyword })}>查询</Button>
        <Can permission={PERMS.censusCatalog.add}>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            style={{ marginInlineStart: 'auto' }}
            onClick={() => setDlg({ row: null })}
          >
            新增品种
          </Button>
        </Can>
      </Flex>
      <PagedTable<PlantRow>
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

      {dlg && (
        <EntityFormDialog
          title={dlg.row ? '编辑品种' : '新增品种'}
          width={480}
          saving={save.isPending}
          fields={PLANT_FIELDS.map((f) =>
            f.name === 'categoryId'
              ? {
                  ...f,
                  options: [
                    { value: 0, label: '未分类' },
                    ...(categories.data ?? []).map((r) => ({ value: r.id, label: r.name })),
                  ],
                }
              : f,
          )}
          values={
            dlg.row
              ? {
                  name: dlg.row.name,
                  categoryId: dlg.row.categoryId ?? 0,
                  unitValue: dlg.row.unitValue ?? '',
                  unitYield: dlg.row.unitYield ?? '',
                  sortOrder: dlg.row.sortOrder,
                  year: dlg.row.year,
                  outputValue: dlg.row.outputValue,
                  yield: dlg.row.yield,
                  memo: dlg.row.memo ?? '',
                }
              : {
                  name: '',
                  categoryId: 0,
                  unitValue: '',
                  unitYield: '',
                  sortOrder: 0,
                  year: null,
                  outputValue: null,
                  yield: null,
                  memo: '',
                }
          }
          onSave={(values) => save.mutate(values)}
          onClose={() => setDlg(null)}
          extra={save.isError && <Alert type="error" title={apiErrorMessage(save.error)} />}
        />
      )}

      {deleteRow && (
        <ConfirmDialog
          open
          title="删除确认"
          message={`确认删除「${deleteRow.name}」?`}
          busy={remove.isPending}
          onClose={() => setDeleteRow(null)}
          onConfirm={() => void remove.mutateAsync(deleteRow.id)}
        />
      )}
    </Flex>
  )
}
