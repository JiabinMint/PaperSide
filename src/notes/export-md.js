function sanitizeStem(name = '') {
  const base = String(name).replace(/\.pdf$/i, '')
  const cleaned = base
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/[\u0000-\u001f]/g, '')
    .trim()
    .replace(/[. ]+$/g, '')
  return cleaned || 'notes'
}

export function exportMarkdown({ name, pages = [], nodes = [], nearest }) {
  const stem = sanitizeStem(name)
  const assetDir = encodeURIComponent(stem).replace(/\(/g, '%28').replace(/\)/g, '%29') + '.assets'
  const byPage = new Map()
  for (const n of nodes) {
    const p = pages.length && typeof nearest === 'function' ? nearest(n.y + (n.h || 0) / 2) + 1 : 1
    if (!byPage.has(p)) byPage.set(p, [])
    byPage.get(p).push(n)
  }

  const lines = ['# ' + stem, '']
  const assets = []
  const pageNumbers = Array.from(byPage.keys()).sort((a, b) => a - b)

  for (const p of pageNumbers) {
    const list = byPage
      .get(p)
      .slice()
      .sort((a, b) => a.y - b.y || a.x - b.x)
    const sectionLines = []
    let imgIndex = 0
    for (const n of list) {
      if (n.type === 'note') {
        const text = String(n.text || '').trim()
        if (text) sectionLines.push(text, '')
      } else if (n.type === 'image' && typeof n.src === 'string') {
        const m = /^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/s.exec(n.src)
        if (!m) continue
        imgIndex++
        let ext = m[1].toLowerCase()
        if (ext === 'jpeg') ext = 'jpg'
        else if (ext === 'svg+xml') ext = 'svg'
        const file = 'p' + String(p).padStart(2, '0') + '-' + imgIndex + '.' + ext
        assets.push({ file, data: m[2] })
        sectionLines.push('![图](' + assetDir + '/' + file + ')', '')
      }
    }
    if (sectionLines.length) {
      lines.push('## 第 ' + p + ' 页', '', ...sectionLines)
    }
  }

  return {
    name: stem + '.md',
    markdown: lines.join('\n').trimEnd() + '\n',
    assets,
  }
}
