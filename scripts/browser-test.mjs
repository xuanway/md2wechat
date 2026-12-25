// Run against a fresh, isolated Chrome profile. Never touch the user's clipboard.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const url = new URL('../dist/index.html', import.meta.url).href
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const failures = []
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1280, height: 800 } })
  context.on('page', page => page.on('pageerror', error => failures.push(error.message)))
  await context.addInitScript(() => {
    const capture = async ([item]) => {
      window.copied = {}
      for (const type of item.types) {
        const blob = await item.getType(type)
        window.copied[type] = type === 'image/png' ? await blob.arrayBuffer() : await blob.text()
      }
    }
    Object.defineProperty(navigator, 'clipboard', { value: { write: capture } })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5500)
  const click = selector => page.locator(selector).click()
  const option = title => page.locator('#menu button').filter({ hasText: title }).first().click()
  const control = process.platform === 'darwin' ? 'Meta' : 'Control'
  const replace = async (tab, text) => {
    await tab.locator('.cm-content').focus()
    await tab.keyboard.press(control + '+a')
    await tab.keyboard.insertText(text)
    await tab.waitForFunction(value => document.querySelector('#paper').innerText.includes(value), text.slice(2).split('\n')[0])
  }
  const selectEditorText = async (tab, text) => {
    await tab.locator('.cm-content').focus()
    await tab.keyboard.press(control + '+f')
    const search = tab.getByRole('textbox', { name: '查找' })
    await search.fill(text)
    await search.dispatchEvent('change')
    await search.press('Enter')
    await tab.keyboard.press('Escape')
    await tab.waitForFunction(() => !document.querySelector('#imageSize').disabled)
  }
  const download = async text => {
    const file = page.waitForEvent('download')
    await click('#export')
    await option(text)
    return readFile(await (await file).path(), 'utf8')
  }
  await page.goto(url)
  await page.waitForSelector('#paper h1')
  await page.waitForFunction(() => document.querySelector('#paper img')?.naturalWidth > 0)
  const layoutDefaults = {
    blockquotePadding: 6, orderedListIndent: 1.2, orderedListItemGap: 6,
    orderedListBefore: 6, orderedListAfter: 6, unorderedListIndent: 1.2,
    unorderedListItemGap: 3, unorderedListBefore: 6, unorderedListAfter: 6, indentSize: 2,
  }
  for (const [id, value] of Object.entries(layoutDefaults)) {
    assert.equal(await page.locator('#' + id).inputValue(), String(value))
  }
  assert.equal(await page.textContent('#paper h1'), '去山里，过一个慢周末')
  assert.equal(await page.locator('#paper table').count(), 2)
  assert.match(await page.locator('#paper table').first().innerText(), /✅ 完成/)
  assert.match(await page.locator('#paper table').last().innerText(), /🟤 棕圆/)
  assert.match(await page.locator('#paper table').first().innerText(), /🔧 调试/)
  assert.equal(await page.locator('#paper table td').evaluateAll(cells => cells.filter(cell => !cell.textContent.trim()).length), 0)
  assert.match(await page.locator('#licenses pre').textContent(), /html-to-image@\d/)
  assert.equal(await page.locator('#paper h2').first().evaluate(el => getComputedStyle(el).display), 'block')
  const capturePng = async (menuText, width, height, expected, copy = false) => {
    await click('#screenshot')
    await option(menuText)
    assert.equal(await page.locator('#dialog input').first().inputValue(), String(width))
    assert.equal(await page.locator('#dialog input').last().inputValue(), String(height))
    await click('#dialog form button[type=submit]')
    await page.waitForSelector('#capture-overlay')
    const geometry = { x: 10, y: 10 }
    const overlay = await page.locator('#capture-overlay').boundingBox()
    const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    assert.equal(overlay.x, 0)
    assert.equal(overlay.y, 0)
    assert.equal(overlay.width, viewport.width)
    assert.equal(overlay.height, viewport.height)
    await page.mouse.move(geometry.x, geometry.y)
    await page.mouse.down()
    await page.mouse.move(geometry.x + 180, geometry.y + 76)
    await page.mouse.up()
    await page.waitForFunction(
      () => {
        const button = document.querySelector('#capture-download')
        return button && !button.disabled
      },
      null,
      { timeout: 20000 },
    )
    const selected = await page.locator('.capture-selection').boundingBox()
    assert.ok(Math.abs(selected.width / selected.height - width / height) < 0.02)
    if (copy) {
      await click('#capture-copy')
      await page.waitForFunction(() => window.copied?.['image/png'])
      const copied = await page.evaluate(() => {
        const bytes = new Uint8Array(window.copied['image/png'])
        const view = new DataView(bytes.buffer)
        return {
          signature: [...bytes.subarray(0, 8)],
          width: view.getUint32(16),
          height: view.getUint32(20),
        }
      })
      assert.deepEqual(copied.signature, [137, 80, 78, 71, 13, 10, 26, 10])
      assert.equal(copied.width, expected.width)
      assert.equal(copied.height, expected.height)
    }
    const downloadEvent = page.waitForEvent('download', { timeout: 30000 })
    await click('#capture-download')
    const file = await downloadEvent
    const png = await readFile(await file.path())
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
    assert.equal(png.readUInt32BE(16), expected.width)
    assert.equal(png.readUInt32BE(20), expected.height)
  }
  await capturePng('按比例封面截图', 2.35, 1, {
    width: Math.round(180 * (await page.evaluate(() => window.devicePixelRatio || 1))),
    height: Math.round(180 / 2.35 * (await page.evaluate(() => window.devicePixelRatio || 1))),
  }, true)
  await capturePng('按像素封面截图', 900, 383, { width: 900, height: 383 })
  console.log('✓ 全应用界面封面框选、PNG 复制与比例/像素输出尺寸')
  const splitter = page.locator('#splitter')
  const widths = () => page.evaluate(() => ({
    write: document.querySelector('#write').getBoundingClientRect().width,
    read: document.querySelector('#read').getBoundingClientRect().width,
  }))
  const initialWidths = await widths()
  assert.ok(Math.abs(initialWidths.write - initialWidths.read) < 1)
  let splitterBox = await splitter.boundingBox()
  await page.mouse.move(splitterBox.x + splitterBox.width / 2, splitterBox.y + splitterBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(splitterBox.x + splitterBox.width / 2 + 80, splitterBox.y + splitterBox.height / 2)
  await page.mouse.up()
  await page.waitForFunction(() => Number(document.querySelector('#splitter').getAttribute('aria-valuenow')) > 50)
  const resizedWidths = await widths()
  assert.ok(resizedWidths.write > initialWidths.write)
  assert.ok(resizedWidths.read < initialWidths.read)
  assert.ok(await page.evaluate(() => localStorage.getItem('md2wechat:split')))
  await splitter.focus()
  await page.keyboard.press('Home')
  assert.equal(await splitter.getAttribute('aria-valuenow'), '25')
  await page.keyboard.press('End')
  assert.equal(await splitter.getAttribute('aria-valuenow'), '75')
  splitterBox = await splitter.boundingBox()
  const centerX = await page.evaluate(() => {
    const workspace = document.querySelector('#workspace').getBoundingClientRect()
    const divider = document.querySelector('#splitter').getBoundingClientRect()
    const styleDivider = document.querySelector('#style-splitter').getBoundingClientRect()
    const settings = document.querySelector('#style').getBoundingClientRect()
    return workspace.left + (workspace.width - divider.width - styleDivider.width - settings.width) / 2 + divider.width / 2
  })
  await page.mouse.move(splitterBox.x + splitterBox.width / 2, splitterBox.y + splitterBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(centerX, splitterBox.y + splitterBox.height / 2)
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('#splitter').getAttribute('aria-valuenow') === '50')
  const styleSplitter = page.locator('#style-splitter')
  const initialStyleWidth = await page.locator('#style').evaluate(el => el.getBoundingClientRect().width)
  let styleSplitterBox = await styleSplitter.boundingBox()
  await page.mouse.move(styleSplitterBox.x + styleSplitterBox.width / 2, styleSplitterBox.y + styleSplitterBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(styleSplitterBox.x + styleSplitterBox.width / 2 - 60, styleSplitterBox.y + styleSplitterBox.height / 2)
  await page.mouse.up()
  await page.waitForFunction(width => document.querySelector('#style').getBoundingClientRect().width > width, initialStyleWidth)
  assert.ok(await page.evaluate(() => localStorage.getItem('md2wechat:style-width')))
  const returnX = await page.evaluate(width => {
    const workspace = document.querySelector('#workspace').getBoundingClientRect()
    const divider = document.querySelector('#style-splitter').getBoundingClientRect()
    return workspace.right - width - divider.width / 2
  }, initialStyleWidth)
  styleSplitterBox = await styleSplitter.boundingBox()
  await page.mouse.move(styleSplitterBox.x + styleSplitterBox.width / 2, styleSplitterBox.y + styleSplitterBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(returnX, styleSplitterBox.y + styleSplitterBox.height / 2)
  await page.mouse.up()
  await page.waitForFunction(width => Math.abs(document.querySelector('#style').getBoundingClientRect().width - width) < 1, initialStyleWidth)
  await styleSplitter.focus()
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(width => document.querySelector('#style').getBoundingClientRect().width < width, initialStyleWidth)
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(width => Math.abs(document.querySelector('#style').getBoundingClientRect().width - width) < 1, initialStyleWidth)
  await click('#toggle-style')
  assert.equal(await page.locator('#style').isVisible(), false)
  assert.equal(await page.getAttribute('#toggle-style', 'aria-expanded'), 'false')
  await click('#toggle-style')
  assert.equal(await page.locator('#style').isVisible(), true)
  assert.equal(await page.getAttribute('#toggle-style', 'aria-expanded'), 'true')
  await page.locator('#chineseFont').selectOption('fangsong')
  await page.locator('#englishFont').selectOption('times')
  assert.match(await page.innerHTML('#paper'), /font-family:FangSong/)
  assert.match(await page.innerHTML('#paper'), /font-family:'Times New Roman'/)
  await selectEditorText(page, '![落日下的湖畔营地](山野.jpg)')
  await page.waitForFunction(() => !document.querySelector('#imageSize').disabled)
  assert.equal(await page.locator('#imageSize-value').textContent(), '0')
  await page.locator('#imageSize').press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('#paper img')?.style.width === '101%')
  assert.equal(await page.locator('#imageSize-value').textContent(), '+1')
  await page.locator('#imageSize').press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('#paper img')?.style.maxWidth === '100%')
  assert.equal(await page.locator('#imageSize-value').textContent(), '0')
  await page.locator('#imageSize').press('ArrowLeft')
  await page.waitForFunction(() => document.querySelector('#paper img')?.style.width === '99%')
  assert.equal(await page.locator('#imageSize-value').textContent(), '-1')
  await page.locator('#imageSize').press('ArrowRight')
  await click('.theme.spring')
  await click('#fontSize')
  await page.locator('#fontSize').press('ArrowRight')
  await page.locator('#blockquotePadding').press('ArrowRight')
  assert.match(await page.innerHTML('#paper'), /padding:7px/)
  await page.locator('#unorderedListIndent').press('ArrowRight')
  assert.match(await page.innerHTML('#paper'), /padding-left:1.25em/)
  await page.locator('#indentSize').press('ArrowRight')
  await click('#indent')
  assert.match(await page.innerHTML('#paper'), /#409b72/)
  assert.match(await page.innerHTML('#paper'), /text-indent: 2.1em|text-indent:2.1em/)
  await page.locator('#imageSize').press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('#paper img')?.style.width === '101%')
  await click('#reset')
  await page.waitForFunction(() =>
    document.querySelector('#paper img')?.style.width === '100%' &&
    document.querySelector('#imageSize').value === '0')
  assert.doesNotMatch(await page.locator('.cm-content').innerText(), /md2wechat-size/)
  await click('#copy')
  await page.waitForFunction(() => window.copied?.['text/html'] && window.copied['text/plain'])
  const payload = await page.evaluate(() => window.copied)
  assert.match(payload['text/html'], /src="data:image\/jpeg;base64,/)
  assert.match(payload['text/html'], /<strong style="color:#409b72/)
  assert.doesNotMatch(payload['text/html'], /<script|class=/)
  assert.match(payload['text/plain'], /什么也不安排/)
  assert.match(payload['text/plain'], /写作图标速查/)
  assert.match(payload['text/plain'], /✅ 完成/)
  console.log('✓ 离线打开、可拖动分栏、排版控制和剪贴板双格式内容')

  const md = await download('导出 Markdown')
  const html = await download('导出 HTML')
  assert.match(md, /!\[落日下的湖畔营地\]\(data:image\/jpeg;base64,/)
  assert.ok(html.includes(payload['text/html']))
  await page.setInputFiles('#open-md', { name: '文章.md', mimeType: 'text/markdown', buffer: Buffer.from(md) })
  await page.waitForFunction(() => document.querySelector('#filename').textContent === '文章.md')
  await page.waitForFunction(() => document.querySelector('#paper img')?.naturalWidth > 0)
  assert.doesNotMatch(await page.innerText('.cm-content'), /base64/)
  await page.setInputFiles('#open-md', ['demo.md', '山野.jpg'].map(name =>
    fileURLToPath(new URL('../assets/' + name, import.meta.url))))
  await page.waitForFunction(() => document.querySelector('#filename').textContent === 'demo.md')
  await page.waitForFunction(() => document.querySelector('#paper img')?.naturalWidth > 0)
  await click('[data-device=desktop]')
  await click('[data-device=phone]')
  await click('#drafts')
  await option('新建文章')
  await replace(page, '# 露营清单\n\n带上行李\n\n[链接](https://example.org)')
  await page.waitForSelector('#paper h1')
  assert.match(await page.innerText('#paper'), /参考链接/)
  await click('#hideTitle')
  assert.equal(await page.locator('#paper h1').count(), 0)
  await click('#hideTitle')
  await click('#tool-Bold')
  await page.waitForSelector('#paper strong[style]')
  await click('#tool-Undo2')
  await page.waitForFunction(() => !document.querySelector('#paper strong[style]'))
  await page.setInputFiles('#open-img', fileURLToPath(new URL('../assets/山野.jpg', import.meta.url)))
  await page.waitForFunction(() => document.querySelector('#paper img')?.naturalWidth > 0)
  await click('.theme.grace')
  await page.waitForFunction(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('md2wechat-v1', 2)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const read = db.transaction('drafts').objectStore('drafts').get(localStorage.getItem('md2wechat:current'))
      read.onsuccess = () => { db.close(); resolve(read.result?.options.theme === 'grace') }
      read.onerror = () => { db.close(); reject(read.error) }
    }
  }))
  await page.reload()
  await page.waitForFunction(() => document.querySelector('#paper img')?.naturalWidth > 0)
  assert.equal(await page.textContent('#paper h1'), '露营清单')
  assert.equal(await page.getAttribute('.theme.grace', 'aria-pressed'), 'true')
  console.log('✓ HTML 与 Markdown 导出、重新导入、编辑、撤销、本地图片与草稿恢复')

  const other = await context.newPage()
  await other.goto(url)
  await other.waitForSelector('#paper h1')
  await replace(page, '# 保留原文')
  await replace(other, '# 第二窗口')
  await other.waitForFunction(() => document.querySelector('#filename')?.textContent.includes('副本'))
  await page.reload()
  await page.waitForSelector('#paper h1')
  await click('#drafts')
  await option('未命名文章.md')
  assert.equal(await page.textContent('#paper h1'), '保留原文')
  await click('#drafts')
  await option('副本')
  assert.equal(await page.textContent('#paper h1'), '第二窗口')
  console.log('✓ 同一草稿在多个标签页编辑时分别保留')

  await page.setViewportSize({ width: 390, height: 844 })
  await click('[data-pane=read]')
  assert.ok(await page.locator('#paper h1').isVisible())
  await click('nav.mobile-nav button[data-pane=style]')
  await click('#toggle-style')
  assert.equal(await page.locator('#style').isVisible(), false)
  await click('nav.mobile-nav button[data-pane=style]')
  assert.equal(await page.locator('#style').isVisible(), true)
  await click('.theme.red-white')
  await click('[data-pane=write]')
  assert.ok(await page.isVisible('.cm-content'))
  await click('#drafts')
  await page.locator('#menu [title="重命名"]').first().click()
  await page.fill('#dialog input', '新标题')
  await click('#dialog .primary')
  await page.waitForFunction(() => document.querySelector('#filename').textContent === '新标题.md')
  await click('#drafts')
  await page.locator('#menu [title="删除草稿"]').first().click()
  await click('#dialog .primary')
  await page.waitForFunction(() => document.querySelector('#filename').textContent !== '新标题.md')
  console.log('✓ 窄屏编辑、预览、调色、重命名与删除')

  await page.setViewportSize({ width: 1280, height: 800 })
  await replace(page, '# 间距测试\n\n前文\n\n1. 一\n2. 二\n\n中间\n\n- 甲\n- 乙\n\n后文')
  const spacing = {
    orderedListItemGap: 9, orderedListBefore: 3, orderedListAfter: 7,
    unorderedListItemGap: 11, unorderedListBefore: 5, unorderedListAfter: 13,
  }
  for (const [id, value] of Object.entries(spacing)) {
    await page.locator('#' + id).fill(String(value))
  }
  const gaps = await page.evaluate(() => {
    const section = document.querySelector('#paper > section')
    const [before, ordered, middle, unordered, after] = [...section.children].slice(1)
    const gap = (a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().bottom
    return [
      gap(before, ordered), gap(ordered.children[0], ordered.children[1]), gap(ordered, middle),
      gap(middle, unordered), gap(unordered.children[0], unordered.children[1]), gap(unordered, after),
    ]
  })
  assert.deepEqual(gaps, [3, 9, 7, 5, 11, 13])
  await page.waitForFunction(expected => new Promise((resolve, reject) => {
    const request = indexedDB.open('md2wechat-v1', 2)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const read = db.transaction('drafts').objectStore('drafts').get(localStorage.getItem('md2wechat:current'))
      read.onsuccess = () => {
        db.close()
        resolve(Object.entries(expected).every(([key, value]) => read.result?.options[key] === value))
      }
      read.onerror = () => { db.close(); reject(read.error) }
    }
  }), spacing)
  await page.reload()
  await page.waitForSelector('#paper ol')
  for (const [id, value] of Object.entries(spacing)) {
    assert.equal(await page.locator('#' + id).inputValue(), String(value))
  }
  await click('#reset')
  for (const [id, value] of Object.entries(layoutDefaults)) {
    assert.equal(await page.locator('#' + id).inputValue(), String(value))
  }
  console.log('✓ 列表间距实际布局、保存恢复与重置')
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
