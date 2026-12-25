import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = path => readFileSync(join(root, path), 'utf8')
const { packages } = JSON.parse(read('package-lock.json'))
const output = 'README.md'
const startMarker = '<!-- THIRD_PARTY_NOTICES_START -->'
const endMarker = '<!-- THIRD_PARTY_NOTICES_END -->'
const groups = new Map()
const ids = new Set()

function splitNotice(text) {
  const copyrights = new Set()
  const lines = text.replace(/\r\n/g, '\n').trim().split('\n')
  const terms = lines.filter(line => {
    const trimmed = line.trim()
    if (/^Copyright\b/i.test(trimmed)) {
      copyrights.add(trimmed)
      return false
    }
    if (/^(?:The )?MIT License(?: \(MIT\))?$|^(?:ISC License|BSD 3-Clause License)$/i.test(trimmed)) {
      return false
    }
    return true
  }).join('\n').trim()
  if (!terms) throw new Error('许可证文本缺少许可条款')
  return { copyrights, terms }
}

// Use the lockfile flags so transitive production dependencies are included too.
for (const dir of Object.keys(packages).sort()) {
  const locked = packages[dir]
  if (!dir || locked.dev) continue

  const { name, version, license } = JSON.parse(read(join(dir, 'package.json')))
  const id = `${name}@${version}`
  if (version !== locked.version || name !== (locked.name ?? dir.split('node_modules/').at(-1))) {
    throw new Error(`${dir} 与锁文件不符，请先运行 npm ci`)
  }
  const files = readdirSync(join(root, dir), { withFileTypes: true })
    .filter(f => f.isFile() && /^(licen[cs]e|copying|copyright|notice)s?(?:[._-]|$)/i.test(f.name))
    .map(f => f.name).sort()
  const text = files.map(file => read(join(dir, file)).replace(/\r\n/g, '\n').trim()).join('\n\n')
  if (!license || !text) throw new Error(`需要人工核对 ${id} 的许可证`)

  const { copyrights, terms } = splitNotice(text)
  // Reuse identical license terms while retaining every package's copyright notice.
  const key = `${license}\n${terms.replace(/\s+/g, ' ').trim()}`
  const group = groups.get(key) ?? { license, terms, packages: new Set(), copyrights: new Set() }
  group.packages.add(name)
  for (const notice of copyrights) group.copyrights.add(notice)
  groups.set(key, group)
  ids.add(id)
}

const notices = [
  'md2wechat · 第三方软件声明 / Third-party notices',
  '以下列出运行时依赖、版权声明和许可证文本。由 npm run notices 根据 package-lock.json 与已安装的软件包生成。',
  ...Array.from(groups.values(), group => [
    '─'.repeat(64),
    `许可证：${group.license}`,
    '软件包：',
    ...Array.from(group.packages, name => `  ${name}`),
    ...(group.copyrights.size
      ? ['', '版权声明：', ...Array.from(group.copyrights, notice => `  ${notice}`)]
      : []),
    '',
    group.terms,
  ].join('\n')),
].join('\n\n') + '\n'

const readme = read(output)
const start = readme.indexOf(startMarker)
const end = readme.indexOf(endMarker)
if (start < 0 || end < start || readme.indexOf(startMarker, start + startMarker.length) >= 0) {
  throw new Error(`${output} 缺少唯一的第三方声明标记`)
}
const generated = `${startMarker}\n\`\`\`text\n${notices.trimEnd()}\n\`\`\`\n${endMarker}`
const updated = readme.slice(0, start) + generated + readme.slice(end + endMarker.length)

if (process.argv.includes('--check')) {
  if (readme !== updated) throw new Error(`请运行 npm run notices 更新 ${output}`)
} else {
  writeFileSync(join(root, output), updated)
}
console.log(`${output} · ${ids.size} 个软件包，${groups.size} 组许可证`)
