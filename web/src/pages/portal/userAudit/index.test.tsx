import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConfigProvider } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { PortalUserAuditPage } from './index'

/**
 * 门户账号审核页(批次 A1 前端配套):专家授予勾选随审核提交;
 * Expert 行不再出现勾选(已授予);Personal 行勾选随"通过"结论显示。
 * portalAdminApi 模块级 mock;Can 权限经 auth store 注入。
 */

const mocks = vi.hoisted(() => ({
  review: vi.fn(),
  list: vi.fn(),
}))

vi.mock('@/api/portalAdmin', () => ({
  portalAdminApi: {
    users: {
      list: mocks.list,
      review: mocks.review,
    },
  },
}))

vi.mock('@/stores/toast', () => ({
  toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() },
}))

import { useAuthStore } from '@/stores/auth'

const ROW_BASE = {
  mobilePhone: '13801380000',
  companyName: null,
  rejectReason: null,
  createTime: '2026-09-29 08:00:00',
}

function mockRows(rows: Array<Record<string, unknown>>) {
  mocks.list.mockResolvedValue({ items: rows, total: rows.length, pageSize: 15 })
}

function renderPage() {
  useAuthStore.setState({
    me: {
      user: { id: 1, username: 'admin', displayName: '管理员', roles: ['超级管理员'] },
      permissions: ['portalUser:audit'],
      menus: [],
      scope: { scopeAll: true, bases: [], currentBaseId: null },
    },
  } as never)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ConfigProvider locale={zhCN}>
      <QueryClientProvider client={client}>
        <PortalUserAuditPage />
      </QueryClientProvider>
    </ConfigProvider>,
  )
}

beforeEach(() => {
  mocks.review.mockReset()
  mocks.review.mockResolvedValue(undefined)
  mocks.list.mockReset()
})

describe('门户账号审核页 GrantExpert', () => {
  it('Personal 行:通过时可勾选授予专家,提交体携带 grantExpert', async () => {
    mockRows([
      {
        ...ROW_BASE,
        id: 7,
        loginName: 'puser-a',
        customerName: '甲',
        level: 'Personal',
        status: 'Pending',
      },
    ])
    renderPage()
    await waitFor(() => expect(screen.getByText('puser-a')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '审核' }))
    expect(await screen.findByText('审核门户账号')).toBeTruthy()

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement
    expect(checkbox.checked).toBe(false)
    await userEvent.click(checkbox)
    expect(checkbox.checked).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: '提 交' }))
    await waitFor(() =>
      expect(mocks.review).toHaveBeenCalledWith(7, {
        approve: true,
        reason: undefined,
        grantExpert: true,
      }),
    )
  })

  it('Expert 行:不再出现授予勾选', async () => {
    mockRows([
      {
        ...ROW_BASE,
        id: 8,
        loginName: 'expert-a',
        customerName: '乙',
        level: 'Expert',
        status: 'Pending',
      },
    ])
    renderPage()
    await waitFor(() => expect(screen.getByText('expert-a')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '审核' }))
    expect(await screen.findByText('审核门户账号')).toBeTruthy()
    expect(screen.getByText('通过')).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('结论切到"拒绝"时隐藏授予勾选', async () => {
    mockRows([
      {
        ...ROW_BASE,
        id: 9,
        loginName: 'puser-b',
        customerName: '丙',
        level: 'Personal',
        status: 'Pending',
      },
    ])
    renderPage()
    await waitFor(() => expect(screen.getByText('puser-b')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '审核' }))
    await screen.findByText('审核门户账号')
    expect(screen.getByRole('checkbox')).toBeTruthy()

    await userEvent.click(screen.getByText('拒绝'))
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})
