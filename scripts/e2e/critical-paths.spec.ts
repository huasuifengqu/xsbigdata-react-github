import { expect, test, type Page, type Route } from '@playwright/test'

const WEB = 'http://127.0.0.1:4173'
const PORTAL = 'http://127.0.0.1:4174'
const TIME = '2026-12-06T08:00:00'
const PROJECT_TITLE = '智慧农业示范申报'
const ATTACHMENT = '/portal-files/documents/e2e-application.pdf'

const admin = {
  user: { id: 1, username: 'e2e-admin', displayName: '测试管理员', roles: [] },
  permissions: ['screen:view'],
  menus: [],
  scope: { scopeAll: true, bases: [], currentBaseId: null },
}

const nodes = [
  {
    name: '测试监测节点',
    plotName: '测试地块',
    nodeType: 'sensor',
    lng: 120,
    lat: 31,
    sensors: [
      {
        id: 101,
        name: '水温计',
        className: null,
        online: 'Online',
        latest: 24,
        unit: '℃',
        time: TIME,
      },
      {
        id: 102,
        name: '土壤墒情',
        className: null,
        online: 'Offline',
        latest: 31,
        unit: '%',
        time: TIME,
      },
    ],
  },
]

function respond(route: Route, data: unknown, headers?: Record<string, string>) {
  return route.fulfill({ json: { success: true, data }, ...(headers ? { headers } : {}) })
}

async function stubApi(
  page: Page,
  origin: string,
  handler: (route: Route, url: URL) => Promise<void>,
) {
  await page.route(
    (url) => url.origin !== origin || url.pathname.startsWith('/api/'),
    (route) => {
      const url = new URL(route.request().url())
      return url.origin === origin ? handler(route, url) : route.abort()
    },
  )
}

async function stubWeb(
  page: Page,
  initiallyAuthed: boolean,
  onHistory?: (route: Route, url: URL) => Promise<void>,
) {
  let authenticated = initiallyAuthed
  await stubApi(page, WEB, (route, url) => {
    switch (url.pathname) {
      case '/api/auth/me':
        return authenticated
          ? respond(route, admin)
          : route.fulfill({ status: 401, json: { success: false, message: '请登录' } })
      case '/api/auth/setup-state':
        return respond(route, { required: false })
      case '/api/auth/login':
        expect(route.request().method()).toBe('POST')
        authenticated = true
        return respond(route, { requiresTwoFactor: false, me: admin })
      case '/api/auth/csrf':
        return respond(route, null, { 'Set-Cookie': 'XSRF-REQUEST=fixture; Path=/' })
      case '/api/portal/site-info':
        return respond(route, { icpNumber: '', policeNumber: '' })
      case '/api/industry-screen/map-nodes':
        return respond(route, nodes)
      case '/api/industry-screen/control-devices':
        return respond(route, [])
      case '/api/cameras':
        return respond(route, { items: [], total: 0 })
      case '/api/industry-screen/sensor-history':
        if (onHistory) return onHistory(route, url)
        break
    }
    throw new Error(`缺少管理端 API 夹具：${url.pathname}`)
  })
}

test('管理端登录后回到原受保护页面并保留查询参数', async ({ page }) => {
  await stubWeb(page, false)
  const layoutRequests: string[] = []
  page.on('request', (request) => {
    if (/\/MainLayout-[^/]+\.js$/.test(request.url())) layoutRequests.push(request.url())
  })

  await page.goto(`${WEB}/env/monitor?from=bookmark`)
  await expect(page).toHaveURL(/\/login\?redirect=/)
  const username = page.locator('input[autocomplete="username"]')
  await expect(username).toBeEditable()
  expect(layoutRequests).toHaveLength(0)
  await username.fill('e2e-admin')
  await page.locator('input[autocomplete="current-password"]').fill('LocalFixturePassword')
  await page.getByRole('button', { name: /^登\s*录$/ }).click()

  await expect(page).toHaveURL(`${WEB}/env/monitor?from=bookmark`)
  await expect(page.getByRole('button', { name: '水温计' })).toBeVisible()
  expect(layoutRequests).toHaveLength(1)

  await page.goto(`${WEB}/nyzy/system/user`)
  await expect(page).toHaveURL(`${WEB}/404`)
})

test('监控按需加载图表，快速切换及失败重试后仍显示当前传感器', async ({ page }) => {
  const first = Promise.withResolvers<void>()
  let secondAttempts = 0
  const charts: string[] = []
  page.on('request', (request) => {
    if (/\/vendor-echarts-[^/]+\.js$/.test(request.url())) charts.push(request.url())
  })
  await stubWeb(page, true, async (route, url) => {
    if (url.searchParams.get('sensorId') === '101') {
      await first.promise
      return respond(route, { unit: '℃', points: [] })
    }
    if (++secondAttempts === 1) {
      return route.fulfill({ status: 400, json: { success: false, message: '测试读取失败' } })
    }
    return respond(route, { unit: '%', points: [{ time: TIME, value: 31 }] })
  })

  try {
    await page.goto(`${WEB}/env/monitor`)
    const waterSensor = page.getByRole('button', { name: '水温计' })
    await expect(waterSensor).toBeVisible()
    await expect(page.getByRole('row', { name: /土壤墒情.*离线/ })).toBeVisible()
    expect(charts).toHaveLength(0)
    await Promise.all([
      page.waitForRequest((r) => r.url().includes('/sensor-history?sensorId=101')),
      waterSensor.click(),
    ])
    await page.getByRole('button', { name: '土壤墒情' }).click()
    await expect(page.getByText('历史数据加载失败')).toBeVisible()
    await page.getByRole('button', { name: '重试：历史数据加载失败' }).click()
    await expect(page.locator('canvas').first()).toBeVisible()
    first.resolve()
    await expect(page.getByText('历史曲线:土壤墒情')).toBeVisible()
    await expect(page.getByText('暂无历史数据')).toHaveCount(0)
    expect(charts).toHaveLength(1)
    expect(secondAttempts).toBe(2)
  } finally {
    first.resolve()
  }
})

test('门户上传文档并提交申报，随后在我的申报中看到记录', async ({ page }) => {
  const fixtureCookie = { 'Set-Cookie': 'XSRF-REQUEST=fixture; Path=/' }
  let title: string | undefined

  await stubApi(page, PORTAL, (route, url) => {
    switch (url.pathname) {
      case '/api/portal/auth/state':
        return respond(
          route,
          {
            authenticated: true,
            user: {
              id: 1,
              loginName: 'e2e-applicant',
              customerName: '测试用户',
              level: 'Personal',
            },
            unreadMessages: 0,
          },
          fixtureCookie,
        )
      case '/api/portal/categories':
      case '/api/portal/my/projects/acceptances':
        return respond(route, [])
      case '/api/portal/site-info':
        return respond(route, { icpNumber: '', policeNumber: '' })
      case '/api/portal/projects/42':
        return respond(route, {
          id: 42,
          title: PROJECT_TITLE,
          author: null,
          digest: null,
          contentHtml: '',
          coverImage: null,
          sourceUrl: null,
          startDate: null,
          endDate: null,
          createTime: TIME,
        })
      case '/api/portal/attachments/documents':
        expect(route.request().method()).toBe('POST')
        expect(route.request().headers()['content-type']).toMatch(
          /^multipart\/form-data; boundary=/,
        )
        expect(route.request().headers()['x-xsrf-token']).toBe('fixture')
        expect(route.request().postData()).toContain('e2e-application.pdf')
        return respond(route, { url: ATTACHMENT })
      case '/api/portal/my/projects/applies':
        if (route.request().method() === 'POST') {
          const body = route.request().postDataJSON()
          expect(body).toMatchObject({ publicityId: 42, attachments: ATTACHMENT })
          expect(route.request().headers()['idempotency-key']).toBeTruthy()
          title = body.title
          return respond(route, 17)
        }
        return respond(route, {
          items: title
            ? [
                {
                  id: 17,
                  publicityId: 42,
                  publicityTitle: PROJECT_TITLE,
                  title,
                  status: 'Pending',
                  rejectReason: null,
                  acceptanceDigest: null,
                  acceptancePassed: null,
                  acceptanceTime: null,
                  createTime: TIME,
                },
              ]
            : [],
          total: title ? 1 : 0,
        })
      default:
        throw new Error(`缺少门户 API 夹具：${url.pathname}`)
    }
  })

  await page.goto(`${PORTAL}/projects/42/apply`)
  await expect(page.getByRole('heading', { name: '项目申报' })).toBeVisible()
  await expect(page.locator('input[name="title"]')).toHaveValue(`「${PROJECT_TITLE}」申报`)
  await page.locator('input[name="title"]').fill('测试申报材料')
  const fileChooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '上传附件' }).click()
  await (
    await fileChooser
  ).setFiles({
    name: 'e2e-application.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n测试附件\n%%EOF\n'),
  })
  await expect(page.getByText('· e2e-application.pdf')).toBeVisible()
  await page.getByRole('button', { name: '提交申报' }).click()
  await expect(page).toHaveURL(`${PORTAL}/my-projects`)
  await expect(page.getByText('测试申报材料')).toBeVisible()
})
