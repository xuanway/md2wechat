import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile, themes } from '../src/compiler.js'

test('正文样式内联，纯文本保留中文、换行和标点', () => {
  const source = '# 向山里去\n\n一场 **大雨**\n换来 *微风* 和 ~~雾气~~。\n\n> 雨后。'
  const { html, text, warnings } = compile(source)
  assert.match(html, /^<section style="[^"]*font-size:16px/)
  assert.match(html, /<h1 style="[^"]*font-size:24px/)
  assert.match(html, /<strong style="[^"]*#409b72[^"]*">大雨<\/strong>/)
  assert.match(html, /<blockquote style=/)
  assert.doesNotMatch(html, /class=|<style|<link/)
  assert.equal(text, '向山里去\n\n一场 大雨\n换来 微风 和 雾气。\n\n雨后。')
  assert.deepEqual(warnings, [])
  assert.equal(compile('').text, '')
})

test('主题控制标题与引文形状，主题色可单独覆盖', () => {
  const source = '## 清晨\n\n> 风轻。'
  assert.deepEqual(themes.map(t => t.id), ['spring', 'red-white', 'grace'])
  assert.deepEqual(themes.map(t => t.name), ['新叶初晴', '朱砂映雪', '轻云雅序'])
  assert.equal(new Set(themes.map(t => t.name)).size, themes.length)
  const fragments = themes.map(({ id, accent }) => {
    assert.ok(compile(source, { theme: id }).html.includes(accent))
    return compile(source, { theme: id, accent: '#080808' }).html
  })
  assert.equal(new Set(fragments).size, themes.length)
  for (const html of fragments) assert.match(html, /#080808/)
})

test('字体选择使用固定字体栈并应用于整篇文章', () => {
  const { html, text } = compile('## 中文标题\n\n中文 ABC，English!', {
    chineseFont: 'fangsong', englishFont: 'times',
  })
  assert.match(html, /^<section style="font-family:'Times New Roman',Times,serif;/)
  assert.match(html, /<span style="font-family:FangSong,STFangsong,仿宋,serif">中文<\/span> ABC/)
  assert.equal(text, '中文标题\n\n中文 ABC，English!')

  const legacy = compile('中文 ABC', { font: 'serif' }).html
  assert.match(legacy, /^<section style="font-family:Georgia,'Times New Roman',Times,serif;/)
  assert.match(legacy, /font-family:Songti SC,STSong,SimSun,serif/)
})

test('只隐藏开篇主标题，字号、间距、字体和首行缩进在正文生效', () => {
  const options = {
    hideTitle: true, fontSize: 18, font: 'serif', lineHeight: 2.1,
    letterSpacing: 1, paragraphGap: 20, indent: true,
  }
  const { html, text } = compile('# 隐藏\n\n文字\n\n# 保留', options)
  assert.doesNotMatch(html, /隐藏/)
  assert.equal(text, '文字\n\n保留')
  assert.match(html, /Songti SC/)
  assert.match(html, /font-size:18px;line-height:2.1;letter-spacing:1px/)
  assert.match(html, /margin:0 0 20px;text-indent:2em/)
  assert.equal(compile('## 一\n\n# 二', options).text, '一\n\n二')
  assert.equal(compile('# 标题[^1]\n\n正文\n\n[^1]: 题注', options).text, '正文')
})

test('列表保留起始编号和层级，表格保留对齐', () => {
  const source = '3. 松\n4. 竹\n   - 紫竹\n\n| 行程 | 时间 |\n| :--- | ---: |\n| 徒步 | 2 小时 |'
  const { html, text } = compile(source)
  assert.match(html, /<ol start="3"/)
  assert.match(html, /<ul /)
  assert.match(html, /<table [^>]*>.*<td style="[^"]*text-align:right;[^"]*">2 小时/)
  assert.equal(text, '3. 松\n4. 竹\n  • 紫竹\n\n行程\t时间\n徒步\t2 小时')
})

test('引用内边距、有序与无序列表缩进及首行缩进可分别调整', () => {
  const source = '> 引用\n\n1. 有序\n\n- 无序\n\n正文'
  const { html } = compile(source, {
    blockquotePadding: 9, orderedListIndent: 2.4,
    unorderedListIndent: 1.1, indent: true, indentSize: 1.3,
  })
  assert.match(html, /<blockquote style="margin:18px 0;padding:9px;/)
  assert.match(html, /<ol start="1" style="margin:6px 0 6px;padding-left:2.4em">/)
  assert.match(html, /<ul style="margin:6px 0 6px;padding-left:1.1em">/)
  assert.match(html, /text-indent:1.3em/)
})

test('列表默认值与独立的项目、前后间距适用于嵌套列表', () => {
  const source = '前文\n\n1. 一\n2. 二\n   - 甲\n   - 乙\n\n后文'
  const defaults = compile(source).html
  assert.match(defaults, /<ol start="1" style="margin:6px 0 6px;padding-left:1.2em">/)
  assert.match(defaults, /<li style="margin:6px 0 0;padding-left:2px">二/)
  assert.match(defaults, /<ul style="margin:6px 0 6px;padding-left:1.2em">/)
  assert.match(defaults, /<li style="margin:3px 0 0;padding-left:2px">乙/)
  assert.match(compile('> 引用').html, /padding:6px/)

  const { html, text } = compile(source, {
    orderedListItemGap: 0, orderedListBefore: 3, orderedListAfter: 7,
    unorderedListItemGap: 11, unorderedListBefore: 12, unorderedListAfter: 13,
  })
  assert.match(html, /<p style="margin:0 0 0px;">前文<\/p><ol start="1" style="margin:3px 0 7px;/)
  assert.match(html, /<li style="margin:0px 0 0;padding-left:2px">二/)
  assert.match(html, /<ul style="margin:12px 0 13px;padding-left:1.2em">/)
  assert.match(html, /<li style="margin:11px 0 0;padding-left:2px">乙/)
  assert.equal(text, '前文\n\n1. 一\n2. 二\n  • 甲\n  • 乙\n\n后文')

  const bounded = compile('- 一\n- 二', {
    unorderedListItemGap: 99, unorderedListBefore: -1, unorderedListAfter: Infinity,
  }).html
  assert.match(bounded, /margin:0px 0 6px;padding-left:1.2em/)
  assert.match(bounded, /<li style="margin:32px 0 0;/)
})

test('微信链接可点击，外链去重并与作者脚注分开编号', () => {
  const external = 'https://mp.weixin.qq.com.example.org/?a=1&b=2'
  const source = `[微信](https://mp.weixin.qq.com/s/abc) [一](${external}) [二](${external})[^n]\n\n[^n]: 附注内容`
  const { html, text } = compile(source)
  assert.match(html, /<a href="https:\/\/mp.weixin.qq.com\/s\/abc"/)
  assert.equal(html.match(/<a /g).length, 1)
  assert.match(html, /a=1&amp;b=2/)
  assert.equal(text, `微信 一[1] 二[1][注1]\n\n[注1] 附注内容\n\n参考链接\n[1] ${external}`)
  const direct = compile(source, { linkFootnotes: false })
  assert.equal(direct.html.match(/<a /g).length, 3)
  assert.doesNotMatch(direct.text, /参考链接/)
  assert.doesNotMatch(compile('下一篇').html, /参考链接/)
})

test('中文、带空格和 URL 编码的图片路径均可查找，只有显式标题才显示图注', () => {
  const assets = { '云 海.jpg': 'data:image/jpeg;base64,YWJj' }
  const source = '![山峰](<./云 海.jpg>)\n\n![晨雾](%E4%BA%91%20%E6%B5%B7.jpg "图一 & 晨雾")'
  const { html, warnings } = compile(source, { assets, indent: true })
  assert.deepEqual(warnings, [])
  assert.equal(html.match(/src="data:image\/jpeg;base64,YWJj"/g).length, 2)
  assert.match(html, /alt="山峰"><\/p>/)
  assert.match(html, />图一 &amp; 晨雾<\/span>/)
  assert.doesNotMatch(html, /text-indent/)
  assert.match(compile('![海](https://example.org/ocean.jpg)').html, /src="https:\/\/example.org\/ocean.jpg"/)
})

test('图片尺寸元数据按比例调整宽度，同时保留图注并限制最大尺寸', () => {
  const source = '![海](https://example.org/ocean.jpg "海边 md2wechat-size=-25%")'
  const smaller = compile(source)
  assert.match(smaller.html, /width:75%;max-width:100%/)
  assert.match(smaller.html, />海边<\/span>/)
  assert.doesNotMatch(smaller.html, /md2wechat-size/)
  assert.match(compile('![海](https://example.org/ocean.jpg "md2wechat-size=+25%")').html, /width:125%;max-width:none/)
  assert.match(compile('![海](https://example.org/ocean.jpg "md2wechat-size=+250%")').html, /width:200%;max-width:none/)
  assert.match(compile('![海](https://example.org/ocean.jpg)').html, /width:100%;max-width:100%/)
})

test('缺失、无效或继承的图片资源只输出提示，不生成失效图片', () => {
  const assets = Object.create({ '1.png': 'https://example.org/hidden.png' })
  assets['2.png'] = 'data:image/svg+xml;base64,PHN2Zy8+'
  const { html, warnings } = compile('![继承](1.png) ![矢量](2.png) ![本地](3.png)', { assets })
  assert.equal(warnings.length, 3)
  assert.doesNotMatch(html, /<img/)
  assert.match(html, /\[图片：本地\]/)
})

test('高亮不依赖外部 CSS，内嵌语言与未知语言均转义', () => {
  const source = '~~~html\n<script>const a = 3</script>\n~~~\n\n~~~other\n<b>文本</b>\n~~~'
  const { html, text } = compile(source)
  assert.doesNotMatch(html, /<script>|<b>|class=/)
  assert.match(html, /<span style="color:#[\da-f]+">const<\/span>/)
  assert.match(html, /&lt;b&gt;文本&lt;\/b&gt;/)
  assert.equal(text, '<script>const a = 3</script>\n\n<b>文本</b>')
  assert.equal(compile('~~~\n    a\n\n\n  b\n~~~').text, '    a\n\n\n  b')
})

test('Markdown、链接、图片和排版参数都不能注入脚本或任意样式', () => {
  const source = [
    '# <script>alert(1)</script>',
    '[链接](javascript:alert(1)) [非法](file:///private) [数据](data:text/html,hello)',
    '![图片](x) ![" onerror="x](https://example.org/a.jpg "文字 <img>")',
    '**正文**',
  ].join('\n\n')
  const { html } = compile(source, {
    linkFootnotes: false, font: 'serif;color:red', theme: '__proto__',
    accent: '#000000;background:url(attack)', fontSize: '12px;color:red', lineHeight: Infinity,
    assets: { x: 'data:image/jpeg;base64,YWJj" onerror="alert()' },
  })
  assert.doesNotMatch(html, /<script|href=| onerror="|color:red|url\(attack\)|Infinity/i)
  assert.equal(html.match(/<img /g).length, 1)
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /color:#409b72/)
})
