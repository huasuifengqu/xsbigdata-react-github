import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { useAuthStore } from '../stores/auth'

import { Can } from './Can'

/**
 * 按钮级权限容器:无权限码/未加载渲染 null;有权限码渲染子树。
 * zustand store 直接 setState 注入登录态(组件只订阅 permissions)。
 */

function loginAs(permissions: string[]) {
  useAuthStore.setState({
    me: {
      user: { id: 1, username: 'admin', displayName: '管理员', roles: [] },
      permissions,
      menus: [],
      scope: { scopeAll: true, bases: [], currentBaseId: null },
    },
  } as never)
}

describe('Can', () => {
  it('有权限码渲染子树', () => {
    loginAs(['user:add'])
    render(
      <Can permission="user:add">
        <button>新增用户</button>
      </Can>,
    )
    expect(screen.getByRole('button', { name: '新增用户' })).toBeTruthy()
  })

  it('无权限码渲染 null', () => {
    loginAs(['user:list'])
    render(
      <Can permission="user:add">
        <button>新增用户</button>
      </Can>,
    )
    expect(screen.queryByRole('button', { name: '新增用户' })).toBeNull()
  })

  it('me 未加载(匿名)渲染 null——权限判定不可信时宁可不显示', () => {
    useAuthStore.setState({ me: null } as never)
    render(
      <Can permission="user:add">
        <button>新增用户</button>
      </Can>,
    )
    expect(screen.queryByRole('button', { name: '新增用户' })).toBeNull()
  })
})
