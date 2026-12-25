import { toCanvas } from 'html-to-image'
import { downloadBlob } from './clipboard.js'
import { constrainCaptureRect } from './screenshot-geometry.js'
import { get, modal, toast } from './ui.js'

const defaults = {
  ratioWidth: 2.35,
  ratioHeight: 1,
  pixelWidth: 900,
  pixelHeight: 383,
}

async function createCoverBlob(mode, values, crop) {
  const width = window.innerWidth
  const height = window.innerHeight
  const background = getComputedStyle(document.body).backgroundColor
  let unavailableImages = 0
  const source = document.createElement('canvas')
  source.width = width
  source.height = height
  const sourceContext = source.getContext('2d', { alpha: false })
  if (!sourceContext) throw new Error('Unable to create cover canvas')
  sourceContext.fillStyle = background
  sourceContext.fillRect(0, 0, width, height)
  for (const element of document.body.children) {
    if (element.id === 'capture-overlay') continue
    const rect = element.getBoundingClientRect()
    if (!rect.width || !rect.height || getComputedStyle(element).display === 'none') continue
    const name = element.id || element.tagName.toLowerCase()
    try {
      const layer = await toCanvas(element, {
        width: rect.width,
        height: rect.height,
        pixelRatio: 1,
        backgroundColor: background,
        onImageErrorHandler() {
          unavailableImages++
        },
      })
      sourceContext.drawImage(layer, rect.left, rect.top, rect.width, rect.height)
    } catch (error) {
      throw new Error(`无法渲染封面区域「${name}」`, { cause: error })
    }
  }
  const ratio = mode === 'ratio'
    ? values.ratioWidth / values.ratioHeight
    : values.pixelWidth / values.pixelHeight
  const deviceRatio = Math.max(1, Math.min(window.devicePixelRatio || 1, 4))
  const outputWidth = mode === 'pixels' ? values.pixelWidth : Math.round(crop.width * deviceRatio)
  const outputHeight = mode === 'pixels' ? values.pixelHeight : Math.round(outputWidth / ratio)
  const output = document.createElement('canvas')
  output.width = outputWidth
  output.height = outputHeight
  const context = output.getContext('2d', { alpha: false })
  if (!context) throw new Error('Unable to create PNG canvas')
  context.fillStyle = background
  context.fillRect(0, 0, outputWidth, outputHeight)
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    source,
    crop.left,
    crop.top,
    crop.width,
    crop.height,
    0,
    0,
    outputWidth,
    outputHeight,
  )
  const blob = await new Promise((resolve, reject) => {
    output.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png')
  })
  return { blob, unavailableImages }
}

function beginCapture(mode, values, filename) {
  const overlay = document.createElement('div')
  overlay.id = 'capture-overlay'
  overlay.className = 'capture-overlay'
  overlay.setAttribute('role', 'region')
  overlay.setAttribute('aria-label', '封面截图区域选择')
  overlay.tabIndex = -1
  Object.assign(overlay.style, {
    left: '0',
    top: '0',
    width: window.innerWidth + 'px',
    height: window.innerHeight + 'px',
  })

  const masks = Array.from({ length: 4 }, () => {
    const mask = document.createElement('div')
    mask.className = 'capture-mask'
    overlay.append(mask)
    return mask
  })
  const selection = document.createElement('div')
  selection.className = 'capture-selection'
  selection.hidden = true
  overlay.append(selection)

  const toolbar = document.createElement('div')
  toolbar.className = 'capture-toolbar'
  const instructions = document.createElement('span')
  instructions.textContent = mode === 'ratio'
    ? `拖动框选当前界面 · 比例 ${values.ratioWidth}:${values.ratioHeight}`
    : `拖动框选当前界面 · 输出 ${values.pixelWidth}×${values.pixelHeight} px`
  const dimensions = document.createElement('output')
  dimensions.id = 'capture-dimensions'
  dimensions.textContent = '等待选区'
  const copy = document.createElement('button')
  copy.type = 'button'
  copy.id = 'capture-copy'
  copy.textContent = '复制'
  copy.disabled = true
  const download = document.createElement('button')
  download.type = 'button'
  download.id = 'capture-download'
  download.className = 'primary'
  download.textContent = '下载 PNG'
  download.disabled = true
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.id = 'capture-cancel'
  cancel.textContent = '取消'
  toolbar.append(instructions, dimensions, copy, download, cancel)
  overlay.append(toolbar)
  document.body.append(overlay)
  overlay.focus()

  const overlayRect = overlay.getBoundingClientRect()
  const bounds = { left: 0, top: 0, right: overlayRect.width, bottom: overlayRect.height }
  const ratio = mode === 'ratio'
    ? values.ratioWidth / values.ratioHeight
    : values.pixelWidth / values.pixelHeight
  let start = null
  let selected = null
  let preparedCapture = null
  let preparationId = 0

  function setMask(mask, left, top, width, height) {
    Object.assign(mask.style, {
      left: left + 'px',
      top: top + 'px',
      width: Math.max(0, width) + 'px',
      height: Math.max(0, height) + 'px',
    })
  }
  function showSelection(rect) {
    selected = rect
    selection.hidden = false
    Object.assign(selection.style, {
      left: rect.left + 'px',
      top: rect.top + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
    })
    setMask(masks[0], 0, 0, overlayRect.width, rect.top)
    setMask(masks[1], 0, rect.top + rect.height, overlayRect.width, overlayRect.height - rect.top - rect.height)
    setMask(masks[2], 0, rect.top, rect.left, rect.height)
    setMask(masks[3], rect.left + rect.width, rect.top, overlayRect.width - rect.left - rect.width, rect.height)
    dimensions.textContent = `${Math.round(rect.width)}×${Math.round(rect.height)} px`
  }
  function clearSelection() {
    preparationId++
    selected = null
    preparedCapture = null
    selection.hidden = true
    copy.disabled = true
    download.disabled = true
    dimensions.textContent = '等待选区'
    for (const mask of masks) mask.style.cssText = ''
  }
  async function prepareSelection() {
    if (!selected) return
    const id = ++preparationId
    const crop = { ...selected }
    copy.disabled = true
    download.disabled = true
    dimensions.textContent = '正在准备封面…'
    try {
      const capture = await createCoverBlob(mode, values, crop)
      if (id !== preparationId || !overlay.isConnected) return
      preparedCapture = capture
      copy.disabled = false
      download.disabled = false
      dimensions.textContent = `${Math.round(crop.width)}×${Math.round(crop.height)} px`
    } catch (error) {
      if (id !== preparationId) return
      console.error('封面生成失败', error)
      dimensions.textContent = '生成失败，请重新框选'
      toast('封面生成失败，请检查图片是否允许读取后重新框选', true)
    }
  }
  function cancelCapture() {
    preparationId++
    overlay.remove()
    document.removeEventListener('keydown', onKeyDown, true)
    window.removeEventListener('resize', cancelCapture)
  }
  function onKeyDown(event) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    cancelCapture()
  }
  function clampPoint(event) {
    const x = event.clientX - overlayRect.left
    const y = event.clientY - overlayRect.top
    return {
      x: Math.max(bounds.left, Math.min(bounds.right, x)),
      y: Math.max(bounds.top, Math.min(bounds.bottom, y)),
    }
  }
  overlay.addEventListener('pointerdown', event => {
    if (event.target.closest('.capture-toolbar button')) return
    const point = clampPoint(event)
    if (event.clientX - overlayRect.left !== point.x || event.clientY - overlayRect.top !== point.y) return
    clearSelection()
    start = point
    overlay.setPointerCapture(event.pointerId)
    event.preventDefault()
  })
  overlay.addEventListener('pointermove', event => {
    if (!start) return
    const rect = constrainCaptureRect(start, clampPoint(event), ratio, bounds)
    if (rect) showSelection(rect)
  })
  overlay.addEventListener('pointerup', event => {
    if (!start) return
    const rect = constrainCaptureRect(start, clampPoint(event), ratio, bounds)
    if (rect) {
      showSelection(rect)
      void prepareSelection()
    } else {
      dimensions.textContent = '拖动框选区域'
    }
    start = null
  })
  overlay.addEventListener('pointercancel', () => {
    start = null
    clearSelection()
  })
  overlay.addEventListener('wheel', event => event.preventDefault(), { passive: false })
  copy.onclick = async () => {
    if (!preparedCapture) return
    if (!navigator.clipboard?.write || !window.ClipboardItem) {
      return toast('当前浏览器不支持复制图片，请使用下载 PNG', true)
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': preparedCapture.blob })])
      toast(
        preparedCapture.unavailableImages
          ? `封面已复制，但有 ${preparedCapture.unavailableImages} 张图片无法读取`
          : '封面图片已复制',
        Boolean(preparedCapture.unavailableImages),
      )
    } catch (error) {
      console.error('封面复制失败', error)
      toast('无法复制封面图片，请使用下载 PNG', true)
    }
  }
  download.onclick = () => {
    if (!preparedCapture) return
    downloadBlob(preparedCapture.blob, `${filename}-${mode === 'ratio' ? '比例封面' : '像素封面'}.png`)
    toast(
      preparedCapture.unavailableImages
        ? `封面已下载，但有 ${preparedCapture.unavailableImages} 张图片无法读取`
        : '封面 PNG 已下载',
      Boolean(preparedCapture.unavailableImages),
    )
    cancelCapture()
  }
  cancel.onclick = cancelCapture
  document.addEventListener('keydown', onKeyDown, true)
  window.addEventListener('resize', cancelCapture, { once: true })
}

export function openScreenshotSettings(mode, filename) {
  const ratioMode = mode === 'ratio'
  const fields = ratioMode
    ? `<div class="capture-fields ratio-fields">
        <label for="capture-ratio-width">宽</label>
        <input id="capture-ratio-width" type="number" min="0.1" max="100" step="any" required value="${defaults.ratioWidth}">
        <span>:</span>
        <label for="capture-ratio-height">高</label>
        <input id="capture-ratio-height" type="number" min="0.1" max="100" step="any" required value="${defaults.ratioHeight}">
      </div>`
    : `<div class="capture-fields pixel-fields">
        <label for="capture-pixel-width">宽度 (px)</label>
        <input id="capture-pixel-width" type="number" min="1" max="4096" step="1" required value="${defaults.pixelWidth}">
        <label for="capture-pixel-height">高度 (px)</label>
        <input id="capture-pixel-height" type="number" min="1" max="4096" step="1" required value="${defaults.pixelHeight}">
      </div>`
  const title = ratioMode ? '按比例封面截图' : '按像素封面截图'
  const content = modal(title,
    `<p>在当前应用窗口中任意拖动框选封面区域，可包含编辑器、预览和排版面板。浏览器与操作系统原生边框不属于网页可捕获范围。</p>
      <form class="capture-settings">
        ${fields}
        <div class="actions">
          <button type="button" class="capture-cancel">取消</button>
          <button type="submit" class="primary">开始选区</button>
        </div>
      </form>`)
  const form = content.querySelector('form')
  content.querySelector('.capture-cancel').onclick = () => get('dialog').close()
  form.onsubmit = event => {
    event.preventDefault()
    if (!form.reportValidity()) return
    let values
    if (ratioMode) {
      values = {
        ratioWidth: content.querySelector('#capture-ratio-width').valueAsNumber,
        ratioHeight: content.querySelector('#capture-ratio-height').valueAsNumber,
      }
      const ratio = values.ratioWidth / values.ratioHeight
      if (ratio < 0.1 || ratio > 10) return toast('宽高比需在 0.1:1 到 10:1 之间', true)
      defaults.ratioWidth = values.ratioWidth
      defaults.ratioHeight = values.ratioHeight
    } else {
      values = {
        pixelWidth: content.querySelector('#capture-pixel-width').valueAsNumber,
        pixelHeight: content.querySelector('#capture-pixel-height').valueAsNumber,
      }
      defaults.pixelWidth = values.pixelWidth
      defaults.pixelHeight = values.pixelHeight
    }
    get('dialog').close()
    beginCapture(mode, values, filename)
  }
}
