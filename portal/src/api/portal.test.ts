import { afterEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@shared/api/http'

import {
  envelopeOk,
  jsonResponse,
  nthCall,
  stubFetch,
  stubLocation,
  type FetchMock,
} from '../test/http-stub'
import { portalApi, type SupplyPublishBody } from './portal'

/**
 * 门户 API 判据层:端点映射(URL/方法/请求体拼装)、信封解包、错误口径与守卫拦截。
 * 读路径载荷全部按生成契约的形状下发(过得了守卫才能进消费侧),
 * 写路径是豁免直通(生成器只发读闭包守卫)。fetch 全程桩掉,不出真实网络。
 */

// ---- 契约同形的测试载荷(逐字段满足 portal 域生成守卫) ----
const SESSION_USER = { id: 7, loginName: 'portal-user', customerName: null, level: 'Personal' }
const AUTHED_STATE = { authenticated: true, user: SESSION_USER, unreadMessages: 2 }
const CHALLENGE = { captchaId: 'cap-1', image: 'data:image/png;base64,AAA' }
const PROFILE = {
  id: 7,
  loginName: 'portal-user',
  customerName: null,
  idCardType: 1,
  idCardNo: '110101199001011234',
  mobilePhone: '13800000000',
  email: null,
  level: 'Personal',
  companyName: null,
  companyTaxNo: null,
  bio: null,
  status: 'Approved',
}
const ARTICLE_ITEM = {
  id: 1,
  title: '文章标题',
  summary: null,
  categorySlug: 'news',
  publishedAt: '2026-01-01T08:00:00Z',
}
const ARTICLE_DETAIL = {
  id: 5,
  title: '文章详情',
  categorySlug: 'news',
  contentHtml: '<p>正文</p>',
  source: null,
  publishedAt: '2026-01-01T08:00:00Z',
}
const PUBLICITY_ITEM = {
  id: 9,
  title: '项目公示',
  author: null,
  digest: null,
  coverImage: null,
  startDate: null,
  endDate: null,
  createTime: '2026-01-01T08:00:00Z',
}
const PUBLICITY_DETAIL = {
  id: 9,
  title: '项目详情',
  author: null,
  digest: null,
  contentHtml: '<p>正文</p>',
  coverImage: null,
  sourceUrl: null,
  startDate: null,
  endDate: null,
  createTime: '2026-01-01T08:00:00Z',
}
const SUPPLY_ITEM = {
  id: 3,
  category: 'Land',
  title: '土地流转',
  content: '详情内容',
  contactName: null,
  contactPhone: '13900000000',
  images: null,
  createTime: '2026-01-01T08:00:00Z',
}
const MY_SUPPLY_ITEM = {
  id: 3,
  category: 'Land',
  title: '我的供需',
  status: 'Published',
  rejectReason: null,
  createTime: '2026-01-01T08:00:00Z',
}
const MY_SUPPLY_DETAIL = {
  ...MY_SUPPLY_ITEM,
  content: '详情内容',
  contactName: null,
  contactPhone: '13900000000',
  images: null,
  updateTime: '2026-01-02T08:00:00Z',
}
const MY_APPLY_ITEM = {
  id: 1,
  publicityId: 9,
  publicityTitle: '项目公示',
  title: '申报标题',
  status: 'Pending',
  rejectReason: null,
  acceptanceDigest: null,
  acceptancePassed: null,
  acceptanceTime: null,
  createTime: '2026-01-01T08:00:00Z',
}
const MY_ACCEPTANCE_ITEM = {
  id: 1,
  applyId: 1,
  applyTitle: '申报标题',
  publicityTitle: '项目公示',
  digest: '验收意见',
  passed: true,
  createTime: '2026-01-01T08:00:00Z',
}
const MESSAGE_ITEM = {
  id: 1,
  sender: 'Staff',
  senderName: null,
  content: '回复内容',
  createTime: '2026-01-01T08:00:00Z',
}
const THREAD_ITEM = {
  userId: 2,
  userName: null,
  unreadCount: 1,
  lastContent: '最后一条',
  lastTime: '2026-01-01T08:00:00Z',
}

const PUBLISH_BODY: SupplyPublishBody = {
  category: 'Land',
  title: '土地流转',
  content: '详情内容',
  contactPhone: '13900000000',
}

/** 一次登记全部端点路由(精确 URL 匹配,未登记的调用当场抛错)。 */
function stubAllEndpoints(): FetchMock {
  return stubFetch([
    // ---- 读路径:经生成守卫校核 ----
    { method: 'GET', url: '/api/portal/categories', respond: () => envelopeOk([]) },
    {
      method: 'GET',
      url: '/api/portal/articles?page=2&pageSize=10&category=news',
      respond: () => envelopeOk({ items: [ARTICLE_ITEM], total: 1 }),
    },
    {
      method: 'GET',
      url: '/api/portal/articles?page=1&pageSize=20',
      respond: () => envelopeOk({ items: [], total: 0 }),
    },
    { method: 'GET', url: '/api/portal/articles/5', respond: () => envelopeOk(ARTICLE_DETAIL) },
    {
      method: 'GET',
      url: '/api/portal/statistics/summary',
      respond: () => envelopeOk({ news: 12 }),
    },
    { method: 'GET', url: '/api/portal/auth/captcha', respond: () => envelopeOk(CHALLENGE) },
    { method: 'GET', url: '/api/portal/auth/state', respond: () => envelopeOk(AUTHED_STATE) },
    { method: 'GET', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
    {
      method: 'GET',
      url: '/api/portal/supply-demands?page=1&pageSize=20&category=Land',
      respond: () => envelopeOk({ items: [SUPPLY_ITEM], total: 1 }),
    },
    {
      method: 'GET',
      url: '/api/portal/supply-demands?page=1&pageSize=20',
      respond: () => envelopeOk({ items: [], total: 0 }),
    },
    { method: 'GET', url: '/api/portal/supply-demands/3', respond: () => envelopeOk(SUPPLY_ITEM) },
    {
      method: 'GET',
      url: '/api/portal/my/supply-demands?page=1&pageSize=10',
      respond: () => envelopeOk({ items: [MY_SUPPLY_ITEM], total: 1 }),
    },
    {
      method: 'GET',
      url: '/api/portal/my/supply-demands/3',
      respond: () => envelopeOk(MY_SUPPLY_DETAIL),
    },
    {
      method: 'GET',
      url: '/api/portal/projects?page=1&pageSize=12&scope=active',
      respond: () => envelopeOk({ items: [PUBLICITY_ITEM], total: 1 }),
    },
    {
      method: 'GET',
      url: '/api/portal/projects?page=1&pageSize=12&scope=all',
      respond: () => envelopeOk({ items: [], total: 0 }),
    },
    { method: 'GET', url: '/api/portal/projects/9', respond: () => envelopeOk(PUBLICITY_DETAIL) },
    {
      method: 'GET',
      url: '/api/portal/my/projects/applies?page=1&pageSize=10',
      respond: () => envelopeOk({ items: [MY_APPLY_ITEM], total: 1 }),
    },
    {
      method: 'GET',
      url: '/api/portal/my/projects/acceptances',
      respond: () => envelopeOk([MY_ACCEPTANCE_ITEM]),
    },
    { method: 'GET', url: '/api/portal/my/messages', respond: () => envelopeOk([MESSAGE_ITEM]) },
    {
      method: 'GET',
      url: '/api/portal/expert/messages/threads',
      respond: () => envelopeOk([THREAD_ITEM]),
    },
    {
      method: 'GET',
      url: '/api/portal/expert/messages/2',
      respond: () => envelopeOk([MESSAGE_ITEM]),
    },
    // ---- 写路径:豁免直通 ----
    { method: 'POST', url: '/api/portal/auth/register', respond: () => envelopeOk(null) },
    { method: 'POST', url: '/api/portal/auth/login', respond: () => envelopeOk(SESSION_USER) },
    { method: 'POST', url: '/api/portal/auth/logout', respond: () => envelopeOk(null) },
    { method: 'PUT', url: '/api/portal/auth/me', respond: () => envelopeOk(PROFILE) },
    { method: 'POST', url: '/api/portal/auth/password', respond: () => envelopeOk(null) },
    { method: 'POST', url: '/api/portal/my/supply-demands', respond: () => envelopeOk(42) },
    { method: 'PUT', url: '/api/portal/my/supply-demands/3', respond: () => envelopeOk(null) },
    { method: 'DELETE', url: '/api/portal/my/supply-demands/3', respond: () => envelopeOk(null) },
    {
      method: 'POST',
      url: '/api/portal/my/supply-demands/3/withdraw',
      respond: () => envelopeOk(null),
    },
    {
      method: 'POST',
      url: '/api/portal/attachments',
      respond: () => envelopeOk({ url: '/uploads/a.png' }),
    },
    {
      method: 'POST',
      url: '/api/portal/attachments/documents',
      respond: () => envelopeOk({ url: '/uploads/a.pdf' }),
    },
    { method: 'POST', url: '/api/portal/my/projects/applies', respond: () => envelopeOk(7) },
    {
      method: 'POST',
      url: '/api/portal/my/projects/applies/1/withdraw',
      respond: () => envelopeOk(null),
    },
    { method: 'POST', url: '/api/portal/my/messages', respond: () => envelopeOk(null) },
    { method: 'POST', url: '/api/portal/expert/messages/2', respond: () => envelopeOk(null) },
  ])
}

/** 取某 URL 第 occurrence 次调用的请求 init。 */
function initOfCall(mock: FetchMock, url: string, occurrence = 0): RequestInit {
  const hits = mock.mock.calls.filter((c) => String(c[0] ?? '') === url)
  const call = hits[occurrence]
  if (!call) throw new Error(`fetch 桩没有第 ${occurrence + 1} 次 ${url} 调用`)
  return (call[1] ?? {}) as RequestInit
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const READ_CASES = [
  {
    name: '栏目列表',
    call: () => portalApi.content.categories(),
    url: '/api/portal/categories',
    data: [],
  },
  {
    name: '文章分页(带栏目过滤)',
    call: () => portalApi.content.articles({ category: 'news', page: 2, pageSize: 10 }),
    url: '/api/portal/articles?page=2&pageSize=10&category=news',
    data: { items: [ARTICLE_ITEM], total: 1 },
  },
  {
    name: '文章分页(无过滤不带 category 参数)',
    call: () => portalApi.content.articles({ page: 1, pageSize: 20 }),
    url: '/api/portal/articles?page=1&pageSize=20',
    data: { items: [], total: 0 },
  },
  {
    name: '文章详情',
    call: () => portalApi.content.article(5),
    url: '/api/portal/articles/5',
    data: ARTICLE_DETAIL,
  },
  {
    name: '统计摘要',
    call: () => portalApi.content.statistics(),
    url: '/api/portal/statistics/summary',
    data: { news: 12 },
  },
  {
    name: '验证码挑战',
    call: () => portalApi.auth.captcha(),
    url: '/api/portal/auth/captcha',
    data: CHALLENGE,
  },
  {
    name: '会话状态',
    call: () => portalApi.auth.state(),
    url: '/api/portal/auth/state',
    data: AUTHED_STATE,
  },
  {
    name: '个人资料',
    call: () => portalApi.auth.profile(),
    url: '/api/portal/auth/me',
    data: PROFILE,
  },
  {
    name: '供需分页(带类目过滤)',
    call: () => portalApi.supply.list({ page: 1, pageSize: 20, category: 'Land' }),
    url: '/api/portal/supply-demands?page=1&pageSize=20&category=Land',
    data: { items: [SUPPLY_ITEM], total: 1 },
  },
  {
    name: '供需分页(无过滤不带 category 参数)',
    call: () => portalApi.supply.list({ page: 1, pageSize: 20 }),
    url: '/api/portal/supply-demands?page=1&pageSize=20',
    data: { items: [], total: 0 },
  },
  {
    name: '供需详情',
    call: () => portalApi.supply.detail(3),
    url: '/api/portal/supply-demands/3',
    data: SUPPLY_ITEM,
  },
  {
    name: '我的供需分页',
    call: () => portalApi.supply.myList({ page: 1, pageSize: 10 }),
    url: '/api/portal/my/supply-demands?page=1&pageSize=10',
    data: { items: [MY_SUPPLY_ITEM], total: 1 },
  },
  {
    name: '我的供需详情',
    call: () => portalApi.supply.myDetail(3),
    url: '/api/portal/my/supply-demands/3',
    data: MY_SUPPLY_DETAIL,
  },
  {
    name: '项目公示分页(默认只在档期)',
    call: () => portalApi.projects.list({ page: 1, pageSize: 12 }),
    url: '/api/portal/projects?page=1&pageSize=12&scope=active',
    data: { items: [PUBLICITY_ITEM], total: 1 },
  },
  {
    name: '项目公示分页(显式全量档)',
    call: () => portalApi.projects.list({ page: 1, pageSize: 12, scope: 'all' }),
    url: '/api/portal/projects?page=1&pageSize=12&scope=all',
    data: { items: [], total: 0 },
  },
  {
    name: '项目公示详情',
    call: () => portalApi.projects.detail(9),
    url: '/api/portal/projects/9',
    data: PUBLICITY_DETAIL,
  },
  {
    name: '我的申报分页',
    call: () => portalApi.projects.myApplies({ page: 1, pageSize: 10 }),
    url: '/api/portal/my/projects/applies?page=1&pageSize=10',
    data: { items: [MY_APPLY_ITEM], total: 1 },
  },
  {
    name: '我的验收列表',
    call: () => portalApi.projects.myAcceptances(),
    url: '/api/portal/my/projects/acceptances',
    data: [MY_ACCEPTANCE_ITEM],
  },
  {
    name: '我的留言',
    call: () => portalApi.messages.my(),
    url: '/api/portal/my/messages',
    data: [MESSAGE_ITEM],
  },
  {
    name: '专家会话线程',
    call: () => portalApi.messages.expertThreads(),
    url: '/api/portal/expert/messages/threads',
    data: [THREAD_ITEM],
  },
  {
    name: '专家与指定用户的往来',
    call: () => portalApi.messages.expertThread(2),
    url: '/api/portal/expert/messages/2',
    data: [MESSAGE_ITEM],
  },
] as const

const WRITE_CASES = [
  {
    name: '注册',
    call: () => portalApi.auth.register({ loginName: 'new-user', password: 'Secret#123' }),
    url: '/api/portal/auth/register',
    method: 'POST',
    body: { loginName: 'new-user', password: 'Secret#123' },
    resolves: null,
  },
  {
    name: '登录',
    call: () =>
      portalApi.auth.login({
        loginName: 'portal-user',
        password: 'Secret#123',
        captchaId: 'cap-1',
        captchaCode: 'ab3d',
      }),
    url: '/api/portal/auth/login',
    method: 'POST',
    body: {
      loginName: 'portal-user',
      password: 'Secret#123',
      captchaId: 'cap-1',
      captchaCode: 'ab3d',
    },
    resolves: SESSION_USER,
  },
  {
    name: '登出',
    call: () => portalApi.auth.logout(),
    url: '/api/portal/auth/logout',
    method: 'POST',
    body: undefined,
    resolves: null,
  },
  {
    name: '资料更新',
    call: () => portalApi.auth.updateProfile({ bio: '新简介' }),
    url: '/api/portal/auth/me',
    method: 'PUT',
    body: { bio: '新简介' },
    resolves: PROFILE,
  },
  {
    name: '修改密码',
    call: () => portalApi.auth.changePassword({ oldPassword: 'Old#123', newPassword: 'New#456' }),
    url: '/api/portal/auth/password',
    method: 'POST',
    body: { oldPassword: 'Old#123', newPassword: 'New#456' },
    resolves: null,
  },
  {
    name: '供需发布',
    call: () => portalApi.supply.publish(PUBLISH_BODY),
    url: '/api/portal/my/supply-demands',
    method: 'POST',
    body: PUBLISH_BODY,
    resolves: 42,
  },
  {
    name: '供需更新',
    call: () => portalApi.supply.update(3, PUBLISH_BODY),
    url: '/api/portal/my/supply-demands/3',
    method: 'PUT',
    body: PUBLISH_BODY,
    resolves: null,
  },
  {
    name: '供需删除',
    call: () => portalApi.supply.remove(3),
    url: '/api/portal/my/supply-demands/3',
    method: 'DELETE',
    body: undefined,
    resolves: null,
  },
  {
    name: '供需撤回',
    call: () => portalApi.supply.withdraw(3),
    url: '/api/portal/my/supply-demands/3/withdraw',
    method: 'POST',
    body: undefined,
    resolves: null,
  },
  {
    name: '项目申报提交',
    call: () =>
      portalApi.projects.submit({ publicityId: 9, title: '申报标题', digest: '一句话简介' }),
    url: '/api/portal/my/projects/applies',
    method: 'POST',
    body: { publicityId: 9, title: '申报标题', digest: '一句话简介' },
    resolves: 7,
  },
  {
    name: '项目申报撤回',
    call: () => portalApi.projects.withdraw(1),
    url: '/api/portal/my/projects/applies/1/withdraw',
    method: 'POST',
    body: undefined,
    resolves: null,
  },
  {
    name: '留言发送',
    call: () => portalApi.messages.send('你好'),
    url: '/api/portal/my/messages',
    method: 'POST',
    body: { content: '你好' },
    resolves: null,
  },
  {
    name: '专家答复',
    call: () => portalApi.messages.expertReply(2, '答复内容'),
    url: '/api/portal/expert/messages/2',
    method: 'POST',
    body: { content: '答复内容' },
    resolves: null,
  },
] as const

describe('portalApi 读路径:URL 拼装与信封解包', () => {
  it.each(READ_CASES)('$name:按契约拼 URL,信封解包后原样返回', async ({ call, url, data }) => {
    const fetchMock = stubAllEndpoints()
    await expect(call()).resolves.toEqual(data)
    expect(nthCall(fetchMock, 0).url).toBe(url)
  })
})

describe('portalApi 写路径:方法、请求体与豁免直通', () => {
  it.each(WRITE_CASES)(
    '$name:$method $url 携带请求体并解包信封',
    async ({ call, method, body, resolves }) => {
      const fetchMock = stubAllEndpoints()
      await expect(call()).resolves.toEqual(resolves)

      const { init } = nthCall(fetchMock, 0)
      expect(init.method).toBe(method)
      if (body !== undefined) expect(JSON.parse(String(init.body))).toEqual(body)
    },
  )

  it('显式传入的幂等键进 Idempotency-Key 请求头', async () => {
    const fetchMock = stubAllEndpoints()
    await portalApi.supply.publish(PUBLISH_BODY, 'key-1')
    expect(
      (initOfCall(fetchMock, '/api/portal/my/supply-demands').headers as Headers).get(
        'Idempotency-Key',
      ),
    ).toBe('key-1')
  })

  it('未传幂等键时不伪造 Idempotency-Key 头', async () => {
    const fetchMock = stubAllEndpoints()
    await portalApi.messages.send('你好')
    expect(
      (initOfCall(fetchMock, '/api/portal/my/messages').headers as Headers).get('Idempotency-Key'),
    ).toBeNull()
  })

  it('附件上传以 FormData 直传:不写 Content-Type(boundary 归浏览器),文件在 file 字段', async () => {
    const fetchMock = stubAllEndpoints()
    const file = new File(['x'], 'a.png', { type: 'image/png' })

    await expect(portalApi.attachments.image(file)).resolves.toEqual({ url: '/uploads/a.png' })
    const image = nthCall(fetchMock, 0)
    expect(image.url).toBe('/api/portal/attachments')
    expect(image.init.body).toBeInstanceOf(FormData)
    expect((image.init.body as FormData).get('file')).toBeInstanceOf(File)
    expect((image.init.headers as Headers).get('Content-Type')).toBeNull()

    await expect(portalApi.attachments.document(file)).resolves.toEqual({ url: '/uploads/a.pdf' })
    expect(nthCall(fetchMock, 1).url).toBe('/api/portal/attachments/documents')
  })
})

describe('portalApi 错误口径', () => {
  it('业务拒绝(success=false 信封)按服务端 message 抛 ApiError', async () => {
    stubFetch([
      {
        method: 'POST',
        url: '/api/portal/auth/login',
        respond: () =>
          jsonResponse(200, { success: false, data: null, message: '登录名或密码不正确' }),
      },
    ])
    const err = await portalApi.auth
      .login({
        loginName: 'portal-user',
        password: 'wrong',
        captchaId: 'cap-1',
        captchaCode: '0000',
      })
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).message).toBe('登录名或密码不正确')
  })

  it('读路径载荷形状漂移被守卫当场拒:status 0 且文案点名契约形状', async () => {
    stubFetch([
      { method: 'GET', url: '/api/portal/categories', respond: () => envelopeOk([{ nope: 1 }]) },
    ])
    const err = await portalApi.content.categories().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(0)
    expect((err as ApiError).message).toBe(
      '接口返回数据格式异常(/api/portal/categories 期望 CategoryItem[])',
    )
  })

  it('success=true 但 data=null 对守卫读端点同样拒(缺省拒绝)', async () => {
    stubFetch([{ method: 'GET', url: '/api/portal/categories', respond: () => envelopeOk(null) }])
    const err = await portalApi.content.categories().catch((e: unknown) => e)
    expect((err as ApiError).message).toBe(
      '接口返回数据格式异常(/api/portal/categories 期望 CategoryItem[])',
    )
  })

  it('非 2xx 透传服务端 message,401 另行触发整页跳登录', async () => {
    const assign = stubLocation('/')
    stubFetch([
      {
        method: 'GET',
        url: '/api/portal/auth/me',
        respond: () => jsonResponse(401, { success: false, data: null, message: '未登录' }),
      },
    ])
    const err = await portalApi.auth.profile().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(401)
    expect((err as ApiError).message).toBe('未登录')
    expect(assign).toHaveBeenCalledWith(`/login?redirect=${encodeURIComponent('/')}`)
  })
})
