import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { NavItem } from '@shared/api/types'

import { renderWithRouter } from '../test/renderWithRouter'

import { MenuList } from './MenuList'

/**
 * 侧栏菜单树:目录/页面递归渲染、点击导航、当前路由选中。
 * MenuList 消费 useLocation/useNavigate,经 renderWithRouter 挂在通配路由上;
 * 导航落地以菜单自身的选中态断言(aria-selected 跟随当前路由刷新)。
 */

const TREE: NavItem[] = [
  {
    key: 1,
    title: '环境监测',
    icon: null,
    path: null,
    children: [{ key: 11, title: '监测大屏', icon: null, path: '/env/monitor', children: [] }],
  },
  { key: 2, title: '工作台', icon: null, path: '/workbench', children: [] },
]

async function renderAt(path: string) {
  return renderWithRouter(<MenuList items={TREE} />, { path: '$', route: path })
}

describe('MenuList', () => {
  it('目录与顶层页面标题渲染', async () => {
    await renderAt('/workbench')
    expect(screen.getByText('环境监测')).toBeTruthy()
    expect(screen.getByText('工作台')).toBeTruthy()
  })

  it('初始地址位于目录子树时,子页面挂载即展开', async () => {
    await renderAt('/env/monitor')
    expect(screen.getByText('监测大屏')).toBeTruthy()
  })

  it('当前路由页面带选中态(aria-selected)', async () => {
    await renderAt('/workbench')
    const item = screen.getByText('工作台').closest('li')
    expect(item?.className.includes('ant-menu-item-selected')).toBe(true)
  })

  it('点击目录展开后,点击子页面项导航且选中态随路由切换', async () => {
    await renderAt('/workbench')
    await userEvent.click(screen.getByText('环境监测'))
    await userEvent.click(screen.getByText('监测大屏'))
    const item = screen.getByText('监测大屏').closest('li')
    expect(item?.className.includes('ant-menu-item-selected')).toBe(true)
  })
})
