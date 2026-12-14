import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { muteUnhandledRejection } from '../../../test/processGuard'
import { renderPage } from '../../../test/ui'

import { SettingPage } from './index'

// 探测失败臂会触发页面 `void mutateAsync()` 的逃逸 rejection(见 processGuard 说明)
muteUnhandledRejection()

/**
 * 系统设置页直测:外部服务地址卡的"先保存再探测"编排与空地址拦截、
 * 平台卡(无人农机)密码留空不改与测试连接、配置加载失败降级。
 */

const mocks = vi.hoisted(() => ({
  mapGet: vi.fn(),
  mapSave: vi.fn(),
  externalGet: vi.fn(),
  externalSave: vi.fn(),
  externalProbe: vi.fn(),
  machineryGet: vi.fn(),
  machinerySave: vi.fn(),
  machineryViewUrl: vi.fn(),
  deviceInfoGet: vi.fn(),
  deviceInfoSave: vi.fn(),
  deviceInfoCollectPoints: vi.fn(),
  policyGet: vi.fn(),
  policySave: vi.fn(),
}))

vi.mock('@/api/admin', () => ({
  adminApi: {
    settings: {
      map: { get: mocks.mapGet, save: mocks.mapSave },
      external: {
        get: mocks.externalGet,
        save: mocks.externalSave,
        probe: mocks.externalProbe,
      },
      passwordPolicy: {
        get: mocks.policyGet,
        save: mocks.policySave,
      },
    },
    machinery: {
      config: {
        get: mocks.machineryGet,
        save: mocks.machinerySave,
        viewUrl: mocks.machineryViewUrl,
      },
    },
    deviceInfo: {
      config: {
        get: mocks.deviceInfoGet,
        save: mocks.deviceInfoSave,
        collectPoints: mocks.deviceInfoCollectPoints,
      },
    },
  },
}))

const EXTERNAL = { bi9930: 'http://10.0.0.9:9930', insect: null, huace: null, power: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.mapGet.mockResolvedValue({
    provider: null,
    keyTencent: null,
    keyBaidu: 'keep',
    keyGaode: null,
  })
  mocks.mapSave.mockResolvedValue(null)
  mocks.externalGet.mockResolvedValue(EXTERNAL)
  mocks.externalSave.mockResolvedValue(null)
  mocks.externalProbe.mockResolvedValue({ reachable: true })
  mocks.machineryGet.mockResolvedValue({
    baseUrl: 'https://um.example.cn',
    username: 'ops',
    hasPassword: true,
  })
  mocks.machinerySave.mockResolvedValue(null)
  mocks.machineryViewUrl.mockResolvedValue({ viewUrl: 'https://um.example.cn/view' })
  mocks.deviceInfoGet.mockResolvedValue({ baseUrl: null, username: null, hasPassword: false })
  mocks.deviceInfoSave.mockResolvedValue(null)
  mocks.deviceInfoCollectPoints.mockResolvedValue([])
  mocks.policyGet.mockResolvedValue({ customDenyTokens: null })
  mocks.policySave.mockResolvedValue(null)
})

describe('腾讯地图配置', () => {
  it('启用和停用百度地图不覆盖已有密钥', async () => {
    const config = { provider: 'tencent', keyTencent: 't', keyBaidu: 'keep', keyGaode: 'g' }
    mocks.mapGet.mockResolvedValue(config)
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await userEvent.click(await screen.findByRole('button', { name: '保存并启用百度地图' }))
    await screen.findByText('已启用')
    expect(mocks.mapSave).toHaveBeenCalledWith({ ...config, provider: 'baidu' })
    mocks.mapGet.mockResolvedValue({ ...config, provider: 'baidu' })
    await userEvent.click(screen.getByRole('button', { name: '切回内置地图' }))
    await waitFor(() => expect(mocks.mapSave).toHaveBeenLastCalledWith(config))
  })

  it('更新腾讯密钥不切走百度产业地图', async () => {
    const config = { provider: 'baidu', keyTencent: 't', keyBaidu: 'keep', keyGaode: null }
    mocks.mapGet.mockResolvedValue(config)
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await userEvent.type(await screen.findByLabelText('JavaScript API GL Key'), 'new')
    await userEvent.click(screen.getByRole('button', { name: '保存地图配置' }))
    await waitFor(() =>
      expect(mocks.mapSave).toHaveBeenCalledWith({ ...config, keyTencent: 'new' }),
    )
  })
  it('保存浏览器 Key 并保留其他地图设置', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    const key = await screen.findByLabelText('JavaScript API GL Key')
    await userEvent.type(key, ' demo ')
    await userEvent.click(screen.getByRole('button', { name: '保存地图配置' }))
    await screen.findByText('已保存，请刷新已打开的地图页面')
    expect(mocks.mapSave).toHaveBeenCalledWith({
      provider: 'tencent',
      keyTencent: 'demo',
      keyBaidu: 'keep',
      keyGaode: null,
    })
  })
})

describe('系统设置页:外部服务地址', () => {
  it('配置回显到输入框', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    expect(await screen.findByDisplayValue('http://10.0.0.9:9930')).toBeTruthy()
  })

  it('空地址点测试连接:就地警示且不发任何请求', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByDisplayValue('http://10.0.0.9:9930')

    // "虫情监测平台"地址为空
    const probeButtons = screen.getAllByRole('button', { name: /测\s*试\s*连\s*接/ })
    await userEvent.click(probeButtons[1]!)

    expect(await screen.findByText('请先填写地址并保存')).toBeTruthy()
    expect(mocks.externalSave).not.toHaveBeenCalled()
    expect(mocks.externalProbe).not.toHaveBeenCalled()
  })

  it('测试连接:先保存再探测,探测通过呈现连接正常', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByDisplayValue('http://10.0.0.9:9930')

    await userEvent.click(screen.getAllByRole('button', { name: /测\s*试\s*连\s*接/ })[0]!)

    await waitFor(() => expect(mocks.externalProbe).toHaveBeenCalledWith('bi9930'))
    await waitFor(() => expect(screen.getByText('连接正常')).toBeTruthy())
    expect(mocks.externalSave).toHaveBeenCalledWith(
      expect.objectContaining({ bi9930: 'http://10.0.0.9:9930' }),
    )
  })

  it('探测不可达:直接呈现"目标服务不可达"文案', async () => {
    mocks.externalProbe.mockResolvedValue({ reachable: false })
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByDisplayValue('http://10.0.0.9:9930')

    await userEvent.click(screen.getAllByRole('button', { name: /测\s*试\s*连\s*接/ })[0]!)
    // 可达性结论不再走 throw(会被 apiErrorMessage 折算成兜底),直接落 notice 展示
    expect(await screen.findByText('目标服务不可达')).toBeTruthy()
    expect(mocks.externalProbe).toHaveBeenCalledWith('bi9930')
  })

  it('保存:提交四项地址载荷并提示保存成功', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByDisplayValue('http://10.0.0.9:9930')

    await userEvent.click(screen.getAllByRole('button', { name: /保\s*存/ })[0]!)
    await waitFor(() =>
      expect(mocks.externalSave).toHaveBeenCalledWith({
        bi9930: 'http://10.0.0.9:9930',
        insect: '',
        huace: '',
        power: '',
      }),
    )
    expect(await screen.findByText('保存成功')).toBeTruthy()
  })
})

describe('系统设置页:无人农机平台卡', () => {
  it('已配置密码时占位提示留空不改;密码留空保存不携带 password 键', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    expect(await screen.findByText('无人农机平台')).toBeTruthy()

    expect(await screen.findByPlaceholderText('已配置(留空 = 不修改)')).toBeTruthy()

    const saveButtons = screen.getAllByRole('button', { name: /保\s*存/ })
    await userEvent.click(saveButtons[1]!)
    await waitFor(() => expect(mocks.machinerySave).toHaveBeenCalled())
    expect(mocks.machinerySave).toHaveBeenCalledWith({
      baseUrl: 'https://um.example.cn',
      username: 'ops',
    })
  })

  it('填写新密码后保存,载荷携带 password', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    expect(await screen.findByPlaceholderText('已配置(留空 = 不修改)')).toBeTruthy()

    const pwd = document.querySelector('input[type="password"]') as HTMLInputElement
    await userEvent.type(pwd, 'NewPass#123')
    await userEvent.click(screen.getAllByRole('button', { name: /保\s*存/ })[1]!)

    await waitFor(() => expect(mocks.machinerySave).toHaveBeenCalled())
    expect(mocks.machinerySave).toHaveBeenCalledWith({
      baseUrl: 'https://um.example.cn',
      username: 'ops',
      password: 'NewPass#123',
    })
  })

  it('测试连接走代理探测,成功呈现平台文案', async () => {
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByText('无人农机平台')

    // 口径统一后外部服务地址卡的同名按钮也在页面上,须按卡片收窄查询范围
    const machineryCard = screen.getByText('无人农机平台').closest('.ant-card') as HTMLElement
    await userEvent.click(
      await within(machineryCard).findByRole('button', { name: /测\s*试\s*连\s*接/ }),
    )
    expect(await screen.findByText('连接正常,已成功获取无人农机平台会话')).toBeTruthy()
    expect(mocks.machineryViewUrl).toHaveBeenCalled()
  })

  it('配置加载失败:卡内降级为错误提示', async () => {
    mocks.machineryGet.mockRejectedValueOnce(new Error('boom'))
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    expect(await screen.findByText('配置加载失败')).toBeTruthy()
  })
})

describe('系统设置页:口令策略卡(密码方案批次 4)', () => {
  it('无 systemSetting:manage 权限整卡不渲染(端点同权限码,不露加载失败)', async () => {
    renderPage(<SettingPage />, { permissions: [] })
    await screen.findByDisplayValue('http://10.0.0.9:9930')
    expect(screen.queryByText('口令策略')).toBeNull()
    expect(mocks.policyGet).not.toHaveBeenCalled()
  })

  it('违禁词回显到文本域,保存提交全量载荷并提示保存成功', async () => {
    mocks.policyGet.mockResolvedValue({ customDenyTokens: '项目部\n办公室' })
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    // 多行回显:displayValue 的 exact 匹配默认 collapse 空白而查询串原样保留换行,
    // 须显式关掉 collapse/trim 才能精确比对带换行的值
    expect(
      await screen.findByDisplayValue('项目部\n办公室', { collapseWhitespace: false, trim: false }),
    ).toBeTruthy()

    await userEvent.click(screen.getAllByRole('button', { name: /保\s*存/ })[3]!)
    await waitFor(() =>
      expect(mocks.policySave).toHaveBeenCalledWith({ customDenyTokens: '项目部\n办公室' }),
    )
    expect(await screen.findByText('保存成功')).toBeTruthy()
  })

  it('清空违禁词保存:空内容归一 null = 恢复默认词表', async () => {
    mocks.policyGet.mockResolvedValue({ customDenyTokens: '项目部' })
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    const area = await screen.findByDisplayValue('项目部')
    await userEvent.clear(area)
    await userEvent.click(screen.getAllByRole('button', { name: /保\s*存/ })[3]!)
    await waitFor(() => expect(mocks.policySave).toHaveBeenCalledWith({ customDenyTokens: null }))
  })

  it('保存失败:卡内错误 Alert 回显兜底文案', async () => {
    mocks.policyGet.mockResolvedValue({ customDenyTokens: '项目部' })
    mocks.policySave.mockRejectedValueOnce(new Error('boom'))
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    await screen.findByDisplayValue('项目部')

    await userEvent.click(screen.getAllByRole('button', { name: /保\s*存/ })[3]!)
    expect(await screen.findByText('操作失败,请重试')).toBeTruthy()
  })

  it('配置加载失败:卡内降级为错误提示', async () => {
    mocks.policyGet.mockRejectedValueOnce(new Error('boom'))
    renderPage(<SettingPage />, { permissions: ['systemSetting:manage'] })
    expect(await screen.findByText('配置加载失败')).toBeTruthy()
  })
})
