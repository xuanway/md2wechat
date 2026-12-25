// Saving the source and its images in a single transaction keeps each draft portable.
export const defaults = {
  theme: 'spring', accent: '#409b72', chineseFont: 'sans', englishFont: 'sans',
  fontSize: 16, lineHeight: 1.8,
  letterSpacing: 0.5, paragraphGap: 16, blockquotePadding: 6,
  orderedListIndent: 1.2, orderedListItemGap: 6, orderedListBefore: 6, orderedListAfter: 6,
  unorderedListIndent: 1.2, unorderedListItemGap: 3, unorderedListBefore: 6, unorderedListAfter: 6,
  indentSize: 2,
  linkFootnotes: true, indent: false, hideTitle: false,
}

export function draft(name, source = '', assets = {}) {
  return {
    id: crypto.randomUUID(), name, source, assets, options: { ...defaults }, modified: Date.now(),
  }
}

export function storage() {
  let db
  const persistedImages = new WeakSet()

  // Transactions on the same stores are serialized across tabs. Compare the
  // on-disk revision before writing so an older editor never replaces newer work.
  function transact(doc, deleting) {
    const { assets, ...snapshot } = doc
    snapshot.options = { ...doc.options }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['drafts', 'images'], 'readwrite')
      const drafts = tx.objectStore('drafts')
      const images = tx.objectStore('images')
      const check = drafts.get(snapshot.id)
      let conflict = false
      check.onsuccess = () => {
        const previous = check.result
        if (snapshot.id !== doc.id || previous?.revision !== doc.revision) {
          conflict = true
          return
        }
        if (deleting) {
          drafts.delete(snapshot.id)
          images.delete(snapshot.id)
          return
        }
        snapshot.revision = crypto.randomUUID()
        drafts.put(snapshot)
        if (!persistedImages.has(assets)) images.put(assets, snapshot.id)
      }
      tx.oncomplete = () => {
        if (!conflict && !deleting) {
          doc.revision = snapshot.revision
          persistedImages.add(assets)
        }
        resolve(!conflict)
      }
      tx.onabort = () => reject(tx.error)
    })
  }
  return {
    async open() {
      db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('md2wechat-v1', 2)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'id' })
          db.createObjectStore('images')
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      db.onversionchange = () => db.close()
      return new Promise((resolve, reject) => {
        const tx = db.transaction(['drafts', 'images'])
        const request = tx.objectStore('drafts').getAll()
        request.onsuccess = () => {
          for (const doc of request.result) {
            const data = tx.objectStore('images').get(doc.id)
            data.onsuccess = () => {
              if (data.result) {
                doc.assets = data.result
                persistedImages.add(doc.assets)
              }
            }
          }
        }
        tx.oncomplete = () => resolve(request.result)
        tx.onabort = () => reject(tx.error)
      })
    },
    save: doc => transact(doc, false),
    remove: doc => transact(doc, true),
  }
}

export function readImage(file) {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error('请选择 PNG、JPEG、GIF 或 WebP 图片')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(new Error('无法读取这张图片'))
    reader.readAsDataURL(file)
  })
}

export function assetName(name, assets) {
  const base = name.replace(/[^\p{L}\p{N}._-]/gu, '_') || '图片'
  if (!Object.hasOwn(assets, base)) return base
  const dot = base.lastIndexOf('.')
  const stem = dot > 0 ? base.slice(0, dot) : base
  const ext = dot > 0 ? base.slice(dot) : ''
  let n = 2
  while (Object.hasOwn(assets, stem + '-' + n + ext)) n++
  return stem + '-' + n + ext
}
