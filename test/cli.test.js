import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { compile } from '../src/compiler.js'
import { toDocument } from '../src/document.js'

const bin = fileURLToPath(new URL('../bin/md2wechat.js', import.meta.url))

function run(args, input = '') {
  return spawnSync(process.execPath, [bin, ...args], { input, encoding: 'utf8', timeout: 10000 })
}

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'md2wechat-cli-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('命令行帮助不需要输入文章', () => {
  const result = run(['-h'])
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /--fragment/)
  assert.match(result.stdout, /--chinese-font/)
  assert.match(result.stdout, /--english-font/)
})

test('标准输入转为内联 HTML，参数与编译器一致', () => {
  const source = '# 逛公园\n\n## 午后\n\n[散步](https://example.org/) **两公里**。'
  const result = run([
    '-', '-o', '-', '--fragment', '-t', 'grace', '--accent', '#014725',
    '--chinese-font', 'kaiti', '--english-font', 'times',
    '--font-size', '17', '--line-height', '1.6', '--letter-spacing', '0', '--paragraph-gap', '12',
    '--indent', '--hide-title', '--keep-links',
  ], '\uFEFF' + source)
  assert.equal(result.status, 0, result.stderr)
  const expected = compile(source, {
    theme: 'grace', accent: '#014725', chineseFont: 'kaiti', englishFont: 'times',
    fontSize: 17, lineHeight: 1.6,
    letterSpacing: 0, paragraphGap: 12, indent: true, hideTitle: true, linkFootnotes: false,
  })
  assert.equal(result.stdout, expected.html)
})

test('命令行继续接受旧的 --font 参数', () => {
  const result = run(['--fragment', '--font', 'serif'], '中文 ABC')
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, compile('中文 ABC', { font: 'serif' }).html)
})

test('默认生成整页，标题按纯文本转义，图片提示写入标准错误', () => {
  const source = '![本地插图](./photo.jpg)'
  const result = run(['--title', '</title><script>alert(1)</script>&'], source)
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /^<!doctype html>/)
  assert.match(result.stdout, /&lt;\/title&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;&amp;/)
  assert.doesNotMatch(result.stdout, /<script>/i)
  assert.match(result.stderr, /提示/)
})

test('从文件生成 HTML，已有输出和输入文件均受保护', t => {
  const dir = tempDir(t)
  const input = join(dir, '一 二.md')
  const output = join(dir, '一 二.html')
  const source = '**散步**'
  writeFileSync(input, source)
  const result = run([input, '-o', output])
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
  assert.equal(run([input, '-o', input]).status, 1)
  assert.equal(run(['-o', output], '# 新文章').status, 1)
  assert.equal(readFileSync(input, 'utf8'), source)
  assert.equal(readFileSync(output, 'utf8'), toDocument(compile(source).html, '一 二'))
})

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const gif = 'R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='

test('--image 按文件名匹配多张图片，不自动读取同目录下的其他文件', t => {
  const dir = tempDir(t)
  const input = join(dir, '旅行.md')
  const photo = join(dir, '湖 1.PNG')
  const animation = join(dir, '船.gif')
  writeFileSync(input, '![湖](<湖 1.PNG>) ![小船](./船.gif) ![未指定](山.png)')
  writeFileSync(photo, Buffer.from(png, 'base64'))
  writeFileSync(animation, Buffer.from(gif, 'base64'))
  writeFileSync(join(dir, '山.png'), Buffer.from(png, 'base64'))
  const result = run([input, '--image', photo, '--image', animation])
  assert.equal(result.status, 0, result.stderr)
  assert.ok(result.stdout.includes('data:image/png;base64,' + png))
  assert.ok(result.stdout.includes('data:image/gif;base64,' + gif))
  assert.equal(result.stdout.match(/<img /g)?.length, 2)
  assert.match(result.stderr, /未指定/)
})

test('--image 拒绝重名、缺失、伪装扩展名和不支持的图片', t => {
  const dir = tempDir(t)
  const valid = join(dir, '湖.png')
  const duplicate = join(tempDir(t), '湖.png')
  const fake = join(dir, '伪装.jpg')
  const mismatch = join(dir, '格式错误.webp')
  const unsupported = join(dir, '图.svg')
  writeFileSync(valid, Buffer.from(png, 'base64'))
  writeFileSync(duplicate, Buffer.from(png, 'base64'))
  writeFileSync(fake, '<svg xmlns="http://www.w3.org/2000/svg"/>')
  writeFileSync(mismatch, Buffer.from(gif, 'base64'))
  writeFileSync(unsupported, '<svg/>')
  for (const [files, error] of [
    [[valid, duplicate], /重复/], [[join(dir, '缺失.jpg')], /找不到/],
    [[fake], /文件头/], [[mismatch], /文件头/], [[unsupported], /不支持/],
  ]) {
    const result = run(files.flatMap(path => ['--image', path]), '正文')
    assert.notEqual(result.status, 0)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, error)
  }
})

test('拒绝错误的参数或非 UTF-8 格式，不输出 HTML', () => {
  for (const args of [
    ['--theme', 'abc'], ['--accent', 'red'], ['--font', 'unknown'],
    ['--chinese-font', 'unknown'], ['--english-font', 'unknown'],
    ['--font-size', '50'], ['--line-height', 'abc'],
  ]) {
    const result = run(args, '文字')
    assert.equal(result.status, 2)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /--help/)
  }
  const result = run([], Buffer.from([0xff]))
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /UTF-8/)
})
