import { useEffect, useMemo, useState } from 'react'

/** 声明数据由 scripts/gen-notices.mjs 生成,落在各应用 public/open-source-licenses.json。 */
type NoticePackage = {
  ecosystem: 'npm' | 'nuget'
  name: string
  version: string
  license: string
  homepage?: string
  copyright?: string
  text: string
}

type NoticesFile = {
  generatedAt: string
  packages: NoticePackage[]
}

// 纯原生控件(2026-11-02):本页在门户与管理端共用,若引 antd Table/Input 会把
// 表格组件整包拖进门户 vendor 块(实测 +160KB);声明页只需列表+折叠,原生实现即可。
/**
 * 开源组件声明页:前端 bundle 与后端 NuGet 运行时闭包合并清单,提供组件名/版本/
 * 许可证与全文,满足分发时的第三方许可告知义务。
 */
export function OpenSourceLicenses() {
  const [data, setData] = useState<NoticesFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    fetch('/open-source-licenses.json', { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<NoticesFile>
      })
      .then(setData)
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof Error ? e.message : '声明数据加载失败')
      })
    return () => controller.abort()
  }, [])

  const rows = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    const list = data?.packages ?? []
    return q
      ? list.filter((p) => p.name.toLowerCase().includes(q) || p.license.toLowerCase().includes(q))
      : list
  }, [data, keyword])

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto' }}>
      <h2 style={{ marginTop: 0 }}>开源组件声明</h2>
      <p style={{ color: '#8c8c8c', fontSize: 13, lineHeight: 1.7 }}>
        本产品使用的第三方开源组件及其许可证清单(前端构建产物与后端运行时依赖合并口径)。
        {data && ` 生成时间:${new Date(data.generatedAt).toLocaleDateString('zh-CN')}。`}
        展开任一组件可查看许可证全文;各组件版权归其原作者所有。
      </p>
      {error && <p style={{ color: '#cf1322', fontSize: 13 }}>声明数据加载失败:{error}</p>}
      <input
        type="search"
        placeholder="按组件名或许可证筛选"
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        style={{
          width: '100%',
          maxWidth: 360,
          marginBottom: 16,
          padding: '6px 10px',
          border: '1px solid #d9d9d9',
          borderRadius: 4,
        }}
      />
      <div style={{ fontSize: 13 }}>
        {rows.map((p) => (
          <details
            key={`${p.ecosystem}:${p.name}@${p.version}`}
            style={{ borderBottom: '1px solid #f0f0f0', padding: '8px 0' }}
          >
            <summary style={{ cursor: 'pointer', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ color: '#8c8c8c', width: 56 }}>{p.ecosystem}</span>
              <strong style={{ flex: 1, minWidth: 180 }}>{p.name}</strong>
              <span style={{ color: '#8c8c8c', width: 120 }}>{p.version}</span>
              <span style={{ width: 140 }}>{p.license}</span>
            </summary>
            {(p.homepage || p.copyright) && (
              <p style={{ color: '#8c8c8c', margin: '8px 0 0' }}>
                {p.copyright && <span>{p.copyright} </span>}
                {p.homepage && (
                  <a href={p.homepage} target="_blank" rel="noopener noreferrer">
                    项目主页
                  </a>
                )}
              </p>
            )}
            <pre
              style={{
                margin: '8px 0 0',
                maxHeight: 320,
                overflow: 'auto',
                whiteSpace: 'pre-wrap',
                fontSize: 12,
                background: '#fafafa',
                padding: 12,
                border: '1px solid #f0f0f0',
              }}
            >
              {p.text || '该组件未随包分发许可证全文,请查阅其项目主页。'}
            </pre>
          </details>
        ))}
      </div>
    </div>
  )
}
