import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./check-lint-boundaries.mjs', import.meta.url))

function scan(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'xsbigdata-boundaries-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  for (const dir of ['shared/src', 'web/src', 'portal/src'])
    mkdirSync(join(root, dir), { recursive: true })
  for (const [path, source] of Object.entries(files)) {
    const file = join(root, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, source, 'utf8')
  }
  const result = spawnSync(process.execPath, ['--max-old-space-size=64', script, root], {
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.ifError(result.error)
  assert.equal(result.signal, null, result.stderr)
  return result
}

const violations = [
  {
    name: 'domain 拒绝多行 UI 导入并给出声明所在行',
    path: 'shared/src/domain/ui.ts',
    source: "const 中文 = '农业'\r\nimport {\r\n  Button,\r\n} from 'antd/es/button'\r\n",
    line: 2,
    message: 'domain 层不得 import UI 库',
  },
  {
    name: 'vm 拒绝字面量动态 UI 导入',
    path: 'shared/src/vm/ui.ts',
    source: "const component = import('react-dom/client')",
    line: 1,
    message: 'vm 层不得 import UI 库',
  },
  {
    name: 'domain 拒绝仅供类型使用的 UI 依赖',
    path: 'shared/src/domain/ui.ts',
    source: "type View = import('react').ReactNode",
    line: 1,
    message: 'domain 层不得 import UI 库',
  },
  {
    name: 'store 拒绝相对路径 API 导入',
    path: 'web/src/stores/state.ts',
    source: "import { authApi } from '../api/auth'",
    line: 1,
    message: 'store 内不得 import api 模块',
  },
  {
    name: 'store 拒绝动态加载应用 API 和共享 HTTP',
    path: 'web/src/stores/nested/state.ts',
    source: "import('@/api/auth')\nimport('@shared/api/http')",
    line: 2,
    message: 'store 内不得 import api 模块',
    count: 2,
  },
  {
    name: 'Zod 静态、动态及转导出均被识别',
    path: 'portal/src/pages/form.ts',
    source: "import { z } from 'zod'\nawait import(`zod/v4`)\nexport { ZodError } from 'zod'",
    line: 3,
    message: 'zod 已退役',
    count: 3,
  },
  {
    name: 'domain 浏览器 IO 检查会结束并定位每处访问',
    path: 'shared/src/domain/location.ts',
    source: 'window.location.href\ndocument.title',
    line: 2,
    message: 'domain/vm 层禁浏览器 IO',
    count: 2,
  },
  {
    name: 'store 浏览器 IO 检查会结束并定位每处访问',
    path: 'portal/src/stores/storage.ts',
    source: "window.location.href\nlocalStorage.getItem('key')\ndocument.cookie",
    line: 3,
    message: 'store 内不得直写浏览器 IO',
    count: 3,
  },
  {
    name: '应用页面拒绝裸 fetch',
    path: 'web/src/pages/data.ts',
    source: "fetch('/api/data')",
    line: 1,
    message: '裸 fetch 被禁',
  },
  {
    name: '模板插值中的裸 fetch 也接受检查',
    path: 'web/src/pages/data.ts',
    source: "const result = `调试：${fetch('/api/data')}`",
    line: 1,
    message: '裸 fetch 被禁',
  },
  {
    name: '混合值和类型的 import 参与排序',
    path: 'portal/src/pages/form.ts',
    source:
      "import { z } from 'valibot'\nimport { toNavItems, type NavItem } from '@shared/api/types'",
    line: 2,
    message: '同组 import 未按字典序',
  },
]

for (const { name, path, source, line, message, count = 1 } of violations) {
  await test(name, (t) => {
    const { status, stderr } = scan(t, { [path]: source })
    assert.equal(status, 1, stderr)
    assert.ok(stderr.includes(`${path}:${line}  ${message}`), stderr)
    assert.equal(stderr.split(message).length - 1, count, stderr)
  })
}

await test('合法的共享导入、文本和测试豁免通过', (t) => {
  const { status, stderr } = scan(t, {
    'shared/src/domain/model.ts': [
      "import type { PagedResult } from '@shared/api/types'",
      "// import { Button } from 'antd'",
      "const example = \"import('zod'); window.location.href; fetch('/api')\"",
      'const pattern = /fetch\\(/',
    ].join('\n'),
    'shared/src/domain/model.test.ts': "import { Button } from 'antd'\nwindow.location.href",
    'web/src/stores/model.ts': [
      "import type { MenuNode } from '@shared/api/types'",
      '// window.location.href; document.cookie; localStorage',
    ].join('\n'),
    'portal/src/pages/model.test.ts': [
      "import './style.css'",
      "import { render } from '@testing-library/react'",
      "import type { NavItem } from '@shared/api/types'",
      "import { screen } from './ui'",
      "vi.mock('./ui', () => ({}))",
      "import { useState } from 'react'",
      "export { result } from '../state'",
    ].join('\n'),
    'web/src/lib/mapJson.ts': "fetch('/static/map.json')",
    'web/src/lib/farmland.ts': "fetch('/static/farmland.json')",
    'web/src/pages/static.ts': [
      '// boundaries-exempt: 静态资源',
      "fetch('/map/tiles.json')",
      "fetch('/map/labels.json') // boundaries-exempt: 静态资源",
      'const client = { fetch: () => null }',
      'client.fetch()',
    ].join('\n'),
  })
  assert.equal(status, 0, stderr)
})

await test('字符串中的标记不能豁免裸 fetch', (t) => {
  const { status, stderr } = scan(t, {
    'portal/src/pages/data.ts': [
      "const note = 'boundaries-exempt: 只是字符串'",
      "fetch('/api/data')",
    ].join('\n'),
  })
  assert.equal(status, 1, stderr)
  assert.ok(stderr.includes('portal/src/pages/data.ts:2  裸 fetch 被禁'), stderr)
})

await test('源码无法解析时报告文件和行号', (t) => {
  const { status, stderr } = scan(t, { 'web/src/pages/data.ts': 'const broken = ;' })
  assert.equal(status, 1, stderr)
  assert.ok(stderr.includes('web/src/pages/data.ts:1  无法解析源码'), stderr)
})
