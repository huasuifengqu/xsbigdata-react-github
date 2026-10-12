import { ApiError } from '@shared/api/http'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { renderWithRouter } from '../../test/renderWithRouter'

import { LoginPage } from './index'

/**
 * 登录页渐进人机验证(2026-10-04 起为 ALTCHA PoW,B5 语义保留)与两步验证二步态:
 * 登录失败后验证块出现,验证完成后再次提交携带 altcha payload;服务端判定需两步验证时
 * 原位切二步态收码。authApi 与 useAuthActions 模块级 mock(useAuthActions.login 的
 * 返回契约是 LoginOutcome——直登完成 / 交还票据),表单校验走页面真实现;
 * AltchaField 以受控 stub 替代(真实 web component 依赖 crypto.subtle 的
 * secure context,jsdom 不可用)。
 */

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  twoFactorVerify: vi.fn(),
}))

vi.mock('@shared/components/AltchaField', () => ({
  // 受控 stub:点击即视为 PoW 解出,onPayload 上抛 payload(与真实 widget 的
  // statechange→verified 语义对齐)
  AltchaField: ({ onPayload }: { onPayload: (payload: string | null) => void }) => (
    <button type="button" onClick={() => onPayload('pow-payload-1')}>
      模拟验证完成
    </button>
  ),
}))

vi.mock('../../api/auth', () => ({
  authApi: {
    setupState: vi.fn().mockResolvedValue({ required: false }),
    me: vi.fn(),
  },
}))

vi.mock('../../hooks/useAuthActions', () => ({
  useAuthActions: () => ({
    probe: vi.fn(),
    login: mocks.login,
    twoFactorVerify: mocks.twoFactorVerify,
    logout: vi.fn(),
    setup: vi.fn(),
    switchBase: vi.fn(),
  }),
}))

/** 登录页挂在 /login(页面读 search 的 redirect 参数与 useNavigate,需真实路由环境)。 */
async function renderPage() {
  return renderWithRouter(<LoginPage />, { path: '/login' })
}

async function submitForm() {
  const inputs = document.querySelectorAll('form input')
  await userEvent.type(inputs[0] as HTMLElement, 'admin')
  await userEvent.type(inputs[1] as HTMLElement, 'WrongPass123')
  await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))
}

/** 二步态的动态码逐格输入:antd OTP 分格监听 onInput(聚合计六格全满才上抛)。 */
async function fillOtp(code: string) {
  const cells = screen.getAllByRole('textbox')
  for (const [i, ch] of code.split('').entries())
    fireEvent.input(cells[i]!, { target: { value: ch } })
}

/** 密码提交命中二步态的标准前置:login 交还票据后断言二步态在场。 */
async function enterTwoFactorStep() {
  mocks.login.mockResolvedValue({ kind: 'two-factor', ticket: 'ticket-1' })
  await renderPage()
  await submitForm()
  await waitFor(() => expect(screen.getByText('两步验证')).toBeTruthy())
}

beforeEach(() => {
  mocks.login.mockReset()
  mocks.twoFactorVerify.mockReset()
})

describe('LoginPage 渐进人机验证', () => {
  it('登录失败后人机验证块出现', async () => {
    mocks.login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    await renderPage()
    await submitForm()

    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())
    expect(screen.getByRole('button', { name: '模拟验证完成' })).toBeTruthy()
  })

  it('验证完成后再次提交携带 altcha payload', async () => {
    mocks.login
      .mockRejectedValueOnce(new Error('用户名或密码错误'))
      .mockResolvedValueOnce({ kind: 'done' })
    await renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: '模拟验证完成' }))
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    await waitFor(() =>
      expect(mocks.login).toHaveBeenLastCalledWith('admin', 'WrongPass123', 'pow-payload-1'),
    )
  })

  it('验证未完成时再次提交被前端拦下,不发请求', async () => {
    mocks.login.mockRejectedValueOnce(new Error('用户名或密码错误'))
    await renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())

    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))

    // 首次失败那一次之外不再发新请求,且就地给出同款文案
    expect(mocks.login).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByText('请完成人机验证')).toBeTruthy())
  })

  it('reason=expired 回跳:顶部出现"登录已过期"警示横幅', async () => {
    mocks.login.mockResolvedValueOnce({ kind: 'done' })
    await renderWithRouter(<LoginPage />, { path: '/login', route: '/login?reason=expired' })

    expect(await screen.findByText('登录已过期,请重新登录')).toBeTruthy()
    // 横幅是 warning 语义(会话失效中性提示),不打断登录表单
    expect(screen.getByText('用户名')).toBeTruthy()
  })

  it('无 reason 时不出横幅', async () => {
    mocks.login.mockResolvedValueOnce({ kind: 'done' })
    await renderPage()

    expect(screen.queryByText('登录已过期,请重新登录')).toBeNull()
  })
})

describe('LoginPage 两步验证二步态', () => {
  it('requiresTwoFactor 时原位切二步态:密码表单退场,等待收码不发任何请求', async () => {
    await enterTwoFactorStep()

    // 二步态在场、密码表单已退场;登录未成立故不再有凭据类 IO
    expect(screen.getByLabelText('动态码')).toBeTruthy()
    expect(screen.queryByText('人机验证')).toBeNull()
    expect(mocks.twoFactorVerify).not.toHaveBeenCalled()
  })

  it('直登完成走 login 收口后不再有二步态痕迹', async () => {
    mocks.login.mockResolvedValueOnce({ kind: 'done' })
    await renderPage()
    await submitForm()

    await waitFor(() => expect(mocks.login).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('两步验证')).toBeNull()
  })

  it('形态本地闸:半成品动态码不发请求(不白烧票据失败额度)', async () => {
    await enterTwoFactorStep()

    // 只输 3 位:按钮禁用,点击也不出网
    await fillOtp('123')
    const submit = screen.getByRole('button', { name: '验证并登录' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(submit)
    expect(mocks.twoFactorVerify).not.toHaveBeenCalled()
  })

  it('整 6 位动态码提交:verify 收口并携带票据;非机器码失败原样透出且尝试后清码', async () => {
    // 用失败路径钉清码语义:成功路径会随即落地导航,码框随组件卸载无从断言;
    // 失败码不作二次提交材料(同码防重放也不会放行),清码后不占"半成品闸"的便宜
    mocks.twoFactorVerify.mockRejectedValueOnce(new ApiError(200, '动态码不正确,请重试'))
    await enterTwoFactorStep()

    await fillOtp('654321')
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }))

    await waitFor(() => expect(mocks.twoFactorVerify).toHaveBeenCalledWith('ticket-1', '654321'))
    expect(await screen.findByText('动态码不正确,请重试')).toBeTruthy()
    await waitFor(() => {
      const cells = screen.getAllByRole('textbox')
      expect(cells.every((c) => (c as HTMLInputElement).value === '')).toBe(true)
    })
  })

  it('票据死透(TwoFactorTicketInvalid 机器码)回密码步重走,不靠文案子串判分支', async () => {
    mocks.twoFactorVerify.mockRejectedValueOnce(
      new ApiError(200, '登录验证已失效,请重新登录', 'TwoFactorTicketInvalid'),
    )
    await enterTwoFactorStep()

    await fillOtp('654321')
    fireEvent.click(screen.getByRole('button', { name: '验证并登录' }))

    // 回到密码步:票据已死,留在二步态只会反复撞墙;文案中性不透出具体原因
    await waitFor(() => expect(screen.getByText('登录验证已失效,请重新登录')).toBeTruthy())
    await waitFor(() => expect(screen.queryByText('两步验证')).toBeNull())
    const inputs = document.querySelectorAll('form input')
    expect(inputs.length).toBeGreaterThanOrEqual(2)
  })

  it('恢复码/动态码模式切换与「返回重新登录」(清票据回密码步并复位 ALTCHA 态)', async () => {
    // 先制造一次失败展开 ALTCHA,再成功进二步态——验证返回后验证块一并收起
    mocks.login
      .mockRejectedValueOnce(new Error('用户名或密码错误'))
      .mockResolvedValueOnce({ kind: 'two-factor', ticket: 'ticket-1' })
    await renderPage()
    await submitForm()
    await waitFor(() => expect(screen.getByText('人机验证')).toBeTruthy())
    await userEvent.click(screen.getByRole('button', { name: '模拟验证完成' }))
    await userEvent.click(screen.getByRole('button', { name: /登\s*录/ }))
    await waitFor(() => expect(screen.getByText('两步验证')).toBeTruthy())

    // 动态码在场;切恢复码后码框换形态,文案同步
    expect(screen.getByLabelText('动态码')).toBeTruthy()
    expect(screen.queryByLabelText('恢复码')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '使用恢复码' }))
    expect(await screen.findByLabelText('恢复码')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '使用动态码' }))
    expect(await screen.findByLabelText('动态码')).toBeTruthy()

    // 返回重新登录:票据清空回密码步,连同 ALTCHA 态一并复位(验证块收起)
    fireEvent.click(screen.getByRole('button', { name: '返回重新登录' }))
    await waitFor(() => expect(screen.queryByText('两步验证')).toBeNull())
    const inputs = document.querySelectorAll('form input')
    await waitFor(() => expect(inputs.length).toBeGreaterThanOrEqual(2))
    expect(screen.queryByText('人机验证')).toBeNull()
  })
})
