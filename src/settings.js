import { themes } from './compiler.js'
import { defaults } from './drafts.js'
import { icon } from './icons.js'

const colors = [
  ['#409b72', '竹影青'], ['#c74454', '莓果绯'], ['#8065a8', '藤萝紫'],
  ['#3469c8', '海雾蓝'], ['#eb602e', '柿灯橙'], ['#333841', '石墨灰'],
]
const ranges = [
  ['fontSize', '字号', 12, 22, 1, 'px'],
  ['lineHeight', '行高', 1.2, 2.4, 0.1, ''],
  ['letterSpacing', '字间距', 0, 4, 0.1, 'px'],
  ['paragraphGap', '段间距', 0, 32, 1, 'px'],
]
const layoutRanges = [
  ['blockquotePadding', '引用内边距', 0, 32, 1, 'px'],
  ['orderedListIndent', '有序列表缩进', 0.5, 4, 0.05, 'em'],
  ['orderedListItemGap', '有序列表项目间距', 0, 32, 1, 'px'],
  ['orderedListBefore', '有序列表前间距', 0, 32, 1, 'px'],
  ['orderedListAfter', '有序列表后间距', 0, 32, 1, 'px'],
  ['unorderedListIndent', '无序列表缩进', 0.5, 4, 0.05, 'em'],
  ['unorderedListItemGap', '无序列表项目间距', 0, 32, 1, 'px'],
  ['unorderedListBefore', '无序列表前间距', 0, 32, 1, 'px'],
  ['unorderedListAfter', '无序列表后间距', 0, 32, 1, 'px'],
  ['indentSize', '首行缩进距离', 0, 4, 0.1, 'em'],
]
const get = id => document.getElementById(id)
const legacyFonts = {
  sans: ['sans', 'sans'], serif: ['serif', 'serif'],
  fangsong: ['fangsong', 'sans'], kaiti: ['kaiti', 'sans'],
  times: ['sans', 'times'], mono: ['sans', 'mono'],
}

export function settings(update) {
  for (const { id, name, accent, surface } of themes) {
    const btn = document.createElement('button')
    btn.className = 'theme ' + id
    btn.style.setProperty('--theme', accent)
    btn.style.setProperty('--scene', surface)
    btn.dataset.theme = id
    btn.title = name
    btn.innerHTML = `<span>${name}</span>`
    btn.append(icon('Check'))
    btn.onclick = () => update({ theme: id, accent })
    get('themes').append(btn)
  }
  for (const [accent, title] of colors) {
    const button = document.createElement('button')
    button.style.setProperty('--dot', accent)
    button.dataset.color = accent
    button.title = title
    button.setAttribute('aria-label', title)
    button.append(icon('Check'))
    button.onclick = () => update({ accent })
    get('swatches').insertBefore(button, get('picker').parentElement)
  }
  for (const [container, controls] of [['ranges', ranges], ['layout-ranges', layoutRanges]]) {
    for (const [id, label, min, max, step] of controls) {
      const wrap = document.createElement('div')
      wrap.innerHTML = `<label for="${id}">${label}<output id="${id}-value" for="${id}"></output></label>
        <input id="${id}" type="range" min="${min}" max="${max}" step="${step}">`
      get(container).append(wrap)
      get(id).oninput = e => update({ [id]: Number(e.target.value) })
    }
  }
  const checks = ['indent', 'linkFootnotes', 'hideTitle']
  for (const id of checks) get(id).onchange = e => update({ [id]: e.target.checked })
  get('chineseFont').onchange = e => update({ chineseFont: e.target.value })
  get('englishFont').onchange = e => update({ englishFont: e.target.value })
  get('picker').oninput = e => update({ accent: e.target.value })
  get('imageSize').oninput = e => update({ imageSize: Number(e.target.value) })
  get('reset').onclick = () => update({ ...defaults, resetImageSizes: true })
  return (options, imageSize = null) => {
    for (const b of get('themes').children) b.setAttribute('aria-pressed', options.theme === b.dataset.theme)
    for (const b of get('swatches').querySelectorAll('button')) b.setAttribute('aria-pressed', options.accent === b.dataset.color)
    get('picker').value = options.accent
    get('picker').parentElement.classList.toggle('custom', !colors.some(([color]) => color === options.accent))
    get('picker').parentElement.style.setProperty('--dot', options.accent)
    const legacy = typeof options.font === 'string' && Object.hasOwn(legacyFonts, options.font)
      ? legacyFonts[options.font] : ['sans', 'sans']
    get('chineseFont').value = options.chineseFont ?? legacy[0]
    get('englishFont').value = options.englishFont ?? legacy[1]
    for (const id of checks) get(id).checked = !!options[id]
    for (const [id, , min, max, , unit] of [...ranges, ...layoutRanges]) {
      const value = options[id]
      get(id).value = value
      get(id).style.setProperty('--percent', ((value - min) * 100 / (max - min)) + '%')
      get(id + '-value').value = value + (unit ? ' ' + unit : '')
    }
    const imageRange = get('imageSize')
    imageRange.disabled = imageSize === null
    imageRange.value = imageSize ?? 0
    imageRange.dataset.direction = imageSize < 0 ? 'negative' : imageSize > 0 ? 'positive' : 'zero'
    imageRange.style.setProperty('--percent', (((imageSize ?? 0) + 100) / 2) + '%')
    get('imageSize-value').value = imageSize === null ? '选中内联图片' : `${imageSize > 0 ? '+' : ''}${imageSize}`
  }
}
