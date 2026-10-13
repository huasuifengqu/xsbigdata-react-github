import { censusApi, type EntityRow } from '@/api/census'

import { INDUSTRIES, PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { censusKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/**
 * 经营主体信息:30 字段大表单;表单模型外的字段(authentication/level/farmCode 等)
 * 按空值随提交体保留(后端以空串覆盖语义),编辑保存不"顺手保留旧值"。
 */
const fields = [
  { name: 'name', label: '主体名称', control: 'text', required: true },
  {
    name: 'geographyId',
    label: '地理域',
    control: 'select',
    options: [] as { value: number; label: string }[],
  },
  {
    name: 'industry',
    label: '产业',
    control: 'select',
    options: INDUSTRIES.map((i) => ({ value: i, label: i })),
  },
  { name: 'entityType', label: '主体类型', control: 'text', placeholder: '高新企业/龙头企业等' },
  { name: 'area', label: '面积(亩)', control: 'number' },
  { name: 'legalPerson', label: '法人', control: 'text' },
  { name: 'address', label: '地址', control: 'text' },
  { name: 'brand', label: '品牌', control: 'text' },
  { name: 'varieties', label: '种植品种', control: 'text' },
  { name: 'lon', label: '经度', control: 'number', precision: 6, min: -180, max: 180 },
  { name: 'lat', label: '纬度', control: 'number', precision: 6, min: -90, max: 90 },
  { name: 'seedYieldTotal', label: '种子产量', control: 'number' },
  { name: 'seedYieldUnit', label: '种子产量单位', control: 'text', placeholder: '公斤/吨' },
  { name: 'productYieldTotal', label: '产品产量', control: 'number' },
  { name: 'productYieldUnit', label: '产品产量单位', control: 'text', placeholder: '公斤/吨' },
  { name: 'seedSaleMoneyTotal', label: '种子销售额(万)', control: 'number' },
  { name: 'productSaleMoneyTotal', label: '产品销售额(万)', control: 'number' },
  { name: 'content', label: '介绍', control: 'textarea', rows: 3 },
  { name: 'memo', label: '备注', control: 'textarea' },
] as const

/** 编辑回填的表单模型骨架(未建模字段按空提交)。 */
function emptyForm(): Record<string, string | number | null> {
  return {
    name: '',
    geographyId: null,
    industry: '',
    entityType: '',
    area: null,
    legalPerson: '',
    address: '',
    brand: '',
    varieties: '',
    lon: null,
    lat: null,
    seedYieldTotal: null,
    seedYieldUnit: '',
    productYieldTotal: null,
    productYieldUnit: '',
    seedSaleMoneyTotal: null,
    productSaleMoneyTotal: null,
    content: '',
    memo: '',
    sortOrder: 0,
  }
}

export function EntityListPage() {
  const geoTree = useQuery({
    queryKey: censusKeys.geographyTree(),
    queryFn: ({ signal }) => censusApi.geographies.tree(signal),
  })
  const geoOptions = (geoTree.data ?? []).map((g) => ({ value: g.id, label: g.name }))
  const formFields = fields.map((f) =>
    f.name === 'geographyId' ? { ...f, options: geoOptions } : f,
  )

  const columns: ColumnsType<EntityRow> = [
    { title: '主体名称', dataIndex: 'name', key: 'name', width: 160 },
    {
      title: '地理域',
      dataIndex: 'geographyName',
      key: 'geographyName',
      width: 110,
      render: (_, row) => row.geographyName ?? '',
    },
    {
      title: '产业',
      dataIndex: 'industry',
      key: 'industry',
      width: 80,
      render: (_, row) => row.industry ?? '',
    },
    {
      title: '主体类型',
      dataIndex: 'entityType',
      key: 'entityType',
      width: 100,
      render: (_, row) => row.entityType ?? '',
    },
    {
      title: '面积(亩)',
      dataIndex: 'area',
      key: 'area',
      width: 90,
      render: (_, row) => row.area ?? '',
    },
    {
      title: '法人',
      dataIndex: 'legalPerson',
      key: 'legalPerson',
      width: 90,
      render: (_, row) => row.legalPerson ?? '',
    },
    {
      title: '地址',
      dataIndex: 'address',
      key: 'address',
      width: 180,
      render: (_, row) => row.address ?? '',
    },
    {
      title: '品牌',
      dataIndex: 'brand',
      key: 'brand',
      width: 100,
      render: (_, row) => row.brand ?? '',
    },
  ]

  return (
    <CrudListPage<EntityRow>
      queryKey={censusKeys.entities()}
      entityLabel="经营主体"
      keywordPlaceholder="主体名称/法人"
      filters={[
        { name: 'geographyId', label: '地理域', options: geoOptions, width: 160 },
        {
          name: 'industry',
          label: '产业',
          options: INDUSTRIES.map((i) => ({ value: i, label: i })),
        },
      ]}
      api={censusApi.entities}
      columns={columns}
      fields={formFields}
      perms={{
        add: PERMS.censusEntity.add,
        edit: PERMS.censusEntity.edit,
        delete: PERMS.censusEntity.delete,
      }}
      deleteLabel={(row) => `经营主体「${row.name}」`}
      formWidth={640}
      actionWidth={130}
      toForm={(row) => {
        if (!row) return emptyForm()
        const form = emptyForm()
        const overrides: Record<string, string | number | null> = {
          name: row.name,
          geographyId: row.geographyId,
          industry: row.industry ?? '',
          entityType: row.entityType ?? '',
          area: row.area,
          legalPerson: row.legalPerson ?? '',
          address: row.address ?? '',
          brand: row.brand ?? '',
          varieties: row.varieties ?? '',
          sortOrder: row.sortOrder,
          memo: row.memo ?? '',
        }
        // 行内同名字段覆盖骨架(经纬度/介绍等表单字段随行回填;未建模字段保持空)
        for (const [k, v] of Object.entries(overrides)) {
          if (k in form && v !== null) (form as Record<string, unknown>)[k] = v
        }
        return form
      }}
      toBody={(values) => ({ ...values })}
    />
  )
}
