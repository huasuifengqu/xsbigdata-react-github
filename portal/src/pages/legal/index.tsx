import { portalKeys } from '@shared/api/queries'
import { OpenSourceLicenses } from '@shared/components/OpenSourceLicenses'
import { SiteFooter } from '@shared/components/SiteFooter'
import { useQuery } from '@tanstack/react-query'

import { portalApi } from '../../api/portal'

/** 门户开源组件声明页(公开,与 /login 同级):登录前即可读声明;
 * 数据为构建期生成的 public/open-source-licenses.json,页脚同时展示 ICP/公安备案号。 */
export function OpenSourceLicensesPage() {
  const siteInfo = useQuery({
    queryKey: portalKeys.siteInfo(),
    queryFn: ({ signal }) => portalApi.content.siteInfo(signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })

  return (
    <div style={{ minHeight: '100vh', padding: 24, background: '#fff' }}>
      <OpenSourceLicenses />
      <SiteFooter icpNumber={siteInfo.data?.icpNumber} policeNumber={siteInfo.data?.policeNumber} />
    </div>
  )
}
