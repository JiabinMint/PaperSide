import { ChevronLeft, ChevronRight, Minus, Plus, X, Scan, Columns2, GripVertical } from 'lucide'
import { prefs } from './settings.js'
import { wheelScale } from './wheel.js'
export function makeSplit({ el, btn, root, tabs, active, choose, resizeLeft, notify, pdfjs }) {
  const rail = el('section', 'referencePane'),
    handle = el('div', 'splitHandle'),
    bar = el('div', 'referenceBar'),
    list = el('div', 'referenceList')
  const picker = el('select'),
    input = el('input'),
    count = el('span'),
    scale = btn(Scan, '右侧适合宽度', () => resize(1))
  const toggle = btn(
    Columns2,
    '双视图 (Ctrl+Shift+D)',
    () => (rail.hidden ? choose(active()) : close()),
    '双视图',
  )
  toggle.id = 'dualView'
  picker.id = 'rightPaper'
  picker.title = '选择右侧论文'
  input.id = 'rightPage'
  input.title = '右侧页码'
  input.inputMode = 'numeric'
  handle.setAttribute('role', 'separator')
  handle.tabIndex = 0
  handle.title = '拖动调整左右宽度，双击平分'
  handle.append(btn(GripVertical, '调整分栏宽度', () => {}))
  rail.hidden = handle.hidden = true
  const pages = el('div', 'rightPages')
  list.append(pages)
  list.tabIndex = 0
  rail.append(bar, list)
  root.append(rail, handle)
  let tab = null,
    ratio = prefs.split,
    zoom = 1,
    factor = 1,
    rows = [],
    current = 0,
    frame,
    timer,
    pointer
  const live = new Set()
  function refresh() {
    if (!tab) return
    picker.replaceChildren()
    for (const [id, t] of tabs) picker.add(new Option(t.name, id))
    picker.value = tab.key
  }
  picker.onchange = () => choose(picker.value)
  function goto(index) {
    current = Math.max(0, Math.min(rows.length - 1, index))
    list.scrollTop = rows[current].top
    render()
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      const index = (parseInt(input.value) || 1) - 1
      input.blur()
      goto(index)
    }
  }
  input.onblur = () => (input.value = current + 1)
  bar.append(
    picker,
    btn(ChevronLeft, '右侧上一页', () => goto(current - 1)),
    input,
    count,
    btn(ChevronRight, '右侧下一页', () => goto(current + 1)),
    btn(Minus, '右侧缩小', () => resize(zoom / 1.16)),
    scale,
    btn(Plus, '右侧放大', () => resize(zoom * 1.16)),
    btn(X, '关闭双视图', close),
  )
  function dispose(r) {
    live.delete(r)
    r.token++
    r.task?.cancel()
    r.text?.cancel()
    r.task = r.text = null
    r.el.replaceChildren()
    r.density = 0
  }
  async function paint(r, density) {
    const token = ++r.token
    const page = r.p.page,
      canvas = el('canvas')
    const viewport = page.getViewport({ scale: density })
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    try {
      const task = page.render({ canvasContext: canvas.getContext('2d'), viewport })
      r.task = task
      await task.promise
      if (token !== r.token) return
      const layer = el('div', 'textLayer')
      layer.style.transform = 'scale(' + factor + ')'
      r.el.replaceChildren(canvas, layer)
      r.density = density
      const tl = new pdfjs.TextLayer({
        container: layer,
        viewport: r.p.vp,
        textContentSource: page.streamTextContent(),
      })
      r.text = tl
      await tl.render()
    } catch (e) {
      if (token === r.token && e.name !== 'RenderingCancelledException') console.warn(e)
    } finally {
      if (token === r.token) {
        r.task = null
        r.text = null
      }
    }
  }
  function locate(y) {
    let lo = 0,
      hi = rows.length - 1
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1
      if (rows[m].top <= y) lo = m
      else hi = m - 1
    }
    return lo
  }
  function render(refine = false) {
    if (!tab) return
    const y = list.scrollTop,
      h = list.clientHeight
    current = locate(y + Math.min(100, h * 0.22))
    if (document.activeElement !== input) input.value = current + 1
    const a = locate(y - 160),
      b = locate(y + h + 160)
    for (const r of live) if (r.i < a || r.i > b) dispose(r)
    for (let i = a; i <= b; i++) {
      const r = rows[i],
        density = Math.min(
          Math.sqrt(7e6 / (r.p.w * r.p.h)),
          factor * devicePixelRatio * (prefs.quality === 'eco' ? 1 : 1.4),
          4,
        )
      live.add(r)
      if (!r.task && (!r.density || (refine && Math.abs(Math.log(density / r.density)) > 0.12)))
        paint(r, density)
    }
  }
  function queue() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        render()
      })
    clearTimeout(timer)
    timer = setTimeout(() => render(true), 180)
  }
  function resize(value = zoom, anchorY = list.clientHeight / 2, anchorX = list.clientWidth / 2) {
    if (!tab) return
    const old = factor,
      index = locate(list.scrollTop + anchorY)
    const offset = (list.scrollTop + anchorY - rows[index].top) / old
    const left = (list.scrollLeft + anchorX - pages.clientWidth / 2) / old
    zoom = Math.max(0.45, Math.min(4, value))
    factor = Math.max(0.08, ((list.clientWidth - 44) / tab.maxWidth) * zoom)
    let top = 16
    pages.style.width = Math.max(list.clientWidth, Math.ceil(tab.maxWidth * factor + 40)) + 'px'
    for (const r of rows) {
      r.top = top
      Object.assign(r.el.style, {
        width: r.p.w * factor + 'px',
        height: r.p.h * factor + 'px',
        top: top + 'px',
      })
      top += r.p.h * factor + 16
    }
    for (const r of live) {
      const layer = r.el.querySelector('.textLayer')
      if (layer) layer.style.transform = 'scale(' + factor + ')'
    }
    pages.style.height = top + 50 + 'px'
    list.scrollTop = rows[index].top + offset * factor - anchorY
    list.scrollLeft = pages.clientWidth / 2 + left * factor - anchorX
    scale.textContent = Math.round(factor * 100) + '%'
    queue()
  }
  function divide(value) {
    const min = Math.min(46, (320 / innerWidth) * 100)
    ratio = Math.min(100 - min, Math.max(min, value))
    root.style.setProperty('--divide', ratio + '%')
    handle.setAttribute('aria-valuenow', Math.round(ratio))
    resizeLeft(true)
    resize()
  }
  handle.onpointerdown = (e) => {
    e.preventDefault()
    handle.setPointerCapture(e.pointerId)
    pointer = e.pointerId
  }
  let dragFrame = 0
  handle.onpointermove = (e) => {
    if (e.pointerId !== pointer) return
    cancelAnimationFrame(dragFrame)
    dragFrame = requestAnimationFrame(() => divide((e.clientX * 100) / innerWidth))
  }
  handle.onlostpointercapture = () => (pointer = null)
  handle.ondblclick = () => divide(50)
  handle.onkeydown = (e) => {
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      e.preventDefault()
      divide(ratio + (e.key === 'ArrowRight' ? 3 : -3))
    }
  }
  list.onscroll = queue
  list.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      const rect = list.getBoundingClientRect()
      resize(zoom * wheelScale(e), e.clientY - rect.top, e.clientX - rect.left)
    },
    { passive: false },
  )
  rail.onkeydown = (e) => {
    if (e.ctrlKey || e.altKey || e.target.matches('input,select')) return
    if (e.key === 'PageDown' || e.key === 'PageUp') {
      e.preventDefault()
      goto(current + (e.key === 'PageDown' ? 1 : -1))
    }
    e.stopPropagation()
  }
  function reset() {
    cancelAnimationFrame(dragFrame)
    cancelAnimationFrame(frame)
    frame = 0
    clearTimeout(timer)
    for (const r of live) dispose(r)
    pages.replaceChildren()
    rows = []
  }
  function show(t, index) {
    const first = !tab
    reset()
    tab = t
    zoom = 1
    factor = 1
    rail.hidden = handle.hidden = false
    toggle.classList.add('active')
    toggle.setAttribute('aria-pressed', 'true')
    root.classList.add('dual')
    refresh()
    count.textContent = '/ ' + t.pages.length
    rows = t.pages.map((p, i) => {
      const sheet = el('div', 'rightSheet')
      pages.append(sheet)
      return { p, el: sheet, i, top: 0, token: 0 }
    })
    divide(first ? prefs.split : ratio)
    goto(index)
    list.scrollLeft = 0
  }
  function close() {
    if (!tab) return
    reset()
    tab = null
    rail.hidden = handle.hidden = true
    root.classList.remove('dual')
    toggle.classList.remove('active')
    toggle.setAttribute('aria-pressed', 'false')
    resizeLeft(false)
  }
  window.addEventListener('resize', () => {
    if (tab) divide(ratio)
  })
  return {
    show,
    close,
    toggle,
    refresh,
    resize,
    divide,
    get key() {
      return tab?.key
    },
  }
}
