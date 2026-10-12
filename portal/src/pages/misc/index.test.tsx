import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { usePortalAuth } from '../../stores/auth'
import {
  clearXsrfCookie,
  envelopeOk,
  jsonResponse,
  stubFetch,
  type FetchMock,
} from '../../test/http-stub'
import {
  ENTERPRISE_PROFILE,
  MESSAGE_FROM_SELF,
  MESSAGE_FROM_STAFF,
  PROFILE,
  THREAD_ITEM,
} from '../../test/payloads'
import { muteUnhandledRejection } from '../../test/processGuard'
import { renderWithRouter } from '../../test/renderWithRouter'
import { renderPage } from '../../test/ui'

import { ExpertMessagesView, MyMessagesView, NotFound, ProfileView } from './index'

/**
 * 我的消息 / 专家回复 / 我的信息 / 404 判据:
 * - 咨询留言:气泡按发送方分侧与称谓、发送载荷、未读角标清零、发送失败文案;
 * - 专家回复:线程队列(未读角标/免名兜底)、会话加载、答复载荷;
 * - 我的信息:档案字段与只读项、企业档公司字段分支、保存载荷(空串折叠)、
 *   改密码一致性前置拦截与提交载荷;
 * - 404:占位文案与返回首页出路。
 * fetch 全程桩替,零真实网络。
 */

/** 统计「方法 + 精确 URL」的调用次数(校验拦截类判据的网络面)。 */
function countMethodUrl(mock: FetchMock, method: string, url: string): number {
  return mock.mock.calls.filter(
    (c) => String(c[0] ?? '') === url && String(c[1]?.method ?? 'GET').toUpperCase() === method,
  ).length
}

beforeEach(() => {
  clearXsrfCookie()
  // 发送/保存失败路径的 `void xxx.mutateAsync()` 会逃逸 unhandled rejection(生产形态),收口
  muteUnhandledRejection()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('咨询留言(MyMessagesView)', () => {
  function stubMessageRoutes(overrides: Partial<Record<string, () => Response>> = {}) {
    return stubFetch([
      {
        method: 'GET',
        url: '/api/portal/my/messages',
        respond: overrides.list ?? (() => envelopeOk([MESSAGE_FROM_STAFF, MESSAGE_FROM_SELF])),
      },
      {
        method: 'POST',
        url: '/api/portal/my/messages',
        respond: overrides.send ?? (() => envelopeOk(null)),
      },
    ])
  }

  it('会话流按发送方标注称谓;打开即把未读角标清零', async () => {
    stubMessageRoutes()
    renderPage(<MyMessagesView />)
    usePortalAuth.setState({ unreadMessages: 5 })

    expect(await screen.findByText('我想咨询申报材料')).toBeTruthy()
    expect(screen.getByText(/我 · /)).toBeTruthy()
    expect(screen.getByText(/客服 · /)).toBeTruthy()
    expect(screen.getByText('您好,已收到您的咨询')).toBeTruthy()
    await waitFor(() => expect(usePortalAuth.getState().unreadMessages).toBe(0))
  })

  it('空草稿不给发送;发送成功清空草稿并重拉会话', async () => {
    const mock = stubMessageRoutes()
    renderPage(<MyMessagesView />)
    await screen.findByText('我想咨询申报材料')

    const send = screen.getByRole('button', { name: /发\s*送/ })
    expect(send.hasAttribute('disabled')).toBe(true)

    const draft = screen.getByPlaceholderText('输入留言内容(每天最多 20 条)')
    await userEvent.type(draft, '请问申报需要哪些材料?')
    await userEvent.click(send)

    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/my/messages')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/my/messages' && c[1]?.method === 'POST',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({ content: '请问申报需要哪些材料?' })

    // 成功后草稿清空 + invalidate 重拉会话
    expect((draft as HTMLTextAreaElement).value).toBe('')
    await waitFor(() => expect(String(mock.mock.calls.at(-1)?.[0])).toBe('/api/portal/my/messages'))
  })

  it('发送被拒:服务端文案就地呈现', async () => {
    stubMessageRoutes({
      send: () =>
        jsonResponse(200, { success: false, data: null, message: '今天的留言数已达上限' }),
    })
    renderPage(<MyMessagesView />)
    await screen.findByText('我想咨询申报材料')

    const draft = screen.getByPlaceholderText('输入留言内容(每天最多 20 条)')
    await userEvent.type(draft, '还想再问一句')
    await userEvent.click(screen.getByRole('button', { name: /发\s*送/ }))

    expect(await screen.findByText('今天的留言数已达上限')).toBeTruthy()
  })
})

describe('咨询回复(ExpertMessagesView)', () => {
  function stubExpertRoutes() {
    return stubFetch([
      {
        method: 'GET',
        url: '/api/portal/expert/messages/threads',
        respond: () => envelopeOk([THREAD_ITEM]),
      },
      {
        method: 'GET',
        url: '/api/portal/expert/messages/2',
        respond: () => envelopeOk([MESSAGE_FROM_STAFF]),
      },
      {
        method: 'POST',
        url: '/api/portal/expert/messages/2',
        respond: () => envelopeOk(null),
      },
    ])
  }

  it('线程队列:未选人给占位文案,选中后加载会话', async () => {
    stubExpertRoutes()
    renderPage(<ExpertMessagesView />)

    expect(await screen.findByText('用户2')).toBeTruthy()
    expect(screen.getByText('最后一条留言')).toBeTruthy()
    expect(screen.getByText('选择左侧咨询人查看会话')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /用户2/ }))
    expect(await screen.findByText('您好,已收到您的咨询')).toBeTruthy()
  })

  it('空草稿不给回复;答复载荷直指会话用户', async () => {
    const mock = stubExpertRoutes()
    renderPage(<ExpertMessagesView />)

    fireEvent.click(await screen.findByRole('button', { name: /用户2/ }))
    const reply = await screen.findByRole('button', { name: /回\s*复/ })
    expect(reply.hasAttribute('disabled')).toBe(true)

    // 选中会话后,会话区只剩答复草稿一个文本域(线程队列项是 div[role=button])
    const draft = screen.getAllByRole('textbox')[0] as HTMLTextAreaElement
    await userEvent.type(draft, '材料齐备后即可提交')
    await userEvent.click(reply)

    await waitFor(() =>
      expect(countMethodUrl(mock, 'POST', '/api/portal/expert/messages/2')).toBe(1),
    )
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/expert/messages/2' && c[1]?.method === 'POST',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({ content: '材料齐备后即可提交' })
  })
})

describe('我的信息(ProfileView)', () => {
  it('档案加载失败给兜底文案与重试出路', async () => {
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/auth/me',
        respond: () => jsonResponse(500, { success: false, data: null, message: 'boom' }),
      },
    ])
    renderPage(<ProfileView />)
    expect(await screen.findByText('档案加载失败,请稍后重试')).toBeTruthy()
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeTruthy()
  })

  it('个人档:只读项不可改、无公司字段,保存载荷折叠空串', async () => {
    const mock = stubFetch([
      { method: 'GET', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
      { method: 'PUT', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
      {
        // 改密卡挂口令策略提示(密码方案批次 5),挂载即查
        method: 'GET',
        url: '/api/portal/auth/password-policy',
        respond: () => envelopeOk({ description: '服务端口令策略文案' }),
      },
    ])
    renderPage(<ProfileView />)

    expect(await screen.findByDisplayValue('门户用户')).toBeTruthy()
    expect(screen.getByText('登录名:portal-user')).toBeTruthy()
    expect(screen.getByText('类型:个人')).toBeTruthy()
    expect(screen.getByText('状态:已通过')).toBeTruthy()
    expect(screen.queryByText('公司名称')).toBeNull()

    const mobile = screen.getByDisplayValue('13800000000') as HTMLInputElement
    expect(mobile.disabled).toBe(true)
    const idCard = screen.getByDisplayValue('110101199001011234') as HTMLInputElement
    expect(idCard.disabled).toBe(true)

    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }))
    await waitFor(() => expect(countMethodUrl(mock, 'PUT', '/api/portal/auth/me')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/me' && c[1]?.method === 'PUT',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      customerName: '门户用户',
      email: 'user@example.com',
      bio: '一句话简介',
    })
    expect(await screen.findByText('已保存')).toBeTruthy()
  })

  it('企业档:公司名称/税号字段出现且可编辑', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/auth/me', respond: () => envelopeOk(ENTERPRISE_PROFILE) },
      { method: 'PUT', url: '/api/portal/auth/me', respond: () => envelopeOk(ENTERPRISE_PROFILE) },
      {
        method: 'GET',
        url: '/api/portal/auth/password-policy',
        respond: () => envelopeOk({ description: '服务端口令策略文案' }),
      },
    ])
    renderPage(<ProfileView />)

    expect(await screen.findByDisplayValue('示例农业公司')).toBeTruthy()
    expect(screen.getByDisplayValue('91320205XXXXXXXX1A')).toBeTruthy()
    expect(screen.getByText('类型:企业')).toBeTruthy()
  })

  it('改密码:两次不一致前置拦截不发请求;一致后按载荷提交;新密码下挂策略提示', async () => {
    const mock = stubFetch([
      { method: 'GET', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
      { method: 'POST', url: '/api/portal/auth/password', respond: () => envelopeOk(null) },
      {
        method: 'GET',
        url: '/api/portal/auth/password-policy',
        respond: () => envelopeOk({ description: '服务端口令策略文案' }),
      },
    ])
    renderPage(<ProfileView />)
    await screen.findByDisplayValue('门户用户')

    // 硬编码「8 位」旧标签已拆,策略文案由服务端下发(密码方案批次 5)
    expect(await screen.findByText('服务端口令策略文案')).toBeTruthy()

    const pwdBoxes = document.querySelectorAll('input[type="password"]')
    expect(pwdBoxes).toHaveLength(3)
    await userEvent.type(pwdBoxes[0] as HTMLElement, 'Old#12345')
    await userEvent.type(pwdBoxes[1] as HTMLElement, 'New#67890')
    await userEvent.type(pwdBoxes[2] as HTMLElement, 'New#11111')
    await userEvent.click(screen.getByRole('button', { name: /修\s*改\s*密\s*码/ }))

    expect(await screen.findByText('两次输入的密码不一致')).toBeTruthy()
    expect(countMethodUrl(mock, 'POST', '/api/portal/auth/password')).toBe(0)

    await userEvent.clear(pwdBoxes[2] as HTMLElement)
    await userEvent.type(pwdBoxes[2] as HTMLElement, 'New#67890')
    await userEvent.click(screen.getByRole('button', { name: /修\s*改\s*密\s*码/ }))
    await waitFor(() => expect(countMethodUrl(mock, 'POST', '/api/portal/auth/password')).toBe(1))
    const call = mock.mock.calls.find(
      (c) => String(c[0]) === '/api/portal/auth/password',
    ) as unknown as [string, RequestInit]
    expect(JSON.parse(String(call[1].body))).toEqual({
      oldPassword: 'Old#12345',
      newPassword: 'New#67890',
    })
    expect(await screen.findByText('密码已修改,其他设备的登录已失效')).toBeTruthy()
  })
})

describe('404(NotFound)', () => {
  it('占位文案与返回首页出路', async () => {
    await renderWithRouter(<NotFound />, {
      path: '/nowhere',
      extra: [{ path: '/', element: <div>门户首页探针</div> }],
    })

    expect(screen.getByText('页面不存在')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /返\s*回\s*首\s*页/ }))
    expect(await screen.findByText('门户首页探针')).toBeTruthy()
  })
})
