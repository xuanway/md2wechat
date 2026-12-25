import MarkdownIt from 'markdown-it'
import footnote from 'markdown-it-footnote'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import go from 'highlight.js/lib/languages/go'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'

export const themes = [
  { id: 'spring', name: '新叶初晴', accent: '#409b72', surface: '#eaf6ee', heading: 'marker', quote: 'green-left' },
  { id: 'red-white', name: '朱砂映雪', accent: '#c74454', surface: '#fff0f1', heading: 'marker', quote: 'soft' },
  { id: 'grace', name: '轻云雅序', accent: '#8065a8', surface: '#f2eef8', heading: 'center', quote: 'soft' },
]

const chineseFonts = {
  sans: '-apple-system,BlinkMacSystemFont,Helvetica Neue,PingFang SC,Microsoft YaHei,sans-serif',
  serif: 'Songti SC,STSong,SimSun,serif',
  fangsong: 'FangSong,STFangsong,仿宋,serif',
  kaiti: 'KaiTi,STKaiti,楷体,serif',
  mono: 'Menlo,Consolas,monospace',
}
const englishFonts = {
  sans: '-apple-system,BlinkMacSystemFont,Helvetica Neue,PingFang SC,Microsoft YaHei,sans-serif',
  serif: "Georgia,'Times New Roman',Times,serif",
  times: "'Times New Roman',Times,serif",
  georgia: 'Georgia,serif',
  arial: 'Arial,Helvetica,sans-serif',
  mono: 'Menlo,Consolas,monospace',
}
const legacyFonts = {
  sans: ['sans', 'sans'], serif: ['serif', 'serif'],
  fangsong: ['fangsong', 'sans'], kaiti: ['kaiti', 'sans'],
  times: ['sans', 'times'], mono: ['sans', 'mono'],
}
const codeFont = 'Menlo,Consolas,monospace'
const cjkCharacter = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u
const scriptRuns = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]+|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]+/gu

const markdown = new MarkdownIt({ html: false, linkify: true }).use(footnote)
// Hide the opening H1 before inline parsing so its references don't leave orphaned notes.
markdown.core.ruler.before('inline', 'hide-title', ({ env, tokens }) => {
  if (env.hideTitle && tokens[0]?.type === 'heading_open' && tokens[0].tag === 'h1') {
    tokens.splice(0, 3) // heading_open, inline, heading_close
  }
})
const { escapeHtml: escape } = markdown.utils
const highlighter = hljs.newInstance()
const languages = { bash, css, go, java, javascript, json, python, sql, typescript, xml, yaml }
for (const [name, grammar] of Object.entries(languages)) {
  highlighter.registerLanguage(name, grammar)
}

const codeColors = {
  keyword: '#d2abff', built_in: '#8bdbfb', literal: '#f1ad8e', number: '#f1ad8e',
  title: '#8bdbfb', attr: '#95c6ff', attribute: '#95c6ff', string: '#b8dda1',
  comment: '#99a6b5', meta: '#f5cd86', name: '#f29ca4', type: '#91dbd5',
  variable: '#efb0aa', 'selector-class': '#b8dda1', 'selector-tag': '#f29ca4',
}

function codeBlock(source, info) {
  const language = info.trim().split(/\s+/, 1)[0].toLowerCase()
  let content = escape(source)
  // Keep pasted blocks self-contained without a highlight.js stylesheet.
  if (source.length < 50_000 && highlighter.getLanguage(language)) {
    const highlighted = highlighter.highlight(source, { language, ignoreIllegals: true }).value
    content = highlighted.replace(/<span class="(?:hljs-|language-)([\w-]+)[^"]*">/g, (_, token) => {
      const color = Object.hasOwn(codeColors, token) ? codeColors[token] : '#e2e8ef'
      return `<span style="color:${color}">`
    })
  }
  const style = 'margin:18px 0;padding:15px 17px;border-radius:8px;background:#232934;color:#e2e8ef;' +
    `font:13px/1.7 ${codeFont};letter-spacing:0;white-space:pre-wrap;tab-size:4;word-break:break-all`
  return `<pre style="${style}"><code style="font:inherit;color:inherit">${content}</code></pre>`
}

function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function tint(color, alpha) {
  const channels = color.slice(1).match(/../g).map(hex =>
    Math.round(255 - (255 - parseInt(hex, 16)) * alpha))
  return `rgb(${channels.join(',')})`
}

// All CSS comes from closed sets of values, bounded numbers, or 6-digit hex colors.
function typography(options) {
  const theme = themes.find(item => item.id === options.theme) ?? themes[0]
  const { accent } = theme
  const color = typeof options.accent === 'string' && /^#[\da-f]{6}$/i.test(options.accent)
    ? options.accent : accent
  const legacy = typeof options.font === 'string' && Object.hasOwn(legacyFonts, options.font)
    ? legacyFonts[options.font] : legacyFonts.sans
  const chineseFont = Object.hasOwn(chineseFonts, options.chineseFont) ? chineseFonts[options.chineseFont] : chineseFonts[legacy[0]]
  const englishFont = Object.hasOwn(englishFonts, options.englishFont) ? englishFonts[options.englishFont] : englishFonts[legacy[1]]
  const size = bounded(options.fontSize, 12, 24, 16)
  const leading = bounded(options.lineHeight, 1.2, 2.8, 1.8)
  const tracking = bounded(options.letterSpacing, 0, 5, 0.5)
  const gap = bounded(options.paragraphGap, 0, 48, 16)
  const quotePadding = bounded(options.blockquotePadding, 0, 32, 6)
  const listStyle = prefix => ({
    indent: bounded(options[`${prefix}ListIndent`], 0.5, 4, 1.2),
    itemGap: bounded(options[`${prefix}ListItemGap`], 0, 32, prefix === 'ordered' ? 6 : 3),
    before: bounded(options[`${prefix}ListBefore`], 0, 32, 6),
    after: bounded(options[`${prefix}ListAfter`], 0, 32, 6),
  })
  const orderedList = listStyle('ordered')
  const unorderedList = listStyle('unordered')
  const indentSize = bounded(options.indentSize, 0, 4, 2)
  const wash = tint(color, 0.075)
  const body = `font-family:${englishFont};font-size:${size}px;line-height:${leading};letter-spacing:${tracking}px;` +
    'color:#373b40;text-align:left;word-break:break-word;overflow-wrap:anywhere'
  const headings = {
    marker: `border-left:4px solid ${color};padding-left:10px`,
    center: `text-align:center;border-bottom:1px solid ${color};padding-bottom:8px`,
  }
  const quotes = {
    soft: `background-color:${wash};border-radius:8px`,
    'green-left': `background-color:${wash};border-left:4px solid ${color};border-radius:0 6px 6px 0`,
  }
  function heading(tag) {
    const level = Number(tag[1])
    const headingSize = size + [0, 8, 4, 2, 1, 0, 0][level]
    const margin = level === 1 ? '0 0 18px' : '26px 0 12px'
    const style = `font-size:${headingSize}px;line-height:1.45;font-weight:700;letter-spacing:0.02em;` +
      `margin:${margin};color:${level === 3 ? color : '#23272c'};` + (level === 2 ? headings[theme.heading] : '')
    return `<${tag} style="${style}">`
  }
  const quote = `<blockquote style="margin:18px 0;padding:${quotePadding}px;font-size:${size - 1}px;color:#585b5f;${quotes[theme.quote]}">`
  return { body, chineseFont, englishFont, color, gap, heading, quote, wash, orderedList, unorderedList, indentSize }
}

function textMarkup(content, chineseFont, englishFont) {
  if (chineseFont === englishFont) return escape(content)
  return (content.match(scriptRuns) ?? []).map(run =>
    cjkCharacter.test(run)
      ? `<span style="font-family:${chineseFont}">${escape(run)}</span>`
      : escape(run),
  ).join('')
}

function webUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null
  try {
    const url = new URL(value)
    if (!url.username && !url.password) return url
  } catch { /* Render invalid URLs as text. */ }
  return null
}

function resolveImage(source, assets) {
  let decoded = source
  try { decoded = decodeURIComponent(source) } catch { /* Keep literal percent signs. */ }
  const key = [source, decoded, decoded.replace(/^\.\//, '')]
    .find(name => assets && Object.hasOwn(assets, name))
  const value = key === undefined ? source : assets[key]
  if (typeof value !== 'string') return null
  if (/^data:image\/(?:jpeg|png|gif|webp);base64,[a-z0-9+/]+={0,2}$/i.test(value)) return value
  return webUrl(value)?.href
}

/** Produce the same fragment for the preview, rich clipboard and CLI, without a DOM. */
export function compile(source, options = {}) {
  const { body, chineseFont, englishFont, color, gap, heading, quote, wash, orderedList, unorderedList, indentSize } = typography(options)
  const tokens = markdown.parse(source, { hideTitle: options.hideTitle })
  const html = [`<section style="${body}">`]
  const text = []
  const warnings = new Set()
  const references = new Map()
  const lists = []
  const links = []
  const noteStyle = 'color:#6a7078;font-size:0.875em;overflow-wrap:anywhere'
  const rule = `<hr style="border:0;border-top:1px solid ${tint(color, 0.3)};margin:25px 0">`
  const sup = label => `<sup style="font-size:0.75em;line-height:0;color:${color}">${label}</sup>`
  let breaks = 0
  function emit(markup, plain = '') {
    html.push(markup)
    if (!plain) return
    // Collapse adjacent block separators, never the whitespace inside a code block.
    if (plain === '\n' || plain === '\n\n') {
      breaks = Math.min(breaks + plain.length, 2)
      return
    }
    if (text.length && breaks) text.push('\n'.repeat(breaks))
    breaks = 0
    text.push(plain)
  }
  function image(token) {
    const src = resolveImage(token.attrGet('src'), options.assets)
    const alt = markdown.renderer.renderInlineAsText(token.children, markdown.options, {})
    const title = token.attrGet('title')
    const sizeMarker = typeof title === 'string'
      ? /(?:^|\s)md2wechat-size=([+-]?\d+)%$/.exec(title) : null
    const caption = sizeMarker ? title.slice(0, sizeMarker.index).trimEnd() : title
    const size = sizeMarker ? bounded(Number(sizeMarker[1]), -100, 100, 0) : 0
    if (!src) {
      const label = alt || token.attrGet('src').slice(0, 80) || '未命名'
      warnings.add(`图片「${label}」无法加载，请改用有效的网址或导入图片。`)
      emit(`<span style="color:#97704c">[图片：${escape(label)}]</span>`, `[图片：${label}]`)
      return
    }
    const style = `display:block;width:${100 + size}%;max-width:${size > 0 ? 'none' : '100%'};height:auto;margin:0 auto;border-radius:7px`
    emit(`<img style="${style}" src="${escape(src)}" alt="${escape(alt)}">`, alt ? `[图片：${alt}]` : '')
    if (caption) {
      emit(`<span style="display:block;text-align:center;margin-top:6px;${noteStyle}">${escape(caption)}</span>`, `\n${caption}`)
    }
  }
  function openLink(href) {
    const url = webUrl(href)
    const wechat = url && /(^|\.)weixin\.qq\.com$/.test(url.hostname)
    const direct = url && (wechat || options.linkFootnotes === false)
    const style = `color:${color};text-decoration:underline`
    if (direct || /^mailto:[^\s]+$/i.test(href)) {
      emit(`<a href="${escape(href)}" style="${style}">`)
      links.push('</a>')
    } else if (url) {
      if (!references.has(href)) references.set(href, references.size + 1)
      emit(`<span style="color:${color}">`)
      links.push(`[${references.get(href)}]`)
    } else {
      warnings.add('相对链接或不支持的链接已转为纯文本，请使用完整的网页地址。')
      links.push('')
    }
  }
  function render(tokens) {
    for (const [i, token] of tokens.entries()) {
      const { type, tag, content, meta } = token
      switch (type) {
        case 'inline': render(token.children); break
        case 'text': emit(textMarkup(content, chineseFont, englishFont), content); break
        case 'hardbreak':
        case 'softbreak': emit('<br>', '\n'); break
        case 'heading_open': emit(heading(tag)); break
        case 'heading_close': emit(`</${tag}>`, '\n\n'); break
        case 'hr': emit(rule, '\n'); break
        case 'paragraph_open': {
          if (token.hidden) break
          const last = tokens[i + 3]?.nesting === -1 || !tokens[i + 3]
          const beforeList = ['bullet_list_open', 'ordered_list_open'].includes(tokens[i + 3]?.type)
          const hasImage = tokens[i + 1]?.children?.[0]?.type === 'image'
          const indent = options.indent && token.level === 0 && !hasImage ? `text-indent:${indentSize}em;` : ''
          emit(`<p style="margin:0 0 ${last || beforeList ? 0 : gap}px;${indent}">`)
          break
        }
        case 'paragraph_close': if (!token.hidden) emit('</p>', '\n\n'); break
        case 'blockquote_open': emit(quote); break
        case 'blockquote_close': emit('</blockquote>', '\n'); break
        case 'strong_open': emit(`<strong style="color:${color};font-weight:700">`); break
        case 'em_open': emit('<em style="font-style:italic">'); break
        case 's_open': emit('<s style="text-decoration:line-through">'); break
        case 'strong_close':
        case 'em_close':
        case 's_close': emit(`</${tag}>`); break
        case 'code_inline': {
          const style = `font-family:${codeFont};font-size:0.9em;background-color:${wash};color:${color};padding:2px 4px;border-radius:4px`
          emit(`<code style="${style}">${escape(content)}</code>`, content)
          break
        }
        case 'fence':
        case 'code_block':
          emit(codeBlock(content, token.info), content.replace(/\n$/, ''))
          emit('', '\n\n')
          break
        case 'image': image(token); break
        case 'link_open': openLink(token.attrGet('href')); break
        case 'link_close': {
          const label = links.pop()
          if (label.startsWith('[')) emit('</span>' + sup(label), label)
          else emit(label)
          break
        }
        case 'bullet_list_open':
        case 'ordered_list_open': {
          const start = tag === 'ol' ? Number(token.attrGet('start') ?? 1) : null
          const attr = start === null ? '' : ` start="${start}"`
          const style = tag === 'ol' ? orderedList : unorderedList
          emit(`<${tag}${attr} style="margin:${style.before}px 0 ${style.after}px;padding-left:${style.indent}em">`, lists.length ? '\n' : '')
          lists.push({ next: start, count: 0, itemGap: style.itemGap })
          break
        }
        case 'list_item_open': {
          const list = lists.at(-1)
          const prefix = list.next === null ? '•' : `${list.next++}.`
          const margin = list.count++ ? list.itemGap : 0
          emit(`<li style="margin:${margin}px 0 0;padding-left:2px">`, '  '.repeat(lists.length - 1) + prefix + ' ')
          break
        }
        case 'list_item_close': emit('</li>', '\n'); break
        case 'bullet_list_close':
        case 'ordered_list_close': lists.pop(); emit(`</${tag}>`, '\n'); break
        case 'table_open':
          emit('<table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:18px 0;font-size:0.9em">')
          break
        case 'thead_open':
        case 'tbody_open':
        case 'tr_open': emit(`<${tag}>`); break
        case 'th_open':
        case 'td_open': {
          const align = /^text-align:(left|center|right)$/.exec(token.attrGet('style'))?.[1] ?? 'left'
          const header = tag === 'th' ? `background-color:${wash};color:${color};font-weight:600;` : ''
          emit(`<${tag} style="border:1px solid #dfe2e5;padding:7px 9px;text-align:${align};${header}">`)
          break
        }
        case 'th_close':
        case 'td_close': emit(`</${tag}>`, tokens[i + 1].type === 'tr_close' ? '' : '\t'); break
        case 'tr_close': emit('</tr>', '\n'); break
        case 'thead_close':
        case 'tbody_close': emit(`</${tag}>`); break
        case 'table_close': emit('</table>', '\n'); break
        case 'footnote_ref': {
          const label = `[注${meta.id + 1}]`
          emit(sup(label), label)
          break
        }
        case 'footnote_block_open': emit(rule + `<section style="${noteStyle}">`); break
        case 'footnote_open': {
          const label = `[注${meta.id + 1}]`
          emit(`<section style="margin:8px 0"><span style="color:${color}">${label}</span>`, label + ' ')
          break
        }
        case 'footnote_close':
        case 'footnote_block_close': emit('</section>', '\n'); break
      }
    }
  }
  render(tokens)
  if (references.size) {
    emit(rule + `<section style="${noteStyle}"><strong>参考链接</strong>`, '参考链接')
    for (const [url, number] of references) {
      const label = `[${number}] ${url}`
      emit(`<p style="margin:6px 0">${escape(label)}</p>`, '\n' + label)
    }
    emit('</section>')
  }
  emit('</section>')
  return { html: html.join(''), text: text.join(''), warnings: [...warnings] }
}
