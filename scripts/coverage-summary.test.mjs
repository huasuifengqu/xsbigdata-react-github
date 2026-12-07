import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./coverage-summary.mjs', import.meta.url))
const regions = [
  'Infrastructure',
  'Features/Auth',
  'Features/Devices',
  'Features/IndustryScreen',
  'Features/DeviceScreen',
  'Features/Portal',
  'Features/Census',
  'Features/EtlGovernance',
  'Features/Settings',
  'Features/Alerts',
]

function summarize(
  t,
  filename,
  { missedRegion, sourceRoot = 'C:/checkout/server/XsBigData.Api/', linkedFilename } = {},
) {
  const folder = mkdtempSync(join(tmpdir(), 'xsb-coverage-summary-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const report = join(folder, 'coverage.cobertura.xml')
  const row = (name, file, hits) =>
    `<class name="${name}" filename="${file}"><lines><line number="42" hits="${hits}"/></lines></class>`
  const classes = regions
    .map((region) =>
      row('CoveredClass', filename(`${region}/Sample.cs`), region === missedRegion ? 0 : 1),
    )
    .concat([
      row('GeneratedStateMachine', filename('Features/Auth/Sample.cs'), 0),
      row('Migration', filename('Migrations/Sample.cs'), 0),
      row('GeneratedClass', filename('obj/Debug/Sample.cs'), 0),
    ])
  if (linkedFilename) classes.push(row('LinkedContract', linkedFilename, 0))
  writeFileSync(
    report,
    [
      `<coverage><sources><source>${sourceRoot}</source></sources><packages>`,
      `<package name="OtherProject"><classes>${row('OtherClass', 'Features/Auth/Unrelated.cs', 0)}</classes></package>`,
      `<package name="XsBigData.Api"><classes>${classes.join('')}</classes></package>`,
      '</packages></coverage>',
    ].join('\n'),
    'utf8',
  )
  const result = spawnSync(process.execPath, [script, '--cobertura', report, '--check'], {
    encoding: 'utf8',
    timeout: 5000,
  })
  assert.ifError(result.error)
  return result
}

await test('Cobertura 的项目相对文件名参与后端区域汇总', (t) => {
  const { status, stdout, stderr } = summarize(t, (file) => file)
  assert.equal(status, 0, stderr)
  assert.match(stdout, /10\/10 = 100\.0%/)
  assert.match(stdout, /server:Features\/Auth\s+100\.0%\s+1\/1/)
  assert.doesNotMatch(stdout, /server:(Migrations|obj)/)
})

await test('保留对带项目目录的 Windows 路径的支持', (t) => {
  const { status, stdout, stderr } = summarize(
    t,
    (file) => `C:/checkout/server/XsBigData.Api/${file}`.replaceAll('/', '\\'),
    {
      sourceRoot: 'C:\\checkout\\',
      linkedFilename: 'xsbigdata-migrator\\Contracts\\Sample.cs',
    },
  )
  assert.equal(status, 0, stderr)
  assert.match(stdout, /10\/10 = 100\.0%/)
})

await test('项目相对报告仍按原阈值拒绝覆盖不足的分区', (t) => {
  const { status, stderr } = summarize(t, (file) => file, { missedRegion: 'Features/Portal' })
  assert.equal(status, 1, stderr)
  assert.match(stderr, /server:Features\/Portal 0\.0% < 65%/)
  assert.doesNotMatch(stderr, /server:Features\/Auth/)
})
