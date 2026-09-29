/**
 * 契约同形的页面测试载荷(与 api/portal.test.ts 同源,逐字段满足 portal 域生成守卫):
 * 读路径载荷必须整体过守卫才进消费侧,字段缺一即拒(如 PublicityListItem 的
 * startDate/endDate 必须在场,null 可)。页面测试经 fetch 桩下发这些载荷。
 */

/** 分页信封载荷。 */
export function paged<T>(items: T[], total = items.length): { items: T[]; total: number } {
  return { items, total }
}

export const SESSION_USER = {
  id: 7,
  loginName: 'portal-user',
  customerName: null,
  level: 'Personal',
}
export const AUTHED_STATE = { authenticated: true, user: SESSION_USER, unreadMessages: 2 }
export const CHALLENGE = { captchaId: 'cap-1', image: 'data:image/png;base64,AAA' }

export const PROFILE = {
  id: 7,
  loginName: 'portal-user',
  customerName: '门户用户',
  idCardType: 1,
  idCardNo: '110101199001011234',
  mobilePhone: '13800000000',
  email: 'user@example.com',
  level: 'Personal',
  companyName: null,
  companyTaxNo: null,
  bio: '一句话简介',
  status: 'Approved',
}

/** 企业档资料(ProfileForm 的公司字段分支)。 */
export const ENTERPRISE_PROFILE = {
  ...PROFILE,
  id: 8,
  loginName: 'ent-user',
  level: 'Enterprise',
  companyName: '示例农业公司',
  companyTaxNo: '91320205XXXXXXXX1A',
}

export const ARTICLE_ITEM = {
  id: 1,
  title: '资讯文章标题',
  summary: null,
  categorySlug: 'news',
  publishedAt: '2026-01-01T08:00:00Z',
}

export const ARTICLE_DETAIL = {
  id: 5,
  title: '文章详情标题',
  categorySlug: 'news',
  contentHtml: '<p>正文段落</p>',
  source: '锡山发布',
  publishedAt: '2026-01-01T08:00:00Z',
}

export const PUBLICITY_ITEM = {
  id: 9,
  title: '项目公示标题',
  author: null,
  digest: '公示摘要一句话',
  coverImage: null,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  createTime: '2026-01-01T08:00:00Z',
}

export const PUBLICITY_DETAIL = {
  id: 9,
  title: '项目详情标题',
  author: '管理员',
  digest: null,
  contentHtml: '<p>富文本正文</p>',
  coverImage: null,
  sourceUrl: null,
  startDate: '2026-01-01',
  endDate: '2099-12-31',
  createTime: '2026-01-01T08:00:00Z',
}

export const SUPPLY_ITEM = {
  id: 3,
  category: 'Land',
  title: '土地流转供需',
  content: '一百亩水田对外流转,详情面谈。',
  contactName: null,
  contactPhone: '13900000000',
  images: null,
  createTime: '2026-01-01T08:00:00Z',
}

/** 带图片组的供需详情(协议白名单判据:伪协议条目必须被滤掉)。 */
export const SUPPLY_ITEM_WITH_IMAGES = {
  ...SUPPLY_ITEM,
  id: 6,
  title: '带图供需',
  images: '/portal-files/a.png,javascript:alert(1)',
}

export const MY_SUPPLY_PUBLISHED = {
  id: 3,
  category: 'Land',
  title: '已发布供需',
  status: 'Published',
  rejectReason: null,
  createTime: '2026-01-01T08:00:00Z',
}

export const MY_SUPPLY_REJECTED = {
  ...MY_SUPPLY_PUBLISHED,
  id: 4,
  title: '被驳回供需',
  status: 'Rejected',
  rejectReason: '联系方式不完整',
}

export const MY_SUPPLY_PENDING = {
  ...MY_SUPPLY_PUBLISHED,
  id: 5,
  title: '待审核供需',
  status: 'PendingReview',
}

export const MY_SUPPLY_DETAIL = {
  ...MY_SUPPLY_REJECTED,
  content: '被驳回供需的详情正文。',
  contactName: '张三',
  contactPhone: '13900000000',
  images: null,
  updateTime: '2026-01-02T08:00:00Z',
}

export const MY_APPLY_PENDING = {
  id: 1,
  publicityId: 9,
  publicityTitle: '项目公示标题',
  title: '待审申报标题',
  status: 'Pending',
  rejectReason: null,
  acceptanceDigest: null,
  acceptancePassed: null,
  acceptanceTime: null,
  createTime: '2026-01-01T08:00:00Z',
}

export const MY_APPLY_ACCEPTED = {
  ...MY_APPLY_PENDING,
  id: 2,
  title: '已验收申报标题',
  status: 'Approved',
  acceptanceDigest: '验收意见:同意通过',
  acceptancePassed: true,
  acceptanceTime: '2026-02-01T08:00:00Z',
}

export const MY_ACCEPTANCE_ITEM = {
  id: 1,
  applyId: 1,
  applyTitle: '验收对象申报标题',
  publicityTitle: '项目公示标题',
  digest: '验收意见:同意通过',
  passed: true,
  createTime: '2026-01-01T08:00:00Z',
}

/** 他人发来的留言(sender=Staff)。 */
export const MESSAGE_FROM_STAFF = {
  id: 1,
  sender: 'Staff',
  senderName: null,
  content: '您好,已收到您的咨询',
  createTime: '2026-01-01T08:00:00Z',
}

/** 自己发出去的留言(sender=User)。 */
export const MESSAGE_FROM_SELF = {
  id: 2,
  sender: 'User',
  senderName: null,
  content: '我想咨询申报材料',
  createTime: '2026-01-01T09:00:00Z',
}

export const THREAD_ITEM = {
  userId: 2,
  userName: null,
  unreadCount: 1,
  lastContent: '最后一条留言',
  lastTime: '2026-01-01T08:00:00Z',
}
