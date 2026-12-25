// Preserve both MIME flavors. The fallback works on browsers without ClipboardItem.
export async function copyArticle({ html, text }) {
  if (navigator.clipboard?.write && window.ClipboardItem) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      })])
      return true
    } catch { /* Try a user-gesture copy event for older browsers or denied permissions. */ }
  }
  let wrote = false
  function onCopy(event) {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/html', html)
    event.clipboardData.setData('text/plain', text)
    event.preventDefault()
    wrote = true
  }
  document.addEventListener('copy', onCopy, true)
  try { return document.execCommand('copy') && wrote }
  catch { return false }
  finally { document.removeEventListener('copy', onCopy, true) }
}

export function download(text, name, type) {
  const a = document.createElement('a')
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.href = URL.createObjectURL(new Blob([text], { type: type + ';charset=utf-8' }))
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export function downloadBlob(blob, name) {
  const a = document.createElement('a')
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
