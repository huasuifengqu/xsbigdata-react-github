// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from './ConfirmDialog'

/**
 * 通用确认弹窗(双端单点):警示条 + 取消/确认;busy 只锁确认与误关通道
 * (遮罩/Esc/右上角),不锁主动取消;确认按钮默认红实心「删除」。
 * Modal 内容随出现动效异步挂载,断言统一走 findBy* 等待挂载完成。
 */

type Props = Parameters<typeof ConfirmDialog>[0]

const baseProps: Props = {
  open: true,
  title: '删除设备',
  message: '删除后不可恢复,确认继续?',
  onClose: () => {},
  onConfirm: () => {},
}

describe('ConfirmDialog', () => {
  it('关闭态不渲染任何弹层', () => {
    render(createElement(ConfirmDialog, { ...baseProps, open: false }))
    expect(screen.queryByText('删除设备')).toBeNull()
    expect(screen.queryByText('删除后不可恢复,确认继续?')).toBeNull()
  })

  it('打开态:标题/警示文案/取消与确认(默认「删除」)齐备', async () => {
    render(createElement(ConfirmDialog, baseProps))
    expect(screen.getByText('删除设备')).toBeTruthy()
    expect(screen.getByText('删除后不可恢复,确认继续?')).toBeTruthy()
    expect(await screen.findByRole('button', { name: /取\s*消/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /删\s*除/ })).toBeTruthy()
  })

  it('点击取消走 onClose,点击确认执行 onConfirm', async () => {
    const onConfirm = vi.fn()
    const onClose = vi.fn()
    render(createElement(ConfirmDialog, { ...baseProps, onConfirm, onClose }))

    fireEvent.click(await screen.findByRole('button', { name: /取\s*消/ }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onConfirm).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: /删\s*除/ }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('busy 在途:确认按钮禁用,主动取消仍然可用', async () => {
    render(createElement(ConfirmDialog, { ...baseProps, busy: true }))
    expect(
      ((await screen.findByRole('button', { name: /删\s*除/ })) as HTMLButtonElement).disabled,
    ).toBe(true)
    expect((screen.getByRole('button', { name: /取\s*消/ }) as HTMLButtonElement).disabled).toBe(
      false,
    )
  })

  it('confirmText/confirmColor 覆写:非删除类操作换文案换配色', async () => {
    const onConfirm = vi.fn()
    render(
      createElement(ConfirmDialog, {
        ...baseProps,
        confirmText: '通过',
        confirmColor: 'primary',
        onConfirm,
      }),
    )
    const ok = (await screen.findByRole('button', { name: /通\s*过/ })) as HTMLButtonElement
    expect(ok.disabled).toBe(false)
    fireEvent.click(ok)
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})
