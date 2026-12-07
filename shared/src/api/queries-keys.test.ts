import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import {
  alertEventKeys,
  auditLogKeys,
  authKeys,
  baseKeys,
  cameraKeys,
  censusKeys,
  commKeys,
  controllerKeys,
  dataQualityKeys,
  deviceClassKeys,
  deviceModelKeys,
  dvrKeys,
  etlKeys,
  menuKeys,
  monitorKeys,
  plotKeys,
  portalAdminKeys,
  portalKeys,
  quarantineKeys,
  roleKeys,
  screenKeys,
  sensorKeys,
  settingKeys,
  userKeys,
  wbKeys,
} from './queries'

/**
 * 对账各域的键形状、失效前缀和设备筛选范围；门户主族由 queries.test.ts 覆盖。
 */

describe('门户用户侧其余键', () => {
  it('域根是 portal 数组本身,单键工厂各归其位', () => {
    expect(portalKeys.all).toEqual(['portal'])
    expect(portalKeys.categories()).toEqual(['portal', 'categories'])
    expect(portalKeys.stats()).toEqual(['portal', 'stats'])
    expect(portalKeys.article(9)).toEqual(['portal', 'article', 9])
    expect(portalKeys.myAcceptances()).toEqual(['portal', 'my-acceptances'])
    expect(portalKeys.expertThreads()).toEqual(['portal', 'expert-threads'])
    expect(portalKeys.expertThread(7)).toEqual(['portal', 'expert-thread', 7])
    expect(portalKeys.expertThread(null)).toEqual(['portal', 'expert-thread', null])
  })

  it('文章族根与供需/项目族根、我的申报族', () => {
    expect(portalKeys.articles.all).toEqual(['portal', 'articles'])
    expect(portalKeys.supply.all).toEqual(['portal', 'supply'])
    expect(portalKeys.supply.home()).toEqual(['portal', 'supply', 'home'])
    expect(portalKeys.projects.all).toEqual(['portal', 'projects'])
    expect(portalKeys.projects.list(3)).toEqual(['portal', 'projects', 3])
    expect(portalKeys.project(5)).toEqual(['portal', 'project', 5])
    expect(portalKeys.myApplies.all).toEqual(['portal', 'my-applies'])
    expect(portalKeys.myApplies.list(2)).toEqual(['portal', 'my-applies', 2])
  })
})

describe('门户管理侧键', () => {
  it('审核域各键(域根前缀 portal-admin)', () => {
    expect(portalAdminKeys.all).toEqual(['portal-admin'])
    expect(portalAdminKeys.users()).toEqual(['portal-admin', 'users'])
    expect(portalAdminKeys.supply()).toEqual(['portal-admin', 'supply'])
    expect(portalAdminKeys.applies()).toEqual(['portal-admin', 'applies'])
    expect(portalAdminKeys.applyApprovedOptions()).toEqual([
      'portal-admin',
      'applies',
      'approved-options',
    ])
    expect(portalAdminKeys.publicities()).toEqual(['portal-admin', 'publicities'])
    expect(portalAdminKeys.publicity(4)).toEqual(['portal-admin', 'publicities', 4])
    expect(portalAdminKeys.publicity(undefined)).toEqual(['portal-admin', 'publicities', undefined])
    expect(portalAdminKeys.acceptances()).toEqual(['portal-admin', 'acceptances'])
    expect(portalAdminKeys.messages(12)).toEqual(['portal-admin', 'messages', 12])
    expect(portalAdminKeys.messages(undefined)).toEqual(['portal-admin', 'messages', undefined])
  })

  it('站内信线程:未读过滤档与全量档是两个离散键', () => {
    expect(portalAdminKeys.messageThreads()).toEqual(['portal-admin', 'messages', 'threads'])
    expect(portalAdminKeys.messageThreads(true)).toEqual([
      'portal-admin',
      'messages',
      'threads',
      true,
    ])
    expect(portalAdminKeys.messageThreads(false)).toEqual([
      'portal-admin',
      'messages',
      'threads',
      false,
    ])
  })
})

describe('大屏域键', () => {
  it('产业/设备/电力各屏键按 industry/deviceId 维度展开', () => {
    expect(screenKeys.all).toEqual(['screen'])
    expect(screenKeys.overview()).toEqual(['screen', 'overview'])
    expect(screenKeys.variety('rice')).toEqual(['screen', 'variety', 'rice'])
    expect(screenKeys.trends('rice')).toEqual(['screen', 'trends', 'rice'])
    expect(screenKeys.industryYield('rice')).toEqual(['screen', 'industry-yield', 'rice'])
    expect(screenKeys.nodes('rice')).toEqual(['screen', 'nodes', 'rice'])
    expect(screenKeys.points('rice')).toEqual(['screen', 'points', 'rice'])
    expect(screenKeys.ctrl('rice')).toEqual(['screen', 'ctrl', 'rice'])
    expect(screenKeys.deviceStatus('rice')).toEqual(['screen', 'device-status', 'rice'])
    expect(screenKeys.valve(6)).toEqual(['screen', 'valve', 6])
    expect(screenKeys.sensorHistory(8)).toEqual(['screen', 'sensor-history', 8])
    expect(screenKeys.alarmMonthly('rice')).toEqual(['screen', 'alarm-monthly', 'rice'])
    expect(screenKeys.farmlandConfig('rice')).toEqual(['screen', 'farmland-config', 'rice'])
  })

  it('单例键与设备信息族(状态/实时/历史/预警按 deviceId 变体)', () => {
    expect(screenKeys.collectPoints()).toEqual(['screen', 'collect-points'])
    expect(screenKeys.environment()).toEqual(['screen', 'environment'])
    expect(screenKeys.soilMonthly()).toEqual(['screen', 'soil-monthly'])
    expect(screenKeys.weather()).toEqual(['screen', 'weather'])
    expect(screenKeys.powerAlarms()).toEqual(['screen', 'power-alarms'])
    expect(screenKeys.machineryViewUrl()).toEqual(['screen', 'machinery-view-url'])
    expect(screenKeys.deviceInfo.all).toEqual(['screen', 'device-info'])
    expect(screenKeys.deviceInfo.status(1)).toEqual(['screen', 'device-info', 'status', 1])
    expect(screenKeys.deviceInfo.realtime(1)).toEqual(['screen', 'device-info', 'realtime', 1])
    expect(screenKeys.deviceInfo.history(1)).toEqual(['screen', 'device-info', 'history', 1])
    expect(screenKeys.deviceInfo.warnings(1)).toEqual(['screen', 'device-info', 'warnings', 1])
  })
})

describe('工作台域键', () => {
  it('web wb 域各键', () => {
    expect(wbKeys.all).toEqual(['wb'])
    expect(wbKeys.area()).toEqual(['wb', 'area'])
    expect(wbKeys.rank()).toEqual(['wb', 'rank'])
    expect(wbKeys.yield('rice')).toEqual(['wb', 'yield', 'rice'])
    expect(wbKeys.deviceStatus()).toEqual(['wb', 'device-status'])
    expect(wbKeys.nodes(3, 0)).toEqual(['wb', 'nodes', 3, 0])
    expect(wbKeys.nodes(null, 0)).toEqual(['wb', 'nodes', null, 0])
    expect(wbKeys.cameras()).toEqual(['wb', 'cameras'])
    expect(wbKeys.plants()).toEqual(['wb', 'plants'])
    expect(wbKeys.alerts()).toEqual(['wb', 'alerts'])
    expect(wbKeys.alarmMonthly()).toEqual(['wb', 'alarm-monthly'])
  })
})

describe('普查/监控域键', () => {
  it('census 域:统计表单域四键共用形状', () => {
    expect(censusKeys.all).toEqual(['census'])
    expect(censusKeys.geographies()).toEqual(['census', 'geographies'])
    expect(censusKeys.geographyTree()).toEqual(['census', 'geographies', 'tree'])
    expect(censusKeys.plants()).toEqual(['census', 'plants'])
    expect(censusKeys.plantItems()).toEqual(['census', 'plants', 'items'])
    expect(censusKeys.varietySurveys()).toEqual(['census', 'variety-surveys'])
    expect(censusKeys.entities()).toEqual(['census', 'entities'])
    expect(censusKeys.statTable('annual-stats')).toEqual(['census', 'annual-stats'])
    expect(censusKeys.statTable('land-proportions')).toEqual(['census', 'land-proportions'])
  })

  it('monitor 域', () => {
    expect(monitorKeys.all).toEqual(['monitor'])
    expect(monitorKeys.nodes()).toEqual(['monitor', 'nodes'])
    expect(monitorKeys.cameras()).toEqual(['monitor', 'cameras'])
    expect(monitorKeys.ctrl()).toEqual(['monitor', 'ctrl'])
  })

  it('设备查询按产业、基地和读数窗口隔离', () => {
    const client = new QueryClient()
    client.setQueryData(monitorKeys.nodes(), '无筛选，默认窗口')
    client.setQueryData(screenKeys.nodes('粮油'), '粮油')
    client.setQueryData(wbKeys.nodes(3, 0), '基地 3，不限窗口')
    client.setQueryData(wbKeys.nodes(3, 24), '基地 3，近 24 小时')
    client.setQueryData(monitorKeys.ctrl(), '无筛选控制器')
    client.setQueryData(screenKeys.ctrl('粮油'), '粮油控制器')

    expect(client.getQueryData(monitorKeys.nodes())).toBe('无筛选，默认窗口')
    expect(client.getQueryData(screenKeys.nodes('粮油'))).toBe('粮油')
    expect(client.getQueryData(screenKeys.nodes('水产'))).toBeUndefined()
    expect(client.getQueryData(wbKeys.nodes(3, 0))).toBe('基地 3，不限窗口')
    expect(client.getQueryData(wbKeys.nodes(3, 24))).toBe('基地 3，近 24 小时')
    expect(client.getQueryData(wbKeys.nodes(4, 0))).toBeUndefined()
    expect(client.getQueryData(monitorKeys.ctrl())).toBe('无筛选控制器')
    expect(client.getQueryData(screenKeys.ctrl('粮油'))).toBe('粮油控制器')
    expect(client.getQueryData(screenKeys.ctrl('水产'))).toBeUndefined()
    client.clear()
  })
})

describe('长尾域根键', () => {
  it('告警/审计/认证/基地/地块/菜单', () => {
    expect(alertEventKeys.all).toEqual(['alert-events'])
    expect(alertEventKeys.unreadCount()).toEqual(['alert-events', 'unread-count'])
    expect(auditLogKeys.all).toEqual(['audit-logs'])
    expect(authKeys.setupState()).toEqual(['auth', 'setup-state'])
    expect(authKeys.passwordPolicy()).toEqual(['auth', 'password-policy'])
    expect(portalKeys.passwordPolicy()).toEqual(['portal', 'password-policy'])
    expect(baseKeys.all).toEqual(['bases'])
    expect(baseKeys.items()).toEqual(['bases', 'items'])
    expect(plotKeys.all).toEqual(['plots'])
    expect(plotKeys.items()).toEqual(['plots', 'items'])
    expect(plotKeys.itemsByBase(2)).toEqual(['plots', 'items', 2])
    expect(plotKeys.itemsByBase(null)).toEqual(['plots', 'items', null])
    expect(menuKeys.all).toEqual(['menus'])
  })

  it('角色/用户/设备档案/通信链路', () => {
    expect(roleKeys.all).toEqual(['roles'])
    expect(roleKeys.menus(9)).toEqual(['roles', 9, 'menus'])
    expect(userKeys.all).toEqual(['users'])
    expect(userKeys.bases(4)).toEqual(['users', 4, 'bases'])
    expect(deviceClassKeys.all).toEqual(['device-classes'])
    expect(deviceClassKeys.items()).toEqual(['device-classes', 'items'])
    expect(deviceModelKeys.all).toEqual(['device-models'])
    expect(deviceModelKeys.items('Dvr')).toEqual(['device-models', 'items', 'Dvr'])
    expect(deviceModelKeys.items()).toEqual(['device-models', 'items', ''])
    expect(commKeys.all).toEqual(['comms'])
    expect(commKeys.items()).toEqual(['comms', 'items'])
    expect(dvrKeys.all).toEqual(['dvrs'])
    expect(dvrKeys.items()).toEqual(['dvrs', 'items'])
    expect(sensorKeys.all).toEqual(['sensors'])
    expect(cameraKeys.all).toEqual(['cameras'])
    expect(controllerKeys.all).toEqual(['controllers'])
  })

  it('ETL/隔离区/数据质量/系统设置', () => {
    expect(etlKeys.all).toEqual(['etl'])
    expect(etlKeys.states()).toEqual(['etl', 'states'])
    expect(etlKeys.runs()).toEqual(['etl', 'runs'])
    expect(etlKeys.summary()).toEqual(['etl', 'summary'])
    expect(quarantineKeys.all).toEqual(['quarantine'])
    expect(quarantineKeys.summary()).toEqual(['quarantine', 'summary'])
    expect(dataQualityKeys.all).toEqual(['data-quality'])
    expect(dataQualityKeys.summary(30)).toEqual(['data-quality', 'summary', 30])
    expect(dataQualityKeys.detail('completeness', 30)).toEqual([
      'data-quality',
      'detail',
      'completeness',
      '30',
    ])
    expect(settingKeys.external()).toEqual(['settings', 'external'])
    expect(settingKeys.machinery()).toEqual(['settings', 'machinery'])
    expect(settingKeys.deviceInfo()).toEqual(['settings', 'device-info'])
    expect(settingKeys.passwordPolicy()).toEqual(['settings', 'password-policy'])
  })
})
