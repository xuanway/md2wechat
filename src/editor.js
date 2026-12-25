import { EditorView, keymap, lineNumbers, placeholder, drawSelection } from '@codemirror/view'
import { EditorState } from '@codemirror/state'
import { history, historyKeymap, defaultKeymap, undo, redo, undoDepth, redoDepth } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { tags } from '@lezer/highlight'
import { resetImageSizes as resetMarkdownImageSizes, resizeSelectedImage, selectedImageSize } from './markdown-assets.js'

const highlight = HighlightStyle.define([
  { tag: tags.heading1, class: 'md-h1' },
  { tag: tags.heading2, class: 'md-h2' },
  { tag: [tags.heading3, tags.heading4, tags.heading5, tags.heading6], class: 'md-h3' },
  { tag: tags.strong, class: 'md-strong' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.quote, class: 'md-quote' },
  { tag: tags.link, class: 'md-link' },
  { tag: tags.url, class: 'md-url' },
  { tag: [tags.processingInstruction, tags.contentSeparator], class: 'md-mark' },
  { tag: [tags.monospace, tags.labelName], class: 'md-code' },
])

const zh = {
  'Find': '查找', 'Replace': '替换', 'next': '下一个', 'previous': '上一个',
  'all': '全选', 'match case': '区分大小写', 'regexp': '正则', 'by word': '整词',
  'replace': '替换', 'replace all': '全部替换', 'close': '关闭', 'Go to line': '跳转到行',
}

export function createWriter(parent, initial, handlers) {
  const extensions = [
    lineNumbers(), history(), drawSelection(), EditorView.lineWrapping, EditorState.phrases.of(zh),
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown 原文', spellcheck: 'false' }),
    placeholder('开始写作，或在这里拖入 Markdown 文件…'),
    markdown({ base: markdownLanguage }), syntaxHighlighting(highlight), search({ top: true }),
    keymap.of([
      { key: 'Mod-b', run: () => format('Bold') },
      { key: 'Mod-i', run: () => format('Italic') },
      { key: 'Mod-k', run: () => format('Link') },
      { key: 'Mod-Shift-s', run: () => format('Strikethrough') },
      { key: 'Mod-Alt-c', run: () => format('Code') },
      ...searchKeymap, ...historyKeymap, ...defaultKeymap,
    ]),
    EditorView.domEventHandlers({
      paste(event) {
        const image = Array.from(event.clipboardData?.files || []).find(file => file.type.startsWith('image/'))
        if (!image) return false
        event.preventDefault()
        handlers.image(image)
        return true
      },
    }),
    EditorView.updateListener.of(update => {
      if (update.docChanged) handlers.change(update.state.doc.toString())
      if (update.docChanged || update.selectionSet) status(update.state)
    }),
  ]
  function state(doc) { return EditorState.create({ doc, extensions }) }
  function status(s) {
    const pos = s.selection.main.head
    const line = s.doc.lineAt(pos)
    handlers.info(line.number, pos - line.from + 1, undoDepth(s), redoDepth(s))
    const { from, to } = s.selection.main
    handlers.selection?.(selectedImageSize(s.doc.toString(), from, to))
  }
  const view = new EditorView({ parent, state: state(initial) })
  status(view.state)

  function change(from, to, insert, start = insert.length, end = start) {
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + start, head: from + end },
      userEvent: 'input.format', scrollIntoView: true,
    })
    view.focus()
  }

  function prefix(kind) {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    const first = doc.lineAt(from)
    const endLine = doc.lineAt(to)
    const last = to > from && endLine.from === to ? doc.line(endLine.number - 1) : endLine
    const lines = doc.sliceString(first.from, last.to).split('\n')
    const heading = /^h[0-6]$/.test(kind)
    const marker = heading ? '#'.repeat(+kind[1]) + (kind === 'h0' ? '' : ' ')
      : kind === 'Quote' ? '> ' : kind === 'List' ? '- ' : '1. '
    const regex = heading ? /^#{1,6}\s+/ : kind === 'Quote' ? /^>\s?/ : /^(?:[-*+]|\d+\.)\s+/
    const remove = kind === 'h0' || lines.every(line => kind === 'ListOrdered' ? /^\d+\. /.test(line) : line.startsWith(marker))
    const insert = lines.map((line, i) => {
      const value = line.replace(regex, '')
      const next = kind === 'ListOrdered' ? (i + 1) + '. ' : marker
      return remove ? value : next + value
    }).join('\n')
    const anchor = from === to ? Math.max(0, from - first.from + insert.length - first.length) : 0
    change(first.from, last.to, insert, anchor, from === to ? anchor : insert.length)
  }
  function block(text) {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    const before = doc.sliceString(Math.max(0, from - 2), from)
    const after = doc.sliceString(to, to + 2)
    const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const trail = after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
    change(from, to, lead + text + trail)
  }
  function format(kind) {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    const selected = doc.sliceString(from, to)
    const mark = { Bold: '**', Italic: '*', Strikethrough: '~~', Code: '`' }[kind]
    if (mark) {
      const n = mark.length
      if (from >= n && doc.sliceString(from - n, from) === mark && doc.sliceString(to, to + n) === mark) {
        change(from - n, to + n, selected, 0, selected.length)
      } else if (selected.length >= n * 2 && selected.startsWith(mark) && selected.endsWith(mark)) {
        change(from, to, selected.slice(n, -n), 0, selected.length - n * 2)
      } else {
        const value = selected || { Bold: '加粗文字', Italic: '斜体文字', Strikethrough: '删除文字', Code: 'code' }[kind]
        change(from, to, mark + value + mark, n, n + value.length)
      }
    } else if (kind === 'Link') {
      const label = '[' + (selected || '链接文字') + ']('
      change(from, to, label + 'https://)', label.length, label.length + 8)
    } else if (kind === 'CodeXml') block('```js\n' + (selected || 'console.log("你好")') + '\n```')
    else if (kind === 'Table2') block('| 项目 | 说明 |\n| --- | --- |\n| 内容 | 描述 |')
    else if (kind === 'Minus') block('---')
    else if (kind === 'Undo2' || kind === 'Redo2') {
      if (kind === 'Undo2') undo(view)
      else redo(view)
      view.focus()
    } else if (kind === 'Search') openSearchPanel(view)
    else prefix(kind)
    return true
  }

  function setImageSize(size) {
    const { doc, selection } = view.state
    const { from, to } = selection.main
    const update = resizeSelectedImage(doc.toString(), from, to, size)
    if (!update) return false
    view.dispatch({
      changes: { from, to, insert: update.markdown.slice(from, update.to) },
      selection: { anchor: from, head: update.to },
      userEvent: 'input.imageSize',
    })
    return true
  }

  function resetImageSizes() {
    const { changes } = resetMarkdownImageSizes(view.state.doc.toString())
    if (!changes.length) return false
    view.dispatch({ changes, userEvent: 'input.imageSize' })
    return true
  }

  return {
    view, format, block, setImageSize, resetImageSizes,
    load(doc) {
      view.setState(state(doc))
      status(view.state)
      view.scrollDOM.scrollTop = 0
    },
  }
}
