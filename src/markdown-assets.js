import { markdownLanguage } from '@codemirror/lang-markdown'
import MarkdownIt from 'markdown-it'
import { assetName } from './drafts.js'

const { normalizeReference, unescapeAll } = new MarkdownIt('zero').utils
const embedded = /^data:image\/(png|jpeg|gif|webp);base64,[a-z\d+/]+={0,2}$/i
const imageSizeMarker = /(?:^|\s)md2wechat-size=([+-]?\d+)%$/

function parserSource(source) {
  // Keep footnote images from being parsed as a reference definition.
  return source.replace(/^([ \t>]*)\[(?=\^[^\]\s]+\]:[ \t]*(?:\r?\n[ \t]{0,4})?!\[)/gm, '$1·')
}

// Use the editor's syntax tree for exact source offsets. A text search would
// also replace examples in code blocks, escaped image syntax and ordinary links.
function destinations(source) {
  const references = new Set()
  const ranges = []
  const label = node => normalizeReference(source.slice(node.from + 1, node.to - 1))
  markdownLanguage.parser.parse(parserSource(source)).iterate({
    enter(ref) {
      if (ref.name !== 'Image' && ref.name !== 'LinkReference') return
      const node = ref.node
      const url = node.getChild('URL')
      const id = node.getChild('LinkLabel')
      if (url) {
        const angle = source[url.from] === '<' ? 1 : 0
        const from = url.from + angle
        const to = url.to - angle
        const value = source.slice(from, to)
        const key = ref.name === 'LinkReference' ? label(id) : null
        ranges.push({ from, to, value, key })
      } else if (ref.name === 'Image') {
        // ![alt][id], ![id][] and ![id] all use a reference definition.
        const marks = node.getChildren('LinkMark')
        if (marks.length === 2) {
          const alt = source.slice(marks[0].to, marks[1].from)
          references.add((id && label(id)) || normalizeReference(alt))
        }
      }
      return false
    },
  })
  // Only the first definition of a given label is effective in Markdown.
  return ranges.filter(({ key }) => key === null || references.delete(key))
}

function selectedImage(source, from, to) {
  if (from === to || source.slice(from, from + 2) !== '![') return null
  let image = null
  markdownLanguage.parser.parse(parserSource(source)).iterate({
    enter(ref) {
      if (ref.name !== 'Image' || ref.from !== from || ref.to !== to) return
      const url = ref.node.getChild('URL')
      if (!url) return false
      image = { from, to, urlTo: url.to, title: ref.node.getChild('LinkTitle') }
      return false
    },
  })
  return image
}

function imageTitle(source, title) {
  if (!title) return { content: '', size: 0 }
  const raw = source.slice(title.from, title.to)
  const content = raw.slice(1, -1)
  const marker = imageSizeMarker.exec(content)
  return {
    content,
    marker,
    size: marker ? Math.min(100, Math.max(-100, Number(marker[1]))) : 0,
  }
}

function withoutImageSize(content) {
  const marker = imageSizeMarker.exec(content)
  return marker ? content.slice(0, marker.index).trimEnd() : content
}

export function selectedImageSize(source, from, to) {
  const image = selectedImage(source, from, to)
  return image ? imageTitle(source, image.title).size : null
}

export function resetImageSizes(source) {
  const changes = []
  markdownLanguage.parser.parse(parserSource(source)).iterate({
    enter(ref) {
      if (ref.name !== 'Image') return
      const url = ref.node.getChild('URL')
      const title = ref.node.getChild('LinkTitle')
      if (!url || !title) return false

      const { content, marker } = imageTitle(source, title)
      if (!marker) return false
      const caption = withoutImageSize(content)
      if (caption) {
        const raw = source.slice(title.from, title.to)
        changes.push({ from: title.from, to: title.to, insert: raw[0] + caption + raw.at(-1) })
      } else {
        let from = title.from
        while (from > url.to && /\s/.test(source[from - 1])) from--
        changes.push({ from, to: title.to, insert: '' })
      }
      return false
    },
  })

  let markdown = '', offset = 0
  for (const change of changes) {
    markdown += source.slice(offset, change.from) + change.insert
    offset = change.to
  }
  return { markdown: markdown + source.slice(offset), changes }
}

export function resizeSelectedImage(source, from, to, size) {
  if (!Number.isInteger(size) || size < -100 || size > 100) return null
  const image = selectedImage(source, from, to)
  if (!image || imageTitle(source, image.title).size === size) return null

  const marker = `md2wechat-size=${size > 0 ? '+' : ''}${size}%`
  let replaceFrom = from
  let replaceTo = to
  let replacement
  if (image.title) {
    const raw = source.slice(image.title.from, image.title.to)
    const content = withoutImageSize(raw.slice(1, -1))
    const nextContent = size === 0 ? content : `${content}${content ? ' ' : ''}${marker}`
    if (nextContent) {
      replacement = raw[0] + nextContent + raw.at(-1)
      replaceFrom = image.title.from
      replaceTo = image.title.to
    } else {
      replaceFrom = image.title.from
      while (replaceFrom > image.urlTo && /\s/.test(source[replaceFrom - 1])) replaceFrom--
      replacement = ''
      replaceTo = image.title.to
    }
  } else if (size !== 0 && source[to - 1] === ')') {
    replaceFrom = to - 1
    replaceTo = to - 1
    replacement = ` "${marker}"`
  } else {
    return null
  }

  const markdown = source.slice(0, replaceFrom) + replacement + source.slice(replaceTo)
  if (markdown === source) return null
  return {
    markdown,
    from,
    to: to + replacement.length - (replaceTo - replaceFrom),
  }
}

function rewrite(source, ranges, replace) {
  let out = '', offset = 0
  for (const { from, to, value } of ranges) {
    const replacement = replace(value)
    if (replacement === undefined) continue
    out += source.slice(offset, from) + replacement
    offset = to
  }
  return out + source.slice(offset)
}

function localName(value) {
  let path = unescapeAll(value)
  try { path = decodeURIComponent(path) } catch { /* Keep literal percent signs. */ }
  return path.replace(/^\.\//, '')
}

export function imagePaths(source) {
  return new Set(destinations(source).map(({ value }) => localName(value)))
}

export function unpackImages(source) {
  const assets = Object.create(null)
  if (!/data:image\//i.test(source)) return { text: source, assets }
  const ranges = destinations(source)
  const reserved = Object.create(null)
  const names = new Map()
  // Generated names must not silently change an unrelated local image.
  for (const { value } of ranges) {
    if (!embedded.test(value)) reserved[localName(value)] = true
  }
  const text = rewrite(source, ranges, value => {
    const match = embedded.exec(value)
    if (!match) return
    if (names.has(value)) return names.get(value)
    const key = assetName('图片.' + match[1].toLowerCase(), reserved)
    reserved[key] = true
    assets[key] = value
    names.set(value, key)
    return key
  })
  return { text, assets }
}

export function packImages(source, assets) {
  if (!Object.keys(assets).length) return source
  return rewrite(source, destinations(source), value => {
    const key = localName(value)
    if (Object.hasOwn(assets, key)) return assets[key]
  })
}
