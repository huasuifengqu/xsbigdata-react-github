import { censusApi, type EntityRow } from '@/api/census'

import { INDUSTRIES, PERMS } from '@/api/perms'

import { CrudListPage } from '@/components/crud/CrudListPage'

import { censusKeys } from '@shared/api/queries'

import { useQuery } from '@tanstack/react-query'

import type { ColumnsType } from 'antd/es/table'

/** 经营主体编辑时从列表回填全部表单字段。经纬度沿用旧库文本，保留原始精度。 */
const industryName = (raw: string | null) => INDUSTRIES[Number(raw) - 1] ?? raw ?? ''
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
  { name: 'lon', label: '经度', control: 'text' },
  { name: 'lat', label: '纬度', control: 'text' },
  { name: 'seedYieldTotal', label: '种子产量', control: 'number' },
  { name: 'seedYieldUnit', label: '种子产量单位', control: 'text', placeholder: '公斤/吨' },
  { name: 'productYieldTotal', label: '产品产量', control: 'number' },
  { name: 'productYieldUnit', label: '产品产量单位', control: 'text', placeholder: '公斤/吨' },
  { name: 'seedSaleMoneyTotal', label: '种子销售额(万)', control: 'number' },
  { name: 'productSaleMoneyTotal', label: '产品销售额(万)', control: 'number' },
  { name: 'farmCode', label: '农场编码或证书编号', control: 'text' },
  { name: 'awardingBodies', label: '颁证机构', control: 'text' },
  { name: 'showTime', label: '展示时间', control: 'text' },
  { name: 'authentication', label: '认证信息', control: 'text' },
  { name: 'level', label: '级别', control: 'text' },
  { name: 'seedSaleNumTotal', label: '种子销量', control: 'number' },
  { name: 'productSaleNumTotal', label: '产品销量', control: 'number' },
  { name: 'seedSaleNumUnit', label: '种子销量单位', control: 'text' },
  { name: 'productSaleNumUnit', label: '产品销量单位', control: 'text' },
  { name: 'content', label: '介绍', control: 'textarea', rows: 3 },
  { name: 'memo', label: '备注', control: 'textarea' },
] as const

/** 表单初值。 */
function emptyForm(): Record<string, string | number | null> {
  return {
    name: '',
    farmCode: '',
    awardingBodies: '',
    showTime: '',
    authentication: '',
    level: '',
    seedSaleNumTotal: null,
    productSaleNumTotal: null,
    seedSaleNumUnit: '',
    productSaleNumUnit: '',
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
      render: (_, row) => industryName(row.industry),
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
        return Object.fromEntries(
          Object.entries(emptyForm()).map(([key, fallback]) => [
            key,
            key === 'industry'
              ? industryName(row.industry)
              : (row[key as keyof typeof row] ?? fallback),
          ]),
        )
      }}
      toBody={(values, row) => ({
        ...values,
        industry:
          row && industryName(row.industry) === values.industry
            ? row.industry
            : (values.industry ?? null),
        updateDetails: true,
      })}
    />
  )
}
