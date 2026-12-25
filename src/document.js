/** html 必须来自 compile()，这里只对文档标题进行转义。 */
export function toDocument(html, title = '公众号文章') {
  const safeTitle = String(title).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src https: http: data:; base-uri 'none'; form-action 'none'">
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#fff">
<main style="max-width:680px;margin:0 auto">${html}</main>
</body>
</html>
`
}
