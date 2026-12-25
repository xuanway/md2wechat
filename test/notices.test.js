import { test } from 'node:test'
import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

test('第三方声明生成和检查保留完整许可证，并报告缺失或过期文件', t => {
  const root = mkdtempSync(join(tmpdir(), 'md2wechat-notices-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'scripts'))
  copyFileSync(new URL('../scripts/notices.mjs', import.meta.url), join(root, 'scripts/notices.mjs'))
  const packages = { '': {} }
  const license = 'MIT License\n\nCopyright Example\n\nPermission granted.\n'
  for (const [name, text, dev] of [
    ['alpha', license, false],
    ['beta', license, false],
    ['gamma', license.replace('Copyright Example', 'Copyright Other'), false],
    ['dev-only', license, true],
  ]) {
    const dir = `node_modules/${name}`
    mkdirSync(join(root, dir), { recursive: true })
    writeFileSync(join(root, dir, 'package.json'), JSON.stringify({ name, version: '1.0.0', license: 'MIT' }))
    writeFileSync(join(root, dir, 'LICENSE'), text)
    packages[dir] = { version: '1.0.0', dev }
  }
  writeFileSync(join(root, 'package-lock.json'), JSON.stringify({ packages }))
  const run = (...args) => spawnSync(process.execPath, [join(root, 'scripts/notices.mjs'), ...args], { encoding: 'utf8' })
  const output = join(root, 'THIRD_PARTY_NOTICES.txt')

  const missing = run('--check')
  assert.equal(missing.status, 1)
  assert.match(missing.stderr, /THIRD_PARTY_NOTICES\.txt.*npm run notices/)
  assert.equal(run().status, 0)
  const generated = readFileSync(output, 'utf8')
  assert.match(generated, /alpha@1\.0\.0.*\nhttps:\/\/www\.npmjs\.com\/package\/alpha\/v\/1\.0\.0/)
  assert.match(generated, /beta@1\.0\.0/)
  assert.match(generated, /gamma@1\.0\.0/)
  assert.doesNotMatch(generated, /dev-only/)
  assert.equal(generated.split('MIT License').length - 1, 2)
  assert.match(generated, /Copyright Example\n\nPermission granted\./)
  assert.match(generated, /Copyright Other\n\nPermission granted\./)
  assert.equal(run('--check').status, 0)

  writeFileSync(output, '过期声明\n')
  const stale = run('--check')
  assert.equal(stale.status, 1)
  assert.match(stale.stderr, /不一致/)
  assert.equal(readFileSync(output, 'utf8'), '过期声明\n')
  assert.equal(run().status, 0)
  assert.equal(readFileSync(output, 'utf8'), generated)
})
