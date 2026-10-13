import type { TwoFactorSetup } from '@shared/api/contracts/guards/auth.guards'
import { ApiError } from '@shared/api/http'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { authApi } from '../api/auth'
import { renderPage } from '../test/ui'
import { setupTicketExpired, TwoFactorDialog } from './TwoFactorDialog'

/**
 * 两步验证弹窗直测。要钉的口径:
 * ① 两态渲染:未启用 → 绑定向导(QRCode active + Base32 手工录入串兜底);已启用 → 状态展示 + 关闭表单;
 * ② 向导全流程:确认成功后恢复码一次性展示(10 组、警示文案在场),完成后弹窗收口;
 * ③ QRCode expired 映射:4.5 分钟节拍判旧(谓词单测钉阈值),onRefresh 原位重铸 setupTicket;
 * ④ 绑定会话死透(TwoFactorSetupSessionInvalid 机器码):原位重铸新票,不靠文案子串判分支;
 * ⑤ 服务端"已启用即拒 setup"(重绑闸,防双标签页陈旧态):错误文案原样透出且状态查询回刷;
 * ⑥ 自助关闭必须带当前登录密码,失败文案原样透出,成功后状态回刷为未开启;
 * ⑦ 绑定确认必须带当前登录密码(审查修复 M-1,与关闭侧同款闸):空密码按钮禁用不发请求,
 *    密码随请求体发送,服务端密码错文案原样透出且不触发换票。
 * QRCode 以画布渲染,jsdom 无 canvas 实现——以桩替换并透传 status 与 onRefresh,
 * 向导的断言走密钥文本、data-status 与流程按钮。
 */

vi.mock('antd', async (importOriginal) => {
  const antd = await importOriginal<typeof import('antd')>()
  // stub 透传 status 与 onRefresh:expired 分支(换票重扫)在 jsdom 无 canvas 下的唯一可观察面
  return {
    ...antd,
    QRCode: ({ status, onRefresh }: { status?: string; onRefresh?: () => void }) => (
      <div data-testid="qr-stub" data-status={status ?? 'active'}>
        <button type="button" onClick={onRefresh}>
          换一张
        </button>
      </div>
    ),
  }
})

const setupFixture: TwoFactorSetup = {
  setupTicket: 'ticket-1',
  otpauthUri: 'otpauth://totp/%E9%94%A1%E5%B1%B1%E5%86%9C%E4%B8%9A:op01?secret=AAAQEAYE',
  secretBase32: 'AAAQEAYE',
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

function open() {
  return renderPage(<TwoFactorDialog open onClose={() => {}} />)
}

function mockStatus(enabled: boolean) {
  return vi.spyOn(authApi, 'twoFactorStatus').mockResolvedValue({ enabled })
}

async function fillOtp(code: string) {
  // antd OTP 分格监听 onInput(聚合计六格全满才上抛):fireEvent.input 走真路径
  const cells = screen.getAllByRole('textbox')
  for (const [i, ch] of code.split('').entries())
    fireEvent.input(cells[i]!, { target: { value: ch } })
}

describe('setupTicketExpired(绑定票判旧谓词)', () => {
  it('4.5 分钟节拍内为 active,越过即 expired', () => {
    expect(setupTicketExpired(1000, 1000 + 4.5 * 60_000)).toBe(false)
    expect(setupTicketExpired(1000, 1000 + 4.5 * 60_000 + 1)).toBe(true)
  })
})

describe('TwoFactorDialog', () => {
  it('未启用态:打开即铸绑定会话,QRCode active 且手工录入串在场', async () => {
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    mockStatus(false)
    open()

    await waitFor(() => expect(setup).toHaveBeenCalled())
    expect(await screen.findByTestId('qr-stub')).toBeTruthy()
    // 新票在有效节拍内:QRCode 处于 active 态(expired 到位由谓词用例钉阈值)
    expect(screen.getByTestId('qr-stub').getAttribute('data-status')).toBe('active')
    // 手工录入串在场(扫码失败的兜底通道)
    expect(screen.getByText('AAAQEAYE')).toBeTruthy()
    expect(screen.getByText('扫码')).toBeTruthy()
  })

  it('已启用态:状态展示 + 关闭表单,空密码不发请求', async () => {
    const disable = vi.spyOn(authApi, 'twoFactorDisable')
    mockStatus(true)
    open()

    expect(await screen.findByText('两步验证已开启')).toBeTruthy()
    const okButton = screen.getByRole('button', { name: '确认关闭' })
    expect((okButton as HTMLButtonElement).disabled).toBe(true)
    expect(disable).not.toHaveBeenCalled()
  })

  it('向导全流程:确认成功后恢复码一次性展示(10 组 + 警示),完成后弹窗收口', async () => {
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    const confirm = vi.spyOn(authApi, 'twoFactorConfirm').mockResolvedValue({
      recoveryCodes: Array.from({ length: 10 }, (_, i) => `AAAA-BBBB-CCCC-DD0${i}`),
    })
    mockStatus(false)
    const onClose = vi.fn()
    renderPage(<TwoFactorDialog open onClose={onClose} />)

    await waitFor(() => expect(setup).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: '下一步' }))
    // 确认步须带当前登录密码(审查修复 M-1):密码随请求体一并发送
    await userEvent.type(screen.getByLabelText('登录密码'), 'right-pass')
    await fillOtp('654321')
    fireEvent.click(screen.getByRole('button', { name: '确认开启' }))
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('ticket-1', '654321', 'right-pass'))

    // 恢复码一次性:10 组 + 警示在场
    expect(await screen.findByText('请立即保存恢复码')).toBeTruthy()
    expect(screen.getAllByText(/AAAA-BBBB-CCCC-DD0\d/)).toHaveLength(10)

    // 复制全部:十组以换行拼接写入剪贴板(生产 https 安全上下文;jsdom 无 clipboard 以桩替)
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    fireEvent.click(screen.getByRole('button', { name: '复制全部' }))
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        Array.from({ length: 10 }, (_, i) => `AAAA-BBBB-CCCC-DD0${i}`).join('\n'),
      ),
    )
    delete (navigator as { clipboard?: unknown }).clipboard

    fireEvent.click(screen.getByRole('button', { name: '我已保存,完成绑定' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('绑定确认必须带登录密码:密码为空时按钮禁用不发请求,补录后放行', async () => {
    const confirm = vi.spyOn(authApi, 'twoFactorConfirm')
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    mockStatus(false)
    open()

    await waitFor(() => expect(setup).toHaveBeenCalled())
    fireEvent.click(await screen.findByRole('button', { name: '下一步' }))
    await fillOtp('654321')
    const okButton = screen.getByRole('button', { name: '确认开启' })
    // 密码未填:提交守卫拦下,不发作弊请求
    expect((okButton as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(okButton)
    expect(confirm).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('登录密码'), 'right-pass')
    expect((screen.getByRole('button', { name: '确认开启' }) as HTMLButtonElement).disabled).toBe(
      false,
    )
  })

  it('确认密码错:服务端"登录密码不正确"文案原样透出且不触发换票', async () => {
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    vi.spyOn(authApi, 'twoFactorConfirm').mockRejectedValue(new ApiError(200, '登录密码不正确'))
    mockStatus(false)
    open()

    await waitFor(() => expect(setup).toHaveBeenCalledTimes(1))
    fireEvent.click(await screen.findByRole('button', { name: '下一步' }))
    await userEvent.type(screen.getByLabelText('登录密码'), 'wrong-pass')
    await fillOtp('654321')
    fireEvent.click(screen.getByRole('button', { name: '确认开启' }))
    expect(await screen.findByText('登录密码不正确')).toBeTruthy()
    // 密码错与绑定会话死透是两条分支:不走换票重铸(setup 只调过一次)
    expect(setup).toHaveBeenCalledTimes(1)
  })

  it('绑定会话已死(TwoFactorSetupSessionInvalid 机器码):原位重铸新票,不靠文案子串判分支', async () => {
    // 第一次 setup 成功 → confirm 撞会话失效机器码 → onError 原位重铸(第二次 setup)
    const setup = vi
      .spyOn(authApi, 'twoFactorSetup')
      .mockResolvedValueOnce(setupFixture)
      .mockResolvedValueOnce({ ...setupFixture, setupTicket: 'ticket-2' })
    vi.spyOn(authApi, 'twoFactorConfirm').mockRejectedValue(
      new ApiError(200, '绑定会话已过期或不存在,请重新开始绑定', 'TwoFactorSetupSessionInvalid'),
    )
    mockStatus(false)
    open()

    await waitFor(() => expect(setup).toHaveBeenCalledTimes(1))
    fireEvent.click(await screen.findByRole('button', { name: '下一步' }))
    await userEvent.type(screen.getByLabelText('登录密码'), 'right-pass')
    await fillOtp('654321')
    fireEvent.click(screen.getByRole('button', { name: '确认开启' }))

    await waitFor(() => expect(setup).toHaveBeenCalledTimes(2))
    // 换票回到扫码步且新票 active
    expect(await screen.findByTestId('qr-stub')).toBeTruthy()
    await waitFor(() =>
      expect(screen.getByTestId('qr-stub').getAttribute('data-status')).toBe('active'),
    )
  })

  it('QRCode expired 映射与重铸:越过节拍切 expired,onRefresh 换新票回 active', async () => {
    // 只假 interval 与 Date:waitFor 的轮询走真实 setTimeout 不受牵连,
    // 节拍 interval 与 Date.now 对表随 advanceTimersByTimeAsync 推进
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    mockStatus(false)
    open()

    // 打开即铸(react-query/mutation 的 promise 微任务随假时钟推进落地)
    await vi.advanceTimersByTimeAsync(0)
    await waitFor(() => expect(setup).toHaveBeenCalledTimes(1))
    expect(screen.getByTestId('qr-stub').getAttribute('data-status')).toBe('active')

    // 推过 4.5 分钟节拍:interval 一跳即把 QRCode 打到 expired 态
    await vi.advanceTimersByTimeAsync(4.5 * 60_000 + 15_000)
    await waitFor(() =>
      expect(screen.getByTestId('qr-stub').getAttribute('data-status')).toBe('expired'),
    )

    // onRefresh 原位重铸:同一 mutation 再发,新票落位回 active
    fireEvent.click(screen.getByRole('button', { name: '换一张' }))
    await vi.advanceTimersByTimeAsync(0)
    await waitFor(() => expect(setup).toHaveBeenCalledTimes(2))
    await waitFor(() =>
      expect(screen.getByTestId('qr-stub').getAttribute('data-status')).toBe('active'),
    )
  })

  it('服务端拒绝 setup(重绑闸):错误透出且状态查询被回刷,界面纠正回已开启', async () => {
    // 陈旧缓存的形态:共享键还停在"未启用"(首查),服务端实际已启用(另一标签页开的)。
    // 回刷的第二次取数用受控 promise 钉住时序——错误文案的展示窗口就是 refetch 在途期,
    // 不钉住的话 mock 立即 resolve 会与渲染合批,文案一闪而过无从断言
    const status = vi.spyOn(authApi, 'twoFactorStatus').mockResolvedValueOnce({ enabled: false })
    let releaseSecond: (v: { enabled: boolean }) => void = () => {}
    status.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseSecond = resolve
        }),
    )
    vi.spyOn(authApi, 'twoFactorSetup').mockRejectedValue(
      new ApiError(
        200,
        '已开启两步验证;如需更换认证器,请先关闭两步验证(需验证登录密码)后再重新绑定',
      ),
    )
    open()

    // setup 被拒:服务端文案原样透出(refetch 在途,界面还停在向导的 isError 分支)
    await waitFor(() => expect(screen.getByText(/请先关闭两步验证/)).toBeTruthy())
    expect(status).toHaveBeenCalledTimes(2)

    // 回刷落地(第二次取数拿到 enabled=true):界面从"未启用"纠正回"已开启"
    releaseSecond({ enabled: true })
    await waitFor(() => expect(screen.getByText('两步验证已开启')).toBeTruthy())
  })

  it('关闭验密:提交带当前登录密码;失败文案原样透出', async () => {
    const disable = vi.spyOn(authApi, 'twoFactorDisable')
    disable.mockRejectedValueOnce(new ApiError(200, '密码不正确或两步验证未开启'))
    mockStatus(true)
    open()

    const okButton = await screen.findByRole('button', { name: '确认关闭' })
    await userEvent.type(screen.getByLabelText('当前登录密码'), 'wrong-pass')
    await userEvent.click(okButton)
    await waitFor(() => expect(disable).toHaveBeenCalledWith('wrong-pass'))
    expect(await screen.findByText('密码不正确或两步验证未开启')).toBeTruthy()
  })

  it('关闭成功后状态回刷为未启用(向导换上来)', async () => {
    const status = mockStatus(true)
    const disable = vi.spyOn(authApi, 'twoFactorDisable').mockResolvedValueOnce(null)
    const setup = vi.spyOn(authApi, 'twoFactorSetup').mockResolvedValue(setupFixture)
    open()

    await userEvent.type(await screen.findByLabelText('当前登录密码'), 'right-pass')
    // 第二次取数的回执要在点击前换好:invalidate 触发的 refetch 读的是当时的 mock
    status.mockResolvedValue({ enabled: false })
    await userEvent.click(screen.getByRole('button', { name: '确认关闭' }))
    await waitFor(() => expect(disable).toHaveBeenCalledWith('right-pass'))

    // onSuccess 作废共享查询键 → 状态回源取新值(enabled=false):向导随之重新铸票
    await waitFor(() => expect(setup).toHaveBeenCalledTimes(1))
    expect(await screen.findByTestId('qr-stub')).toBeTruthy()
  })
})
