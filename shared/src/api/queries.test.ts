import { describe, expect, it } from 'vitest'

import { portalKeys } from './queries'

/**
 * 查询键单点(R2-1)的形状契约:层级前缀关系(整域失效 ⊇ 列表族 ⊇ 具体键)是
 * 缓存失效语义的根基;形状漂移 = 显式缓存语义变更,在这里先红。
 */
describe('portalKeys 层级契约', () => {
  it('域根片段是全部键的前缀', () => {
    expect(portalKeys.all).toEqual(['portal'])
    expect(portalKeys.captcha()).toEqual(['portal', 'captcha'])
    expect(portalKeys.profile()).toEqual(['portal', 'profile'])
    expect(portalKeys.myMessages()).toEqual(['portal', 'my-messages'])
  })

  it('文章列表族:slug 与分页维度入键(首页精选与栏目列表不互染)', () => {
    expect(portalKeys.articles.list('rice', 1, 8)).toEqual(['portal', 'articles', 'rice', 1, 8])
    expect(portalKeys.articles.list('rice', 1, 15)).not.toEqual(portalKeys.articles.list('rice', 1, 8))
  })

  it('供需:列表分类入键、详情独立命名空间', () => {
    expect(portalKeys.supply.list(null, 1)).toEqual(['portal', 'supply', null, 1])
    expect(portalKeys.supply.list('Land', 1)).toEqual(['portal', 'supply', 'Land', 1])
    expect(portalKeys.supply.detail(9)).toEqual(['portal', 'supply', 9])
  })

  it('我的供需:列表族与详情族前缀失效互不波及', () => {
    expect(portalKeys.mySupply.all).toEqual(['portal', 'my-supply'])
    expect(portalKeys.mySupply.list(2)).toEqual(['portal', 'my-supply', 'list', 2])
    expect(portalKeys.mySupply.detail(3)).toEqual(['portal', 'my-supply', 'detail', 3])
    expect(portalKeys.mySupply.detail(undefined)).toEqual(['portal', 'my-supply', 'detail', undefined])
  })

  it('项目申报:首页 scope 分档为两个离散键', () => {
    expect(portalKeys.projects.home('active')).toEqual(['portal', 'projects', 'home-active'])
    expect(portalKeys.projects.home('all')).toEqual(['portal', 'projects', 'home-all'])
  })
})
