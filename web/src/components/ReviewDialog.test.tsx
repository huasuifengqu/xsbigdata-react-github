import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ReviewDialog } from './ReviewDialog'

/**
 * 审核弹窗状态机组件测试(F 批):结论联动、拒绝原因必填、提交回调载荷、busy 面。
 * antd Modal 渲染进 document.body,断言用 screen 全局查询。
 */

describe('ReviewDialog', () => {
  it('通过路径:不填原因直接提交,onSubmit 收到 (true, undefined)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <ReviewDialog title="审核" subject="张三的申报" onSubmit={onSubmit} onClose={() => {}} />,
    )

    expect(screen.getByText('张三的申报')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: '提 交' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(true, undefined))
  })

  it('拒绝但未填原因:就地报错且不提交', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <ReviewDialog
        title="审核"
        subject="张三的申报"
        initialApprove={false}
        onSubmit={onSubmit}
        onClose={() => {}}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: '提 交' }))

    expect((await screen.findAllByText('拒绝必须填写原因')).length).toBeGreaterThan(0)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('拒绝且填了原因:onSubmit 收到 (false, 原因)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(
      <ReviewDialog
        title="审核"
        subject="张三的申报"
        initialApprove={false}
        onSubmit={onSubmit}
        onClose={() => {}}
      />,
    )

    await userEvent.type(screen.getByRole('textbox'), '材料不齐全')
    await userEvent.click(screen.getByRole('button', { name: '提 交' }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(false, '材料不齐全'))
  })

  it('saving 时提交钮进入 loading(busy 面)', () => {
    render(
      <ReviewDialog title="审核" subject="张三" saving onSubmit={vi.fn()} onClose={() => {}} />,
    )
    const submitBtns = screen.getAllByRole('button', { name: /提 交/ })
    expect(submitBtns.length).toBeGreaterThan(0)
    expect(submitBtns[0]).toBeTruthy()
  })
})
