// 判据自测：「红得起来才叫门禁」。
// 跑法：npm run test:release-pack（node --test，与 check-lint-boundaries.test.mjs 同款约定）
import { strict as assert } from 'node:assert'
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import {
  archiveEntryProblem,
  classifyReleasePath,
  isExecutableRel,
  missingIndexAssets,
  normalizeModes,
  scanReleaseTree,
  staticAssetEndpointCount,
  stripMachineConfig,
} from './release-pack.mjs'

const roots = []
function makeTree(files) {
  const dir = mkdtempSync(join(tmpdir(), 'release-pack-test-'))
  roots.push(dir)
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel)
    mkdirSync(join(abs, '..'), { recursive: true })
    writeFileSync(abs, content)
  }
  return dir
}
after(() => {
  for (const dir of roots) rmSync(dir, { recursive: true, force: true })
})

describe('路径判据', () => {
  it('拒隐藏文件与隐藏目录', () => {
    assert.match(classifyReleasePath('.env.local'), /隐藏/)
    assert.match(classifyReleasePath('server/.build-fingerprint.json'), /隐藏/)
  })

  it('拒生产配置真身，放行 example 模板与 Development', () => {
    assert.match(classifyReleasePath('server/appsettings.Production.json'), /本机配置/)
    assert.equal(classifyReleasePath('server/appsettings.Production.json.example'), null)
    assert.equal(classifyReleasePath('server/appsettings.json'), null)
    assert.equal(classifyReleasePath('server/appsettings.Development.json'), null)
    assert.match(classifyReleasePath('server/appsettings.Production.local.json'), /本地配置/)
  })

  it('拒映射、调试符号与前后端源码', () => {
    assert.match(classifyReleasePath('server/wwwroot/assets/index-abc.js.map'), /后缀/)
    assert.match(classifyReleasePath('server/XsBigData.Api.pdb'), /后缀/)
    assert.match(classifyReleasePath('src/Program.cs'), /后缀/)
    assert.match(classifyReleasePath('web/src/main.tsx'), /后缀/)
  })

  it('拒门户上传的两个运行时根', () => {
    assert.match(classifyReleasePath('server/portal-files/2026/12/a.png'), /运行时数据/)
    assert.match(classifyReleasePath('server/portal-files-staging/tmp.bin'), /运行时数据/)
  })

  it('放行真实交付面', () => {
    assert.equal(classifyReleasePath('server/wwwroot/index.html'), null)
    assert.equal(classifyReleasePath('server/wwwroot/assets/index-Bd3f.js'), null)
    assert.equal(classifyReleasePath('server/farmland-images/plot-1.png'), null)
    assert.equal(classifyReleasePath('portal/index.html'), null)
    assert.equal(classifyReleasePath('server/XsBigData.Api.dll'), null)
    assert.equal(classifyReleasePath('server/XsBigData.Api.deps.json'), null)
  })
})

describe('暂存树扫描', () => {
  it('干净树通过', () => {
    const tree = makeTree({ 'server/appsettings.json': '{"Logging":{"LogLevel":"Information"}}' })
    const scan = scanReleaseTree(tree, { root: tree })
    assert.deepEqual(scan.failures, [])
    assert.equal(scan.files.length, 1)
  })

  it('连接串里的真口令命中', () => {
    const tree = makeTree({
      'server/appsettings.json': '{"Default":"Host=db;Port=5432;Password=Sup3rS3cret!;Database=x"}',
    })
    const { failures } = scanReleaseTree(tree, { root: tree })
    assert.equal(failures.length, 1)
    assert.match(failures[0], /连接串口令段/)
    // 只报形态名，不回显值
    assert.ok(!failures[0].includes('Sup3rS3cret'))
  })

  it('UI 文案与比较运算不误判', () => {
    const tree = makeTree({
      'server/wwwroot/assets/index-abc.js':
        'oldPassword="请输入旧密码";if(ChangePassword===!0){credentials:"same-origin"}',
    })
    assert.deepEqual(scanReleaseTree(tree, { root: tree }).failures, [])
  })

  it('DataProtection 密文前缀命中', () => {
    const tree = makeTree({ 'server/keys/key-1.xml': '<key>CfDJ8AbCdEf</key>' })
    const { failures } = scanReleaseTree(tree, { root: tree })
    assert.match(failures[0], /CfDJ8/)
  })

  it('本机凭据真值命中', () => {
    const tree = makeTree({
      '.env.local': 'DB_PASSWORD=Tr0ub4dor-Conf\n',
      'server/wwwroot/assets/index-abc.js': 'const x="Tr0ub4dor-Conf"',
    })
    const { failures } = scanReleaseTree(tree, { root: tree })
    // .env.local 自身也在扫描面里，两条命中：文件路径判据 + 真值出现在产物里
    assert.ok(failures.some((f) => f.includes('.env.local') && f.includes('隐藏')))
    assert.ok(failures.some((f) => f.includes('index-abc.js') && f.includes('真值')))
  })
})

describe('本机配置剔除', () => {
  it('剔除生产配置真身，保留 example 模板', () => {
    const tree = makeTree({
      'server/appsettings.Production.json': '{"ConnectionStrings":{"Default":"x"}}',
      'server/appsettings.Production.json.example': '{}',
      'server/appsettings.json': '{}',
    })
    const removed = stripMachineConfig(tree)
    assert.deepEqual(removed, ['server/appsettings.Production.json'])
    assert.deepEqual(scanReleaseTree(tree, { root: tree }).failures, [])
  })
})

describe('静态资产端点清单', () => {
  it('清单为空或缺失都判 0，正常清单按端点计数', () => {
    const tree = makeTree({
      'empty/XsBigData.Api.staticwebassets.endpoints.json':
        '{"Version":1,"ManifestType":"Publish","Endpoints":[]}',
      'ok/XsBigData.Api.staticwebassets.endpoints.json':
        '{"Version":1,"ManifestType":"Publish","Endpoints":[{"Route":"/assets/a.js"},{"Route":"/index.html"}]}',
      'noManifest/appsettings.json': '{}',
    })
    const empty = staticAssetEndpointCount(join(tree, 'empty'))
    assert.equal(empty.count, 0)
    assert.equal(empty.reason, 'empty')
    assert.equal(staticAssetEndpointCount(join(tree, 'ok')).count, 2)
    const missing = staticAssetEndpointCount(join(tree, 'noManifest'))
    assert.equal(missing.count, 0)
    assert.equal(missing.reason, 'missing')
  })
})

describe('index.html 资源完整性', () => {
  it('引用的资源缺失时点名', () => {
    const tree = makeTree({
      'index.html': '<script type="module" src="/assets/index-Bd3f.js"></script>',
      'assets/index-Bd3f.js': '/* ok */',
    })
    assert.deepEqual(missingIndexAssets(tree), [])
    rmSync(join(tree, 'assets', 'index-Bd3f.js'), { force: true })
    assert.deepEqual(missingIndexAssets(tree), ['assets/index-Bd3f.js'])
  })
})

describe('权限归一', () => {
  it('目录 755、普通文件 644、部署脚本与包装器 755', () => {
    const tree = makeTree({
      'server/XsBigData.Api.dll': 'x',
      'deploy/install.sh': '#!/bin/sh\n',
      'deploy/bin/xsb-migrator': '#!/bin/sh\n',
      'deploy/env/web.env.example': 'A=1\n',
    })
    normalizeModes(tree)
    const mode = (rel) => statSync(join(tree, rel)).mode & 0o777
    assert.equal(mode('server/XsBigData.Api.dll'), 0o644)
    assert.equal(mode('deploy/env/web.env.example'), 0o644)
    assert.equal(mode('deploy/install.sh'), 0o755)
    assert.equal(mode('deploy/bin/xsb-migrator'), 0o755)
    assert.equal(mode('server'), 0o755)
  })

  it('可执行位判定只看交付面的部署资产', () => {
    assert.equal(isExecutableRel('deploy/scripts/xsb-migrator-migrate'), true)
    assert.equal(isExecutableRel('deploy/install.sh'), true)
    assert.equal(isExecutableRel('server/wwwroot/assets/index-a.js'), false)
    assert.equal(isExecutableRel('portal/index.html'), false)
  })
})

describe('归档条目复核', () => {
  it('0/0 属主 + 644 通过', () => {
    assert.equal(archiveEntryProblem('-rw-r--r-- 0/0 0 2026-12-11 09:39 ./server/a.dll'), null)
    assert.equal(archiveEntryProblem('drwxr-xr-x 0/0 0 2026-12-11 09:39 ./server'), null)
  })

  it('非 0/0 属主拒', () => {
    assert.match(archiveEntryProblem('-rw-r--r-- 1000/1000 0 2026-12-11 09:39 ./a.dll'), /属主/)
  })

  it('group/other 可写拒（bsdtar 的 0666 形态）', () => {
    assert.match(archiveEntryProblem('-rw-rw-rw- 0/0 0 2026-12-11 09:39 ./a.dll'), /可写/)
  })
})
