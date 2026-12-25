import { PDFDocument, degrees } from 'pdf-lib'
let mathCss
export async function exportFile(
  board,
  { elem, px, el, noteCss, shape, busy, tick, source, nodes, pages, nearest, raster, send, key, error },
) {
  async function snapshot(n, k) {
    if (n.type === 'image') {
      let img = new Image()
      img.src = n.src
      await img.decode()
      return img
    }
    let content
    if (n.type === 'note') {
      const c = elem(n).firstChild.cloneNode(true)
      c.style.fontFamily = n.font
      c.style.fontSize = px(n.size)
      c.style.color = n.color
      c.style.width = px(n.w)
      let css = noteCss
      if (c.querySelector('.katex')) {
        if (!mathCss) mathCss = await (await fetch('math.css')).text()
        css += mathCss
      }
      let style = el('style', '', css)
      c.prepend(style)
      content =
        '<foreignObject width="100%" height="100%">' +
        new XMLSerializer().serializeToString(c) +
        '</foreignObject>'
    } else content = shape(n).innerHTML
    let svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      Math.ceil(n.w * k) +
      '" height="' +
      Math.ceil(n.h * k) +
      '" viewBox="0 0 ' +
      n.w +
      ' ' +
      n.h +
      '" preserveAspectRatio="none">' +
      content +
      '</svg>'
    let img = new Image()
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
    await img.decode()
    return img
  }
  async function overlay(pdf, group, box) {
    const k = Math.min(2.75, Math.sqrt(16000000 / (box.w * box.h)), 12000 / Math.max(box.w, box.h))
    const c = el('canvas')
    c.width = Math.ceil(box.w * k)
    c.height = Math.ceil(box.h * k)
    const ctx = c.getContext('2d')
    ctx.scale(c.width / box.w, c.height / box.h)
    for (let n of group) {
      let img = await snapshot(n, k)
      ctx.drawImage(img, n.x - box.x, n.y - box.y, n.w, n.h)
    }
    const bytes = await (await new Promise((r) => c.toBlob(r))).arrayBuffer()
    c.width = 1
    c.height = 1
    return pdf.embedPng(bytes)
  }
  function bounds(list, pad = 12) {
    let x = Math.floor(Math.min(...list.map((n) => n.x))) - pad,
      y = Math.floor(Math.min(...list.map((n) => n.y))) - pad
    return {
      x,
      y,
      w: Math.ceil(Math.max(...list.map((n) => n.x + n.w))) + pad - x,
      h: Math.ceil(Math.max(...list.map((n) => n.y + n.h))) + pad - y,
    }
  }
  busy('准备导出…')
  try {
    await document.fonts.ready
    await tick()
    const pdf = board
      ? await PDFDocument.create()
      : await PDFDocument.load(source.slice(), { updateMetadata: false })
    if (board) {
      let box = bounds([...pages, ...nodes]),
        s = Math.min(1, 14000 / Math.max(box.w, box.h)),
        out = pdf.addPage([box.w * s, box.h * s])
      const draw = (image, n) =>
        out.drawImage(image, {
          x: (n.x - box.x) * s,
          y: (box.y + box.h - n.y - n.h) * s,
          width: n.w * s,
          height: n.h * s,
        })
      for (let p of pages) {
        busy('正在合成第 ' + (p.index + 1) + ' / ' + pages.length + ' 页…')
        let c = await raster(p.page, 2)
        draw(await pdf.embedJpg(c.toDataURL('image/jpeg', 0.95)), p)
        c.width = 1
      }
      for (let n of nodes) {
        let b = bounds([n], 1)
        draw(await overlay(pdf, [n], b), b)
      }
    } else {
      const group = pages.map(() => [])
      for (const n of nodes) group[nearest(n.y + n.h / 2)].push(n)
      for (let p of pages) {
        let marks = group[p.index]
        if (!marks.length) continue
        busy('正在扩展第 ' + (p.index + 1) + ' / ' + pages.length + ' 页…')
        await tick()
        let page = pdf.getPage(p.index),
          b = bounds([p, ...marks], 18)
        let { x, y, w, h } = b,
          unit = p.page.userUnit || 1
        if (Math.max(w, h) / unit > 14400)
          throw Error('第 ' + (p.index + 1) + ' 页的笔记超出常规 PDF 尺寸，请移近页面或选择整幅画布。')
        // Convert both corners plus the lower-left anchor to account for /Rotate and CropBox.
        const pt = (a, t) => p.vp.convertToPdfPoint(a, t - p.y)
        let [u, v] = pt(x, y),
          [u2, v2] = pt(x + w, y + h),
          [ax, ay] = pt(x, y + h)
        let size = [Math.min(u, u2), Math.min(v, v2), Math.abs(u2 - u), Math.abs(v2 - v)]
        page.setMediaBox(...size)
        page.setCropBox(...size)
        page.drawImage(await overlay(pdf, marks, b), {
          x: ax,
          y: ay,
          width: w / unit,
          height: h / unit,
          rotate: degrees(p.vp.rotation),
        })
      }
    }
    busy('正在生成 PDF…')
    const bytes = await pdf.save(),
      reader = new FileReader()
    reader.onload = () => send('export', { key, data: reader.result.split(',')[1] })
    reader.onerror = () => error(new Error('文件编码失败'))
    reader.readAsDataURL(new Blob([bytes]))
  } catch (e) {
    error(new Error('导出失败。' + e.message + ' 可尝试整幅画布模式。'))
  }
}
