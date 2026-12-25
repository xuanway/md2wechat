#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { buffer } from 'node:stream/consumers'
import { parseArgs } from 'node:util'
import { compile, themes } from '../src/compiler.js'
import { toDocument } from '../src/document.js'

const themeIds = themes.map(theme => theme.id)
const fonts = ['sans', 'serif', 'fangsong', 'kaiti', 'times', 'mono']
const chineseFonts = ['sans', 'serif', 'fangsong', 'kaiti']
const englishFonts = ['sans', 'serif', 'times', 'georgia', 'arial', 'mono']
const help = `md2wechat  将 Markdown 编译为适合微信公众号的 HTML

用法
  md2wechat [文章.md | -] [选项]

省略输入路径或传入 - 时读取标准输入。默认将完整网页写入标准输出。
只读取 --image 指定的本地图片，正文中按文件名引用，如 ![湖](湖.jpg)。

选项
  -o, --output <文件>         输出到新文件，已有文件不会被覆盖。- 表示标准输出
      --image <文件>          嵌入 PNG、JPEG、GIF 或 WebP，可重复指定
      --fragment              只输出可嵌入的正文 HTML
      --title <标题>          设置网页标题，不改变正文
  -t, --theme <主题>          ${themeIds.join(' / ')}
      --accent <颜色>         自定义主题色，如 '#409b72'
      --chinese-font <字体>    ${chineseFonts.join(' / ')}
      --english-font <字体>    ${englishFonts.join(' / ')}
      --font <字体>            兼容旧参数：${fonts.join(' / ')}
      --font-size <值>        正文字号，12 到 24 的整数（px）
      --line-height <值>      行高倍数，1.2 到 2.8
      --letter-spacing <值>   字间距，0 到 5（px）
      --paragraph-gap <值>    段落间距，0 到 48（px）
      --indent                首行缩进
      --keep-links            保留外链，不转为文末注释
      --hide-title            隐藏正文开头的一级标题
  -h, --help                  显示帮助

示例
  md2wechat 旅行.md --image ./照片/湖.jpg -t spring -o 旅行.html
  md2wechat --fragment --chinese-font fangsong --english-font times < 旅行.md
`

class UsageError extends Error {}

function imageType(data) {
  if (data.length < 16) return null
  if (data.readUIntBE(0, 3) === 0xffd8ff) return 'jpeg'
  const header = data.toString('latin1', 0, 16)
  if (header.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR')) return 'png'
  if (/^GIF8[79]a/.test(header)) return 'gif'
  if (/^RIFF.{4}WEBPVP8[ XL]/s.test(header)) return 'webp'
  return null
}

async function loadImages(files) {
  const assets = Object.create(null)
  for (const path of files) {
    const name = basename(path)
    if (Object.hasOwn(assets, name)) throw new UsageError(`图片文件名重复，请先重命名 ${name}`)
    const ext = extname(name).slice(1).toLowerCase()
    const type = ext === 'jpg' ? 'jpeg' : ext
    if (!['png', 'jpeg', 'gif', 'webp'].includes(type)) throw new UsageError(`不支持的图片格式 ${name}`)
    const bytes = await readFile(path)
    if (imageType(bytes) !== type) throw new Error(`图片文件头无效或与扩展名不符 ${name}`)
    assets[name] = `data:image/${type};base64,${bytes.toString('base64')}`
  }
  return assets
}

function parseCommand() {
  const string = { type: 'string' }
  const toggle = { type: 'boolean' }
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      output: { ...string, short: 'o' },
      image: { ...string, multiple: true, default: [] },
      help: { ...toggle, short: 'h' },
      theme: { ...string, short: 't' },
      fragment: toggle,
      title: string,
      accent: string,
      font: string,
      'chinese-font': string,
      'english-font': string,
      'font-size': string,
      'line-height': string,
      'letter-spacing': string,
      'paragraph-gap': string,
      indent: toggle,
      'keep-links': toggle,
      'hide-title': toggle,
    },
  })
  if (values.help || (!positionals.length && process.stdin.isTTY)) return null
  if (positionals.length > 1) throw new UsageError('一次只能编译一个文件')
  const { theme, accent, font, 'chinese-font': chineseFont, 'english-font': englishFont } = values
  if (theme !== undefined && !themeIds.includes(theme)) throw new UsageError(`主题可选 ${themeIds.join('、')}`)
  if (font !== undefined && !fonts.includes(font)) throw new UsageError(`字体可选 ${fonts.join('、')}`)
  if (chineseFont !== undefined && !chineseFonts.includes(chineseFont)) {
    throw new UsageError(`中文字体可选 ${chineseFonts.join('、')}`)
  }
  if (englishFont !== undefined && !englishFonts.includes(englishFont)) {
    throw new UsageError(`英文字体可选 ${englishFonts.join('、')}`)
  }
  if (accent !== undefined && !/^#[a-f\d]{6}$/i.test(accent)) throw new UsageError("主题色格式应为 '#409b72'")

  const options = { linkFootnotes: !values['keep-links'] }
  if (theme) options.theme = theme
  if (accent) options.accent = accent
  if (font) options.font = font
  if (chineseFont) options.chineseFont = chineseFont
  if (englishFont) options.englishFont = englishFont
  if (values.indent) options.indent = true
  if (values['hide-title']) options.hideTitle = true
  for (const [flag, key, min, max] of [
    ['font-size', 'fontSize', 12, 24],
    ['line-height', 'lineHeight', 1.2, 2.8],
    ['letter-spacing', 'letterSpacing', 0, 5],
    ['paragraph-gap', 'paragraphGap', 0, 48],
  ]) {
    if (values[flag] === undefined) continue
    const value = Number(values[flag])
    if (!values[flag].trim() || !Number.isFinite(value) || value < min || value > max) {
      throw new UsageError(`--${flag} 的值应在 ${min} 到 ${max} 之间`)
    }
    if (key === 'fontSize' && !Number.isInteger(value)) throw new UsageError('字号须为整数')
    options[key] = value
  }
  const input = positionals[0] ?? '-'
  const title = values.title ?? (input === '-' ? undefined : basename(input, extname(input)))
  return { input, title, options, images: values.image, output: values.output ?? '-', fragment: values.fragment }
}

async function main() {
  const command = parseCommand()
  if (!command) return process.stdout.write(help)
  const { input, output, title, options, images, fragment } = command
  options.assets = await loadImages(images)
  const bytes = input === '-' ? await buffer(process.stdin) : await readFile(input)
  const markdown = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const { html, warnings } = compile(markdown, options)
  for (const warning of warnings) console.error(`md2wechat 提示　${warning}`)

  const result = fragment ? html : toDocument(html, title)
  if (output === '-') process.stdout.write(result)
  else await writeFile(output, result, { flag: 'wx' })
}

process.stdout.on('error', error => {
  if (error.code !== 'EPIPE') {
    console.error(`md2wechat　${error.message}`)
    process.exitCode = 1
  }
})

try {
  await main()
} catch (error) {
  const usage = error instanceof UsageError || error.code?.startsWith('ERR_PARSE_ARGS_')
  const option = error.message.match(/'((?:-\w, )?--?[\w-]+)/)?.[1] ?? ''
  const message = {
    EEXIST: `文件已存在，未覆盖 ${error.path}`,
    ENOENT: `找不到文件或目录 ${error.path}`,
    ERR_ENCODING_INVALID_ENCODED_DATA: '请使用 UTF-8 编码的 Markdown 文本',
    ERR_PARSE_ARGS_UNKNOWN_OPTION: `未识别的选项 ${option}`,
    ERR_PARSE_ARGS_INVALID_OPTION_VALUE: `选项 ${option} 的参数缺失或格式有误`,
  }[error.code] ?? error.message
  console.error(`md2wechat　${message}${usage ? '\n使用 --help 查看选项。' : ''}`)
  process.exitCode = usage ? 2 : 1
}
