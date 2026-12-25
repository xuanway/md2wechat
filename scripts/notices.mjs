import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = path => readFileSync(join(root, path), 'utf8')
const { packages } = JSON.parse(read('package-lock.json'))
const output = 'THIRD_PARTY_NOTICES.txt'
const groups = new Map()
const ids = new Set()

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

  // Only group identical complete notices; copyright and additional terms must stay intact.
  const key = JSON.stringify([license, text])
  const group = groups.get(key) ?? { text, packages: [] }
  group.packages.push(`${id}  (${license})\nhttps://www.npmjs.com/package/${name}/v/${version}`)
  groups.set(key, group)
  ids.add(id)
}

const notices = [
  '下列出运行时依赖及其许可证。由 npm run notices 根据 package-lock.json 与已安装的软件包生成。',
  ...Array.from(groups.values(), group => [
    '─'.repeat(64),
    ...group.packages,
    '',
    group.text,
  ].join('\n')),
].join('\n\n') + '\n'

if (process.argv.includes('--check')) {
  if (!existsSync(join(root, output)) || read(output) !== notices) {
    console.error(`${output} 缺失或与当前依赖不一致，请运行 npm run notices 更新。`)
    process.exitCode = 1
  } else {
    console.log(`${output} 检查通过 · ${ids.size} 个软件包，${groups.size} 组许可证`)
  }
} else {
  writeFileSync(join(root, output), notices)
  console.log(`${output} 已更新 · ${ids.size} 个软件包，${groups.size} 组许可证`)
}
