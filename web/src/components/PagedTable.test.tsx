import { ApiError } from '@shared/api/http'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { PagedTable } from './PagedTable'

/**
 * 服务端分页表格统一壳:行渲染 + "共 N 条" + 受控分页回调 + 错误态降级。
 */

type Row = { id: number; name: string }

const COLUMNS = [{ title: '名称', dataIndex: 'name', key: 'name' }]

const base = {
  page: 1,
  pageSize: 10,
  total: 12,
  onPageChange: vi.fn(),
}

describe('PagedTable', () => {
  it('行数据渲染 + 总数文案', () => {
    render(
      <PagedTable<Row>
        {...base}
        rows={[
          { id: 1, name: '甲传感' },
          { id: 2, name: '乙传感' },
        ]}
        columns={COLUMNS}
      />,
    )
    expect(screen.getByText('甲传感')).toBeTruthy()
    expect(screen.getByText('乙传感')).toBeTruthy()
    expect(screen.getByText('共 12 条')).toBeTruthy()
  })

  it('showError + ApiError → 整体降级为错误 Alert(透传服务端文案)', () => {
    render(
      <PagedTable<Row>
        {...base}
        rows={[]}
        columns={COLUMNS}
        error={new ApiError(500, '加载失败,请稍后重试')}
        showError
      />,
    )
    expect(screen.getByText('加载失败,请稍后重试')).toBeTruthy()
    expect(screen.queryByText('甲传感')).toBeNull()
  })

  it('showError + 非 ApiError → 落兜底文案', () => {
    render(
      <PagedTable<Row>
        {...base}
        rows={[]}
        columns={COLUMNS}
        error={{ message: 'boom' }}
        showError
      />,
    )
    expect(screen.getByText('加载失败')).toBeTruthy()
    expect(screen.queryByText('甲传感')).toBeNull()
  })

  it('点第 2 页触发 onPageChange(2, pageSize)', async () => {
    const onPageChange = vi.fn()
    render(
      <PagedTable<Row>
        {...base}
        onPageChange={onPageChange}
        rows={Array.from({ length: 10 }, (_, i) => ({ id: i + 1, name: `行${i + 1}` }))}
        columns={COLUMNS}
      />,
    )
    // antd 6.7 分页:title 落在 li 上,真正可点击的是内部 a[role=button][aria-label="Page 2"]
    const page2 = screen.getByRole('button', { name: 'Page 2' })
    await userEvent.click(page2)
    await waitFor(() => expect(onPageChange).toHaveBeenCalledWith(2, 10))
  })
})
