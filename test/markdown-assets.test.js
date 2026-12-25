import test from 'node:test'
import assert from 'node:assert/strict'
import { compile } from '../src/compiler.js'
import { packImages, resetImageSizes, resizeSelectedImage, selectedImageSize, unpackImages } from '../src/markdown-assets.js'

const jpg = 'data:image/jpeg;base64,AAA='
const png = 'data:image/png;base64,QQ=='
const assets = { '山野.jpg': jpg, '河流.png': png }

function roundTrip(source, expected) {
  const packed = packImages(source, assets)
  assert.equal(packed, expected)
  const imported = unpackImages(packed)
  assert.equal(packImages(imported.text, imported.assets), packed)
  const original = compile(source, { assets })
  assert.deepEqual(compile(packed), original)
  assert.deepEqual(compile(imported.text, { assets: imported.assets }), original)
  return imported
}

test('导出图片保留尖括号、标题、编码路径与原换行符', () => {
  const input = '![**远山**](<./山野.jpg> "图 1")\r\n\r\n![水\\]面](\n  ' + encodeURIComponent('河流.png') + '\n)'
  const expected = '![**远山**](<' + jpg + '> "图 1")\r\n\r\n![水\\]面](\n  ' + png + '\n)'
  roundTrip(input, expected)
})

test('只替换图片引用的首个定义，支持前置、折叠、简写及多行引用', () => {
  const source = [
    '[Lake View]: <山野.jpg> "山"', '',
    '![湖边][lake  VIEW] ![河流][] ![小河] [文字][普通]', '',
    '[河流]:', '  河流.png', '[小河]: 河流.png', '[普通]: 河流.png', '[lake view]: 河流.png',
  ].join('\n')
  const expected = source.replace('山野.jpg', jpg).replace('  河流.png', '  ' + png).replace('[小河]: 河流.png', '[小河]: ' + png)
  const imported = roundTrip(source, expected)
  assert.equal(Object.keys(imported.assets).length, 2)
})

test('导入导出均保留行内代码、围栏代码、缩进代码、转义与非图片链接', () => {
  const image = '![插图](山野.jpg)'
  const example = image + ' ![示意](<' + png + '>)'
  const source = [
    image, '`' + example + '`', '~~~md\n' + example + '\n~~~', '    ' + example,
    '\\' + image, '[链接](山野.jpg)', '[链接](<' + png + '>)', '![网络图片](https://example.org/photo.jpg)',
  ].join('\n\n')
  const imported = roundTrip(source, source.replace('山野.jpg', jpg))
  assert.equal(imported.text, source.replace('山野.jpg', '图片.jpeg'))
  assert.deepEqual(Object.values(imported.assets), [jpg])
})

test('生成短文件名时避开原文中的同名路径，不为重复图片另存副本', () => {
  const source = '![本地](./图片.png) ![旧](图片-2.png) ![一](' + png + ') ![二](' + png + ')'
  const imported = unpackImages(source)
  assert.deepEqual(Object.keys(imported.assets), ['图片-3.png'])
  assert.equal(imported.text, source.replaceAll(png, '图片-3.png'))
  assert.equal(packImages(imported.text, imported.assets), source)
})

test('脚注开头的图片不与普通链接定义混淆', () => {
  const input = '图示[^图] 示例[^例]\n\n[^图]: ![地图](山野.jpg)\n\n[^例]: `![代码](河流.png)`'
  roundTrip(input, input.replace('山野.jpg', jpg))
})

test('仅选中整条内联图片命令时可调整大小，并保留现有图注', () => {
  const command = '![远山](<山 野.jpg> "清晨")'
  const source = `前文\n\n${command}\n\n![另一张](河流.png)`
  const from = source.indexOf(command)
  const to = from + command.length
  assert.equal(selectedImageSize(source, from, to), 0)
  assert.equal(selectedImageSize(source, from + 1, to), null)
  assert.equal(selectedImageSize(source, source.lastIndexOf('![另一张]'), source.length), 0)

  const resized = resizeSelectedImage(source, from, to, 25)
  assert.equal(resized.markdown, source.replace('"清晨"', '"清晨 md2wechat-size=+25%"'))
  assert.equal(selectedImageSize(resized.markdown, resized.from, resized.to), 25)
  const reset = resizeSelectedImage(resized.markdown, resized.from, resized.to, 0)
  assert.equal(reset.markdown, source)
  assert.equal(resizeSelectedImage(source, from, to, 101), null)
})

test('图片没有标题时保存尺寸标记，引用式图片与代码不提供尺寸控制', () => {
  const command = '![海](ocean.png)'
  const source = `${command}\n\n![参考][ocean]\n\n[ocean]: ocean.png\n\n\`![代码](code.png)\``
  const update = resizeSelectedImage(source, 0, command.length, -40)
  assert.equal(update.markdown, '![海](ocean.png "md2wechat-size=-40%")' + source.slice(command.length))
  assert.equal(selectedImageSize(update.markdown, update.from, update.to), -40)
  const reset = resizeSelectedImage(update.markdown, update.from, update.to, 0)
  assert.equal(reset.markdown, source)

  const referenceFrom = source.indexOf('![参考]')
  assert.equal(selectedImageSize(source, referenceFrom, referenceFrom + '![参考][ocean]'.length), null)
  const codeFrom = source.indexOf('![代码]')
  assert.equal(selectedImageSize(source, codeFrom, codeFrom + '![代码](code.png)'.length), null)
})

test('重置所有图片尺寸时保留普通图注并忽略代码中的示例', () => {
  const source = [
    '![一](one.png "说明 md2wechat-size=+30%")',
    '![二](two.png "md2wechat-size=-40%")',
    '![三](three.png "保持图注")',
    '[^脚注]: ![脚注图片](note.png "注释 md2wechat-size=+20%")',
    '`![代码](code.png "md2wechat-size=+50%")`',
  ].join('\n\n')
  const reset = resetImageSizes(source)
  assert.equal(reset.changes.length, 3)
  assert.equal(reset.markdown, [
    '![一](one.png "说明")',
    '![二](two.png)',
    '![三](three.png "保持图注")',
    '[^脚注]: ![脚注图片](note.png "注释")',
    '`![代码](code.png "md2wechat-size=+50%")`',
  ].join('\n\n'))
  assert.deepEqual(resetImageSizes(reset.markdown), { markdown: reset.markdown, changes: [] })
})
