import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'

import type { NavItem } from '@shared/api/types'
import { MenuList } from './MenuList'

/**
 * 侧栏菜单树:目录/页面递归渲染、点击导航、当前路由选中。
 * MenuList 需要 Router 上下文(useLocation/useNavigate),MemoryRouter 包裹。
 */

const TREE: NavItem[] = [
  {
    key: 1,
    title: '环境监测',
    icon: null,
    path: null,
    children: [
      { key: 11, title: '监测大屏', icon: null, path: '/env/monitor', children: [] },
    ],
  },
  { key: 2, title: '工作台', icon: null, path: '/workbench', children: [] },
]

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <MenuList items={TREE} />
      <Routes>
        <Route path="/env/monitor" element={<div>监测页</div>} />
        <Route path="/workbench" element={<div>工作台页</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('MenuList', () => {
  it('目录与顶层页面标题渲染;子页面在目录内路由下展开可见', () => {
    renderAt('/workbench')
    expect(screen.getByText('环境监测')).toBeTruthy()
    expect(screen.getByText('工作台')).toBeTruthy()
    // 子页面默认折叠,当前路由位于其子树时挂载即展开
    renderAt('/env/monitor')
    expect(screen.getByText('监测大屏')).toBeTruthy()
  })

  it('当前路由页面带选中态(aria-selected)', () => {
    renderAt('/workbench')
    const item = screen.getByText('工作台').closest('li')
    expect(item?.className.includes('ant-menu-item-selected')).toBe(true)
  })

  it('点击目录展开后,点击子页面项导航', async () => {
    renderAt('/workbench')
    await userEvent.click(screen.getByText('环境监测'))
    await userEvent.click(screen.getByText('监测大屏'))
    expect(screen.getByText('监测页')).toBeTruthy()
  })
})
