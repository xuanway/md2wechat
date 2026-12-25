import { icon } from './icons.js'

export const get = id => document.getElementById(id)
export const all = selector => document.querySelectorAll(selector)
export const mac = /Mac|iPhone|iPad/.test(navigator.platform)
export const mod = mac ? '⌘' : 'Ctrl+'
export const shift = mac ? '⇧' : 'Shift+'

export function button(name, symbol, action) {
  const b = document.createElement('button')
  b.title = name
  b.setAttribute('aria-label', name)
  if (symbol) b.append(icon(symbol))
  b.onclick = action
  return b
}

for (const el of all('[data-i]')) el.replaceWith(icon(el.dataset.i))
for (const el of all('button[title]')) el.setAttribute('aria-label', el.title)
for (const el of all('dialog')) {
  el.querySelector('.close').onclick = () => el.close()
  el.onclick = event => { if (event.target === el) el.close() }
}

const dialog = get('dialog')
export function modal(title, html) {
  get('dialog-title').textContent = title
  const content = get('dialog-body')
  content.innerHTML = html
  if (!dialog.open) dialog.showModal()
  return content
}

export function ask(title, label, value, action, submit = '确定', type = 'text') {
  const content = modal(title, `<form><label></label><input required autocomplete="off" maxlength="2048">
    <div class="actions"><button type="button">取消</button><button class="primary"></button></div></form>`)
  const field = content.querySelector('input')
  content.querySelector('label').textContent = label
  field.setAttribute('aria-label', label)
  field.value = value
  field.type = type
  if (type === 'url') field.pattern = 'https?://.+'
  content.querySelector('.primary').textContent = submit
  content.querySelector('button').onclick = () => dialog.close()
  content.querySelector('form').onsubmit = e => {
    e.preventDefault()
    if (!field.value.trim()) return field.focus()
    dialog.close()
    action(field.value.trim())
  }
  field.focus()
  field.select()
}

export function confirmDelete(name, action) {
  const content = modal('删除草稿', '<p></p><div class="actions"><button>取消</button><button class="primary">删除</button></div>')
  content.querySelector('p').textContent = '确定删除「' + name + '」和草稿中的本地图片吗？删除后无法恢复。'
  content.querySelector('button').onclick = () => dialog.close()
  content.querySelector('.primary').onclick = () => { dialog.close(); action() }
}

let toastTimer
export function toast(text, error = false) {
  clearTimeout(toastTimer)
  const el = get('toast')
  el.replaceChildren(icon(error ? 'TriangleAlert' : 'Check'), text)
  el.hidden = false
  toastTimer = setTimeout(() => { el.hidden = true }, error ? 4800 : 3100)
}

const popup = get('menu')
let trigger
function close() {
  popup.hidden = true
  trigger?.setAttribute('aria-expanded', 'false')
  trigger = undefined
}
export function menu(anchor, items) {
  const toggle = trigger === anchor
  close()
  if (toggle) return
  trigger = anchor
  anchor.setAttribute('aria-expanded', 'true')
  popup.hidden = false
  popup.replaceChildren()
  for (const item of items) {
    if (!item) { popup.append(document.createElement('hr')); continue }
    const [symbol, text, fn, extra] = item
    const row = document.createElement('div')
    const select = button(text, symbol, () => { close(); fn() })
    const label = document.createElement('span')
    label.textContent = text
    select.append(label)
    row.append(select)
    if (Array.isArray(extra)) {
      for (const [name, glyph, act] of extra) {
        const action = button(name, glyph, () => { close(); act() })
        action.className = 'icon'
        row.append(action)
      }
    } else if (extra) {
      const key = document.createElement('kbd')
      key.textContent = extra
      select.append(key)
    }
    popup.append(row)
  }
  const rect = anchor.getBoundingClientRect()
  const x = rect.left > innerWidth / 2 ? rect.right - popup.offsetWidth : rect.left
  popup.style.left = Math.min(Math.max(8, x), innerWidth - popup.offsetWidth - 8) + 'px'
  popup.style.top = rect.bottom + 7 + 'px'
  popup.scrollTop = 0
}

document.addEventListener('pointerdown', event => {
  if (!popup.contains(event.target) && !trigger?.contains(event.target)) close()
})
document.addEventListener('keydown', event => {
  if (!trigger) return
  if (event.key === 'Escape') { trigger.focus(); close(); event.preventDefault() }
  if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
    const buttons = Array.from(popup.querySelectorAll('button'))
    const i = buttons.indexOf(document.activeElement)
    buttons[(i + (event.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length].focus()
    event.preventDefault()
  }
})
window.addEventListener('resize', close)

export function help(shortcutsOnly = false) {
  const keys = [
    ['加粗 / 斜体', mod + 'B / ' + mod + 'I'], ['插入链接', mod + 'K'],
    ['搜索和替换', mod + 'F'], ['撤销 / 重做', mod + 'Z / ' + mod + shift + 'Z'],
    ['导出 Markdown', mod + 'S'], ['复制到公众号', mod + shift + 'C'], ['退出放大模式', 'Esc'],
  ]
  const shortcuts = keys.map(([label, combo]) => '<li>' + label + '<kbd>' + combo + '</kbd></li>').join('')
  const body = modal(shortcutsOnly ? '键盘快捷键' : '使用帮助', (shortcutsOnly ? '' : `
    <p>点击文件名新建或切换草稿。支持表格、代码块和脚注。导入时可一起选择 Markdown 和按文件名引用的图片，也能直接粘贴图片。</p>
    <p>排版后点击「复制到公众号」，再粘贴到公众号后台的正文区。标题单独填写时，可在「排版」面板中隐藏首个大标题。</p>
    <p>微信可能调整部分样式、图片及外链。请在发布前预览，必要时在后台重新上传图片。</p>
    <p>草稿保存在当前浏览器，清理站点数据可能使其丢失。建议定期导出 Markdown 备份。预览远程图片会访问其所在网站。</p>
    <h3>键盘快捷键</h3>`) + '<ul class="shortcuts">' + shortcuts + '</ul>' +
    (shortcutsOnly ? '' : '<button class="notices">查看第三方软件声明</button>'))
  if (!shortcutsOnly) body.querySelector('.notices').onclick = () => get('licenses').showModal()
}
