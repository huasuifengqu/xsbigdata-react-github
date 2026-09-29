// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { App as AntdApp } from 'antd'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'

import { MessageBridge } from './MessageBridge'
import { toast } from './toast'

/**
 * 全局提示桥(R5-2 收编):MessageBridge 挂载时把 App.useApp().message 绑进 toast,
 * 卸载时解绑;实例未就绪时 toast 调用静默丢弃(理论竞态兜底)。
 */

function renderBridge() {
  return render(createElement(AntdApp, null, createElement(MessageBridge)))
}

describe('toast 全局提示桥', () => {
  it('实例未绑定时调用静默丢弃(不抛错)', () => {
    expect(() => toast.info('无人在听')).not.toThrow()
    expect(screen.queryByText('无人在听')).toBeNull()
  })

  it('桥挂载后 toast.success/error/warning/info 各档可见', async () => {
    renderBridge()
    act(() => {
      toast.success('保存成功')
      toast.error('保存失败')
      toast.warning('请注意')
      toast.info('已同步')
    })
    expect(await screen.findByText('保存成功')).toBeTruthy()
    expect(screen.getByText('保存失败')).toBeTruthy()
    expect(screen.getByText('请注意')).toBeTruthy()
    expect(screen.getByText('已同步')).toBeTruthy()
  })

  it('桥卸载即解绑:之后的调用静默丢弃', async () => {
    const { unmount } = renderBridge()
    unmount()
    act(() => {
      toast.success('人已走')
    })
    expect(screen.queryByText('人已走')).toBeNull()
  })
})
