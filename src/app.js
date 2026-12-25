import { compile, themes } from './compiler.js'
import { toDocument } from './document.js'
import { storage, draft, defaults, assetName, readImage } from './drafts.js'
import { imagePaths, packImages, unpackImages } from './markdown-assets.js'
import { createWriter } from './editor.js'
import { settings } from './settings.js'
import { copyArticle, download } from './clipboard.js'
import { openScreenshotSettings } from './screenshot.js'
import { get, all, mod, shift, button, modal, ask, confirmDelete, menu, toast, help } from './ui.js'
import { icon } from './icons.js'
import example from '../assets/demo.md'
import landscape from '../assets/山野.jpg'

const store = storage()
const sample = () => draft('山野来信', example.trimEnd(), { '山野.jpg': landscape })
const paper = get('paper')
const preview = get('paper-scroll')
const body = document.body
let docs = [], doc, writer, showOptions, result, renderTimer, connected = true, selectedImageSize = null

function preference(key, value) {
  try {
    if (value === undefined) return localStorage.getItem('md2wechat:' + key)
    localStorage.setItem('md2wechat:' + key, value)
  } catch { /* Browser storage can be disabled. */ }
}
function setMode(dark) {
  body.classList.toggle('dark', dark)
  get('night').replaceChildren(icon(dark ? 'Sun' : 'Moon'))
  preference('dark', String(dark))
}
setMode(preference('dark') === 'true')

function status(label, warning = false) {
  get('save').classList.toggle('error', warning)
  get('save').replaceChildren(icon(warning ? 'TriangleAlert' : 'CloudCheck'), label)
}
const saves = new WeakMap()
function save(target = doc) {
  target.modified = Date.now()
  if (!connected) return status('未保存，请导出', true)
  const task = store.save(target)
  saves.set(target, task)
  task.then(saved => {
    if (saves.get(target) !== task) return
    if (!saved) {
      target.id = crypto.randomUUID()
      delete target.revision
      target.assets = { ...target.assets }
      target.name += '（副本）'
      if (target === doc) {
        label()
        preference('current', target.id)
      }
      toast('原草稿在其他标签页有变动，当前内容已另存为副本', true)
      save(target)
    } else if (target === doc) status('已自动保存')
  }, () => {
    if (saves.get(target) === task) {
      if (target === doc) status('未保存，请导出', true)
      toast('浏览器未能保存草稿，请导出 Markdown 备份', true)
    }
  })
}

function render() {
  clearTimeout(renderTimer)
  result = compile(doc.source, { ...doc.options, assets: doc.assets })
  const count = (result.text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\d]+/gu) || []).length
  get('count').textContent = count + ' 字'
  get('minutes').textContent = '约 ' + Math.ceil(count / 350) + ' 分钟阅读'
  const top = preview.scrollTop
  paper.innerHTML = result.html
  if (!doc.source.trim()) {
    const empty = document.createElement('div')
    empty.className = 'empty'
    empty.append(icon('FileText'), '输入 Markdown 后，这里会显示排版效果')
    paper.append(empty)
  }
  preview.scrollTop = top
  warnings()
}
function warnings() {
  const el = get('warning')
  el.hidden = !result.warnings.length
  el.querySelector('span').textContent = result.warnings.length + ' 条排版提示'
  el.onclick = () => {
    if (!result) render()
    const list = modal('排版提示', '')
    for (const warning of result.warnings) {
      const p = document.createElement('p')
      p.textContent = warning
      list.append(p)
    }
  }
}
paper.addEventListener('error', e => {
  if (!result || e.target.tagName !== 'IMG' || !paper.contains(e.target)) return
  result.warnings.push('图片「' + (e.target.alt || '未命名') + '」加载失败，请检查地址。')
  warnings()
}, true)
paper.addEventListener('click', e => {
  const link = e.target.closest('a')
  if (link) {
    e.preventDefault()
    window.open(link.href, '_blank', 'noopener,noreferrer')
  }
})

function label() {
  get('filename').textContent = doc.name + '.md'
  document.title = doc.name + ' · md2wechat'
}
function normalizeOptions(options) {
  const legacyFonts = {
    sans: ['sans', 'sans'], serif: ['serif', 'serif'],
    fangsong: ['fangsong', 'sans'], kaiti: ['kaiti', 'sans'],
    times: ['sans', 'times'], mono: ['sans', 'mono'],
  }
  const legacy = typeof options.font === 'string' && Object.hasOwn(legacyFonts, options.font)
    ? legacyFonts[options.font] : ['sans', 'sans']
  if (!themes.some(theme => theme.id === options.theme)) options.theme = defaults.theme
  if (!['sans', 'serif', 'fangsong', 'kaiti'].includes(options.chineseFont)) {
    options.chineseFont = legacy[0]
  }
  if (!['sans', 'serif', 'times', 'georgia', 'arial', 'mono'].includes(options.englishFont)) {
    options.englishFont = legacy[1]
  }
  delete options.font
  for (const [key, value] of Object.entries(defaults)) {
    if (options[key] === undefined) options[key] = value
  }
}
function select(target) {
  doc = target
  doc.options ??= { ...defaults }
  normalizeOptions(doc.options)
  const isNew = !docs.includes(doc)
  if (isNew) docs.unshift(doc)
  label()
  preference('current', doc.id)
  showOptions(doc.options)
  writer.load(doc.source)
  render()
  preview.scrollTop = 0
  switchPane('write')
  if (isNew) save()
  else if (!connected) status('未保存，请导出', true)
  else status('已自动保存')
}
function rename(d) {
  ask('重命名草稿', '文件名', d.name, name => {
    d.name = name.replace(/\.md$/i, '').trim() || name
    if (d === doc) label()
    save(d)
  }, '保存')
}
function remove(d) {
  confirmDelete(d.name, async () => {
    if (connected) {
      try {
        if (!await store.remove(d)) return toast('草稿已在其他标签页变动，刷新后可查看最新内容', true)
      } catch { toast('删除失败，草稿已保留', true); return }
    }
    docs = docs.filter(item => item.id !== d.id)
    if (doc === d) select(docs[0] || draft('未命名文章'))
  })
}
function draftsMenu() {
  const sorted = [...docs].sort((a, b) => b.modified - a.modified)
  menu(get('drafts'), [
    ['FilePlus2', '新建文章', () => { select(draft('未命名文章')); writer.view.focus() }],
    ['FileText', '新建示例文章', () => select(sample())],
    null,
    ...sorted.map(d => [d === doc ? 'Check' : 'FileText', d.name + '.md', () => select(d), [
      ['重命名', 'FilePenLine', () => rename(d)], ['删除草稿', 'Trash2', () => remove(d)],
    ]]),
  ])
}

async function insertImage(file) {
  if (!file) return
  const target = doc
  try {
    const data = await readImage(file)
    if (target !== doc) return toast('草稿已切换，请重新插入图片', true)
    if (!Object.hasOwn(doc.assets, file.name) && imagePaths(doc.source).has(file.name)) {
      doc.assets = { ...doc.assets, [file.name]: data }
      save()
      render()
      toast('已补齐文中引用的图片')
      return
    }
    const key = assetName(file.name, doc.assets)
    doc.assets = { ...doc.assets, [key]: data }
    switchPane('write')
    writer.block('![' + key.replace(/\.[^.]+$/, '') + '](' + key + ')')
  } catch (error) { toast(error.message, true) }
}

async function importFiles(files) {
  if (!files.length) return
  const list = Array.from(files)
  const sources = list.filter(file => /\.(?:md|markdown|txt|mdown)$/i.test(file.name))
  if (!sources.length && list.length === 1 && list[0].type.startsWith('image/')) return insertImage(list[0])
  if (sources.length !== 1) return toast('请一次选择一篇 Markdown 或纯文本文章，可附带文中使用的图片', true)
  const [file] = sources
  try {
    const source = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    const { text, assets } = unpackImages(source)
    if (list.length > 1) {
      const paths = imagePaths(source)
      for (const image of list) {
        if (image === file || !paths.has(image.name)) continue
        if (Object.hasOwn(assets, image.name)) return toast('图片文件名重复，请先重命名', true)
        assets[image.name] = await readImage(image)
      }
    }
    select(draft(file.name.replace(/\.[^.]+$/, '') || '导入文章', text, assets))
    toast('已导入为新草稿')
  } catch { toast('无法读取，请检查文章是否为 UTF-8 编码，图片是否为常用格式', true) }
}
function chooseFile(id) { get(id).value = ''; get(id).click() }
function exportMd() {
  download(packImages(doc.source, doc.assets), doc.name + '.md', 'text/markdown')
}
function exportHtml() {
  if (!result) render()
  download(toDocument(result.html, doc.name), doc.name + '.html', 'text/html')
}
function exportMenu() {
  menu(get('export'), [
    ['FileDown', '导出 Markdown', exportMd, mod + 'S'],
    ['FileCode2', '导出 HTML', exportHtml],
    ['Clipboard', '复制 HTML 源码', () => copy('html')],
    ['FileText', '复制 Markdown', () => copy('markdown')],
  ])
}

function startScreenshot(mode) {
  openScreenshotSettings(mode, doc.name)
}
function screenshotMenu() {
  menu(get('screenshot'), [
    ['Image', '按比例封面截图', () => startScreenshot('ratio')],
    ['Expand', '按像素封面截图', () => startScreenshot('pixels')],
  ])
}

async function copy(type = 'rich') {
  if (!result) render()
  if (!doc.source.trim() || (type === 'rich' && !result.text && !paper.querySelector('img'))) {
    return toast('暂无可复制的内容', true)
  }
  const compiled = result
  const source = type === 'html' ? compiled.html : type === 'markdown' ? packImages(doc.source, doc.assets) : ''
  let success = false
  if (type === 'rich') success = await copyArticle(compiled)
  else {
    try { await navigator.clipboard.writeText(source); success = true } catch { /* Use manual selection. */ }
  }
  if (success) {
    if (type !== 'rich') return toast(type === 'html' ? '已复制 HTML 源码' : '已复制 Markdown')
    if (compiled.warnings.length) return toast('已复制，请先检查排版提示', true)
    toast('已复制，请粘贴到公众号正文' + (compiled.html.includes('<img ') ? '并核对图片' : ''))
  } else {
    const el = modal('手动复制', '<p>浏览器限制了剪贴板访问。请按 ' + mod + 'C 复制下方已选内容。</p><div class="manual" tabindex="0"></div>')
    const box = el.querySelector('.manual')
    if (type === 'rich') box.innerHTML = compiled.html
    else box.textContent = source
    box.focus()
    window.getSelection().selectAllChildren(box)
  }
}

function makeToolbar() {
  const tools = get('tools')
  const groups = [
    [['Undo2', '撤销', mod + 'Z'], ['Redo2', '重做', mod + shift + 'Z']],
    [['Heading', '标题'], ['Bold', '加粗', mod + 'B'], ['Italic', '斜体', mod + 'I'], ['Strikethrough', '删除线']],
    [['Quote', '引用'], ['List', '无序列表'], ['ListOrdered', '有序列表']],
    [['Link', '链接', mod + 'K'], ['Image', '图片'], ['Code', '行内代码'], ['Table2', '表格'], ['Ellipsis', '更多格式']],
  ]
  function onAction(el, name) {
    if (name === 'Heading') {
      menu(el, ['正文', '一级标题', '二级标题', '三级标题', '四级标题'].map((title, i) =>
        [null, title, () => writer.format('h' + i), i ? 'H' + i : 'P']))
    } else if (name === 'Image') {
      menu(el, [
        ['Upload', '插入本地图片', () => chooseFile('open-img')],
        ['Link', '插入网络图片', () => ask('插入网络图片', '图片地址', 'https://',
          url => writer.block('![图片](' + new URL(url).href.replaceAll('(', '%28').replaceAll(')', '%29') + ')'), '插入', 'url')],
      ])
    } else if (name === 'Ellipsis') {
      menu(el, [['CodeXml', '代码块'], ...(get('tool-Table2').offsetWidth ? [] : [['Table2', '表格']]), ['Minus', '分隔线'], ['Search', '查找与替换']].map(([id, label]) =>
        [id, label, () => writer.format(id)]))
    } else writer.format(name)
  }
  groups.forEach((group, i) => {
    if (i) {
      const divider = document.createElement('span')
      divider.className = 'divider'
      tools.append(divider)
    }
    for (const [name, title, key] of group) {
      const btn = button(title + (key ? '  ' + key : ''), name, () => onAction(btn, name))
      btn.id = 'tool-' + name
      if (name === 'Heading') btn.append(icon('ChevronDown'))
      btn.onmousedown = e => e.preventDefault()
      tools.append(btn)
    }
  })
}

function setSettingsVisible(visible) {
  if (visible) body.removeAttribute('data-settings-hidden')
  else body.setAttribute('data-settings-hidden', '')
  get('toggle-style').setAttribute('aria-expanded', String(visible))
  writer.view.requestMeasure()
}
function switchPane(pane) {
  if (pane === 'style' && body.hasAttribute('data-settings-hidden')) setSettingsVisible(true)
  body.dataset.pane = pane
  writer.view.requestMeasure()
}
function maximize(id) {
  delete preview.dataset.autoExpanded
  const active = body.dataset.max === id ? '' : id
  body.dataset.max = active
  for (const [mode, btn, symbol, normal] of [['write', 'focus', 'Maximize', '专注写作'], ['read', 'expand', 'Expand', '放大预览']]) {
    const el = get(btn)
    el.title = mode === active ? '退出放大模式' : normal
    el.setAttribute('aria-label', el.title)
    el.replaceChildren(icon(active === mode ? (mode === 'read' ? 'Shrink' : 'Minimize') : symbol))
  }
  writer.view.requestMeasure()
}

function bindScrolling(editor, preview) {
  let target, frame
  function bind(a, b) {
    a.addEventListener('scroll', () => {
      if (!get('sync').checked || a === target || !b.clientHeight || !a.clientHeight) return
      const max = a.scrollHeight - a.clientHeight
      if (max <= 0) return
      target = b
      b.scrollTop = a.scrollTop / max * (b.scrollHeight - b.clientHeight)
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { target = null })
    }, { passive: true })
  }
  bind(editor, preview)
  bind(preview, editor)
}

function bindSplitter() {
  const splitter = get('splitter')
  const workspace = get('workspace')
  const saved = Number(preference('split'))
  let ratio = saved >= 0.25 && saved <= 0.75 ? saved : 0.5

  function update(next, persist = false) {
    ratio = Math.round(Math.max(0.25, Math.min(0.75, next)) * 1000) / 1000
    workspace.style.setProperty('--write-fr', ratio + 'fr')
    workspace.style.setProperty('--read-fr', (1 - ratio) + 'fr')
    const percent = Math.round(ratio * 100)
    splitter.setAttribute('aria-valuenow', String(percent))
    splitter.setAttribute('aria-valuetext', `编辑器 ${percent}%，预览 ${100 - percent}%`)
    if (persist) preference('split', String(ratio))
    writer.view.requestMeasure()
  }

  update(ratio)
  splitter.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !splitter.offsetWidth) return
    event.preventDefault()
    splitter.classList.add('dragging')
    splitter.setPointerCapture(event.pointerId)
  })
  splitter.addEventListener('pointermove', event => {
    if (!splitter.hasPointerCapture(event.pointerId)) return
    const workspaceBox = workspace.getBoundingClientRect()
    const splitterBox = splitter.getBoundingClientRect()
    const styleSplitterWidth = get('style-splitter').getBoundingClientRect().width
    const settingsWidth = get('style').getBoundingClientRect().width
    const paneWidth = workspaceBox.width - splitterBox.width - styleSplitterWidth - settingsWidth
    if (paneWidth <= 0) return
    update((event.clientX - workspaceBox.left - splitterBox.width / 2) / paneWidth)
  })
  function finishDrag(event) {
    if (!splitter.classList.contains('dragging')) return
    if (splitter.hasPointerCapture(event.pointerId)) splitter.releasePointerCapture(event.pointerId)
    splitter.classList.remove('dragging')
    update(ratio, true)
  }
  splitter.addEventListener('pointerup', finishDrag)
  splitter.addEventListener('pointercancel', finishDrag)
  splitter.addEventListener('keydown', event => {
    const step = event.shiftKey ? 0.05 : 0.01
    if (event.key === 'ArrowLeft') update(ratio - step, true)
    else if (event.key === 'ArrowRight') update(ratio + step, true)
    else if (event.key === 'Home') update(0.25, true)
    else if (event.key === 'End') update(0.75, true)
    else return
    event.preventDefault()
  })
}

function bindStyleSplitter() {
  const splitter = get('style-splitter')
  const workspace = get('workspace')
  const minWidth = 220
  let width = Number(preference('style-width'))
  if (!Number.isFinite(width) || width < minWidth || width > 480) width = null

  function maxWidth() {
    const splitters = get('splitter').offsetWidth + splitter.offsetWidth
    return Math.max(minWidth, Math.min(480, workspace.clientWidth - splitters - 420))
  }
  function showWidth(value) {
    const max = maxWidth()
    splitter.setAttribute('aria-valuemin', String(minWidth))
    splitter.setAttribute('aria-valuemax', String(max))
    splitter.setAttribute('aria-valuenow', String(value))
    splitter.setAttribute('aria-valuetext', `排版面板宽度 ${value} 像素`)
  }
  function update(next, persist = false) {
    width = Math.round(Math.max(minWidth, Math.min(maxWidth(), next)))
    workspace.style.setProperty('--style-width', width + 'px')
    showWidth(width)
    if (persist) preference('style-width', String(width))
    writer.view.requestMeasure()
  }

  if (width !== null && splitter.offsetWidth) update(width)
  else if (width === null) showWidth(Math.round(get('style').getBoundingClientRect().width) || minWidth)
  window.addEventListener('resize', () => {
    if (width !== null && splitter.offsetWidth) update(width)
    else showWidth(Math.round(get('style').getBoundingClientRect().width) || minWidth)
  })
  splitter.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !splitter.offsetWidth) return
    event.preventDefault()
    splitter.classList.add('dragging')
    splitter.setPointerCapture(event.pointerId)
  })
  splitter.addEventListener('pointermove', event => {
    if (!splitter.hasPointerCapture(event.pointerId)) return
    const workspaceBox = workspace.getBoundingClientRect()
    const splitterBox = splitter.getBoundingClientRect()
    update(workspaceBox.right - event.clientX - splitterBox.width / 2)
  })
  function finishDrag(event) {
    if (!splitter.classList.contains('dragging')) return
    if (splitter.hasPointerCapture(event.pointerId)) splitter.releasePointerCapture(event.pointerId)
    splitter.classList.remove('dragging')
    update(width, true)
  }
  splitter.addEventListener('pointerup', finishDrag)
  splitter.addEventListener('pointercancel', finishDrag)
  splitter.addEventListener('keydown', event => {
    const current = width ?? get('style').getBoundingClientRect().width
    const step = event.shiftKey ? 80 : 20
    if (event.key === 'ArrowLeft') update(current + step, true)
    else if (event.key === 'ArrowRight') update(current - step, true)
    else if (event.key === 'Home') update(minWidth, true)
    else if (event.key === 'End') update(maxWidth(), true)
    else return
    event.preventDefault()
  })
}

function bindEvents() {
  get('drafts').onclick = draftsMenu
  get('night').onclick = () => setMode(!body.classList.contains('dark'))
  get('help').onclick = () => help()
  get('shortcuts').onclick = () => help(true)
  get('import').onclick = () => chooseFile('open-md')
  get('open-md').onchange = e => importFiles(e.target.files)
  get('open-img').onchange = e => insertImage(e.target.files[0])
  get('export').onclick = exportMenu
  get('screenshot').onclick = screenshotMenu
  get('toggle-style').onclick = () => setSettingsVisible(body.hasAttribute('data-settings-hidden'))
  get('copy').onclick = () => copy()
  get('expand').onclick = () => maximize('read')
  get('focus').onclick = () => maximize('write')
  get('sync').checked = preference('sync') !== 'false'
  get('sync').onchange = e => preference('sync', String(e.target.checked))
  get('more').onclick = () => menu(get('more'), [
    ['Upload', '导入文章', get('import').onclick], ['FileDown', '导出 Markdown', exportMd],
    ['FileCode2', '导出 HTML', exportHtml], ['Image', '按比例封面截图', () => startScreenshot('ratio')],
    ['Expand', '按像素封面截图', () => startScreenshot('pixels')], ['Moon', '切换深色模式', get('night').onclick],
    ['CircleHelp', '使用帮助', () => help()],
  ])
  for (const b of all('button[data-pane]')) b.onclick = () => switchPane(b.dataset.pane)
  bindSplitter()
  bindStyleSplitter()
  for (const b of all('button[data-device]')) b.onclick = () => {
    for (const device of all('button[data-device]')) device.setAttribute('aria-pressed', device === b)
    preview.classList.toggle('wide', b.dataset.device === 'desktop')
    if (b.dataset.device === 'desktop' && preview.clientWidth < 540 && innerWidth > 760 && !body.dataset.max) {
      maximize('read')
      preview.dataset.autoExpanded = 'true'
    } else if (b.dataset.device === 'phone' && preview.dataset.autoExpanded) {
      maximize('')
      delete preview.dataset.autoExpanded
    }
  }
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.defaultPrevented) return
    if (e.key === 'Escape' && body.dataset.max) maximize('')
    if (!(e.ctrlKey || e.metaKey)) return
    if (e.key.toLowerCase() === 's' && !e.shiftKey) { e.preventDefault(); exportMd() }
    if (e.key.toLowerCase() === 'c' && e.shiftKey) { e.preventDefault(); copy() }
  })
  for (const type of ['dragover', 'drop']) document.addEventListener(type, event => {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    if (type === 'drop') importFiles(event.dataTransfer.files)
  }, true)
  bindScrolling(writer.view.scrollDOM, preview)
}

async function start() {
  try { docs = await store.open() } catch {
    connected = false
    toast('本地存储不可用，请及时导出文章', true)
  }
  docs.sort((a, b) => b.modified - a.modified)
  doc = docs.find(d => d.id === preference('current')) || docs[0] || sample()
  makeToolbar()
  writer = createWriter(get('editor'), doc.source, {
    image: insertImage,
    change(source) {
      doc.source = source
      save()
      clearTimeout(renderTimer)
      result = null
      renderTimer = setTimeout(render, 70)
    },
    info(line, column, undo, redo) {
      get('cursor').textContent = '第 ' + line + ' 行，第 ' + column + ' 列'
      get('tool-Undo2').disabled = !undo
      get('tool-Redo2').disabled = !redo
    },
    selection(size) {
      selectedImageSize = size
      showOptions?.(doc.options, selectedImageSize)
    },
  })
  showOptions = settings(partial => {
    if (Object.hasOwn(partial, 'imageSize')) {
      if (selectedImageSize === null || !writer.setImageSize(partial.imageSize)) {
        showOptions(doc.options, selectedImageSize)
      }
      return
    }
    const { resetImageSizes, ...options } = partial
    Object.assign(doc.options, options)
    showOptions(doc.options, selectedImageSize)
    if (resetImageSizes && writer.resetImageSizes()) return
    render()
    save()
  })
  bindEvents()
  select(doc)
}
start().catch(error => {
  console.error(error)
  toast('编辑器启动失败，请使用新版浏览器打开', true)
})
