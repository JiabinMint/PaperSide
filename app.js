import * as pdfjs from 'pdfjs-dist'
import { workspace } from './workspace.js'
import { exportMarkdown } from './export-md.js'
import { PDFDocument, degrees } from 'pdf-lib'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import katex from 'katex'
import { detectFormula, attachCommands, openBlock, parseTable, parseCode } from './note-input.js'
import { commands, tableTemplates, insideCode } from './commands.js'
import {
  createElement,
  FolderOpen,
  ArrowUpRight,
  PanelLeft,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Scan,
  Search,
  MousePointer2,
  Hand,
  Type,
  Pencil,
  Highlighter,
  MoveUpRight,
  Square,
  Circle,
  Eraser,
  ImagePlus,
  Undo2,
  Redo2,
  Ellipsis,
  FileDown,
  FileText,
  Pin,
  PinOff,
  Copy,
  Trash2,
  CheckCheck,
  AlertCircle,
  Loader,
  Layers,
  Scissors,
  X,
  ChevronUp,
  ChevronDown,
  HelpCircle,
  Maximize,
  Folder,
  PenLine,
  BringToFront,
  ArrowDownToLine,
  Shapes,
  Lock,
  LockOpen,
  Sigma,
  Table2,
  Scaling,
} from 'lucide'
pdfjs.GlobalWorkerOptions.workerSrc = 'worker.js'
const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s))
const el = (tag, cls = '', txt = '') => {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = txt
  return e
}
const icon = (i) => createElement(i, { 'aria-hidden': 'true' })
const view = $('#view'),
  world = $('#world'),
  items = $('#items'),
  fmt = $('#fmt'),
  panel = $('#panel'),
  dialog = $('#dialog')
const send = (action, args = {}) => window.chrome.webview.postMessage({ action, ...args })
const clamp = (n, l, h) => Math.max(l, Math.min(h, n)),
  px = (n) => n + 'px'
const btn = (i, title, fn, txt = '') => {
  const b = el('button')
  b.title = title
  b.setAttribute('aria-label', title)
  if (i) b.append(icon(i))
  if (txt) b.append(el('span', '', txt))
  b.onclick = fn
  return b
}
const sep = () => el('div', 'sep')
const tick = () => new Promise((resolve) => requestAnimationFrame(resolve))
const uid = () => crypto.randomUUID()
let doc,
  key,
  name,
  source,
  pages = [],
  recent = [],
  nodes = [],
  sel = null,
  editing = null,
  mode = 'select',
  gesture = null,
  space = false
let z = 1,
  locked = false,
  tx = 0,
  ty = 0,
  pg = 0,
  undo = [],
  redo = [],
  dirty = false,
  contentDirty = false,
  editSnapshot = null,
  editStartText = '',
  editFresh = false,
  rev = 0,
  pending = null,
  saveTimer,
  sessionTimer,
  notification,
  findId = 0,
  loadId = 0
let colors = ['#243c48', '#087c70', '#3164c5', '#9251b1', '#d14e48', '#ea9425', '#ffd342']
const BG_PRESETS = [
  ['#fffdf4', 'cream', '米白'],
  ['#fff1b9', 'yellow', '浅黄'],
  ['#def5ed', 'mint', '薄荷'],
  ['#e4efff', 'blue', '浅蓝'],
  ['#ffebeb', 'pink', '樱粉'],
  ['#ffffff', 'white', '纯白'],
  ['transparent', 'clear', '透明'],
]
const BG_KEY_MAP = Object.fromEntries(BG_PRESETS.map(([hex, k]) => [hex.toLowerCase(), k]))
const bgKeyOf = (bg) => (bg ? BG_KEY_MAP[String(bg).toLowerCase()] || '' : '')
const DEFAULT_INK_SET = new Set(colors.map((c) => c.toLowerCase()))
function hexLuminance(hex) {
  if (!hex || typeof hex !== 'string') return 1
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return 1
  let h = m[1]
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  const r = parseInt(h.slice(0, 2), 16) / 255
  const g = parseInt(h.slice(2, 4), 16) / 255
  const b = parseInt(h.slice(4, 6), 16) / 255
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
function safeInkColor(color) {
  const isNight = document.documentElement.dataset.theme === 'night'
  if (isNight && !DEFAULT_INK_SET.has(String(color).toLowerCase()) && hexLuminance(color) < 0.35) {
    return '#e2e8f0'
  }
  return color
}
const preferences = {
  note: { color: colors[0], font: '微软雅黑', size: 15, bg: '#fffdf4' },
  high: { color: colors[6], line: 15 },
  ink: { color: colors[1], line: 2 },
}
const defaults = (t) => preferences[t] || preferences.ink
const nid = (id) => nodes.find((n) => n.id === id)
const elem = (n) => document.getElementById(n.id)
function notify(s, ms = 3000) {
  clearTimeout(notification)
  $('#toast').textContent = s
  $('#toast').hidden = false
  notification = setTimeout(() => ($('#toast').hidden = true), ms)
}
function busy(s = '') {
  $('#busy').textContent = s
  $('#busy').hidden = !s
}
function error(e) {
  busy()
  console.error(e)
  notify(e.message || String(e), 8500)
}
window.addEventListener('unhandledrejection', (e) => error(e.reason))
function status(i, s, bad = false) {
  let a = $('#status')
  a.replaceChildren(icon(i))
  a.title = s
  a.classList.toggle('error', bad)
}
function changed(content = true) {
  if (!doc) return
  dirty = true
  if (content) contentDirty = true
  rev++
  status(Loader, '等待保存')
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => flush(), 550)
}
function flush(next) {
  if (next) pending = next
  clearTimeout(saveTimer)
  if (!doc || !dirty) {
    if (pending) {
      let go = pending
      pending = null
      go()
    }
    return
  }
  const state = { version: 1, name, view: { z, tx, ty, locked }, nodes }
  send('save', {
    state: JSON.stringify(state),
    key,
    rev: String(rev),
    backup: contentDirty ? 'true' : 'false',
    noteCount: String(nodes.length),
  })
}
function saveSession() {
  clearTimeout(sessionTimer)
  sessionTimer = setTimeout(() => {
    if (!layout) return
    const list = layout
      .order()
      .map((id) => tabs.get(id))
      .filter((t) => t && t.path && !t.sample)
      .map((t) => t.path)
    const activeTab = tabs.get(key)
    const activePath = activeTab && activeTab.path && !activeTab.sample ? activeTab.path : ''
    send('saveSession', { paths: JSON.stringify(list), activePath })
  }, 300)
}
function history(list, pinned = []) {
  const pinnedPaths = new Set(pinned.map((path) => path.toLowerCase()))
  const ordinary = list.filter((path) => !pinnedPaths.has(path.toLowerCase()))
  recent = [...pinned, ...ordinary]
  let r = $('#recent')
  r.replaceChildren()
  if (recent.length) r.append(el('h3', '', '最近打开'))
  for (let p of recent.slice(0, pinned.length + 6)) {
    const row = el('div', 'recentRow')
    const isPinned = pinnedPaths.has(p.toLowerCase())
    row.classList.toggle('pinned', isPinned)
    const filename = p.split('\\').pop()
    const b = btn(isPinned ? Pin : FileText, p, () => go('recent', { path: p }), filename)
    b.className = 'recent'
    b.append(el('small', '', p.slice(0, p.lastIndexOf('\\'))))
    const actions = el('div', 'recentActions')
    const label = isPinned ? '取消置顶' : '置顶'
    const pin = btn(
      isPinned ? PinOff : Pin,
      label,
      () => send(isPinned ? 'unpinRecent' : 'pinRecent', { path: p }),
      label,
    )
    pin.className = 'pinRecent'
    pin.setAttribute('aria-label', label + ' ' + filename)
    pin.setAttribute('aria-pressed', String(isPinned))
    const remove = btn(Trash2, '仅移除记录，保留 PDF 和笔记', () => send('removeRecent', { path: p }), '移除')
    remove.className = 'removeRecent'
    remove.setAttribute('aria-label', '从最近打开中移除 ' + filename)
    actions.append(pin, remove)
    row.append(b, actions)
    r.append(row)
  }
}
function go(action, args = {}) {
  panel.hidden = true
  finish()
  flush(() => send(action, args))
}
window.chrome.webview.addEventListener('message', async ({ data: m }) => {
  switch (m.action) {
    case 'windowState': {
      const max = $('#winMax')
      max.replaceChildren(icon(m.maximized ? Copy : Square))
      max.title = m.maximized ? '还原窗口' : '最大化窗口'
      max.setAttribute('aria-label', max.title)
      break
    }
    case 'history': {
      const restoreFocus = document.activeElement.matches('.recentActions button:focus-visible')
      const index = recent.indexOf(m.removed)
      history(m.recent, m.pinned)
      if (m.pinChanged && restoreFocus) {
        all('#recent .pinRecent')[recent.indexOf(m.pinChanged)]?.focus()
      } else if (m.removed && restoreFocus) {
        const rows = all('#recent .recent')
        ;(rows[index] || rows.at(-1) || $('#home [data-act=choose]')).focus({ preventScroll: true })
      }
      if (m.removed) notify('已移除记录，PDF 和笔记已保留', 1800)
      break
    }
    case 'restoreSession': {
      const list = Array.isArray(m.tabs) ? m.tabs : []
      for (const item of list) {
        if (!item?.key || tabs.has(item.key)) continue
        tabs.set(item.key, { key: item.key, name: item.name, path: item.path, lazy: true, undo: [], redo: [] })
      }
      layout?.draw()
      break
    }
    case 'open':
      history(m.recent, m.pinned)
      if (m.migratedFrom) {
        layout?.migrateGroup(m.migratedFrom, m.key)
        notify('已自动找回移动前的 ' + (m.migratedNotes || '') + ' 条页外笔记', 4500)
      }
      scheduleTab(m)
      break
    case 'focusTab':
      scheduleTab(m)
      break
    case 'openError':
      notify(m.message, 6500)
      break
    case 'ref':
      await reference(m)
      break
    case 'saved':
      if (+m.rev === rev) {
        dirty = false
        contentDirty = false
        status(CheckCheck, '已自动保存到本机')
        if (pending) {
          let go = pending
          pending = null
          go()
        }
      }
      break
    case 'closing':
      if ($('#blockEditor')?.open) {
        send('stay')
        $('#blockEditor .warning').textContent = '请先完成或取消本次编辑，再关闭窗口。'
        break
      }
      if (!$('#busy').hidden) {
        send('stay')
        notify('请等当前操作结束后再关闭')
        break
      }
      finish()
      flush(() => send('close'))
      break
    case 'exported':
      busy()
      notify('已导出到 ' + m.path, 5000)
      break
    case 'cancel':
      busy()
      break
    case 'error':
      busy()
      notify(m.message, 8000)
      if (m.op === 'save') {
        switching = false
        queue = []
        dirty = true
        pending = null
        send('stay')
        status(AlertCircle, '保存失败，按 Ctrl+S 重试', true)
      }
  }
})
const cloneNode = (n) => ({ ...n, pts: n.pts ? n.pts.map((p) => [...p]) : undefined })
function checkpoint() {
  undo.push(nodes.map(cloneNode))
  if (undo.length > 60) undo.shift()
  redo = []
  buttons()
}
function restore(from, to) {
  finish()
  if (!from.length) return
  to.push(nodes)
  nodes = from.pop()
  select(null)
  paintAll()
  changed()
  buttons()
}
function buttons() {
  $('#undo').disabled = !undo.length
  $('#redo').disabled = !redo.length
}
function rect(e, n) {
  Object.assign(e.style, { left: px(n.x), top: px(n.y), width: px(n.w), height: n.h ? px(n.h) : 'auto' })
}
function point(x, y) {
  return { x: (x - tx) / z, y: (y - view.offsetTop - ty) / z }
}
function center() {
  return point(view.clientWidth / 2, view.offsetTop + view.clientHeight / 2)
}
const board = el('div')
board.id = 'board'
view.prepend(board)
let area
function measureArea() {
  const w = Math.max(300, ...pages.map((p) => p.w))
  const bottom = pages.at(-1)
  area = {
    left: -w,
    right: 2 * w,
    top: -Math.max(96, pages[0].h / 5),
    bottom: bottom.y + bottom.h + Math.max(96, bottom.h / 5),
  }
  // Legacy objects set the minimum accessible extent once, never during a drag.
  for (const n of nodes) {
    area.left = Math.min(area.left, n.x)
    area.right = Math.max(area.right, n.x + n.w)
    area.top = Math.min(area.top, n.y)
    area.bottom = Math.max(area.bottom, n.y + (n.h || 96))
  }
}
function onBoard(pt) {
  return pt.x >= area.left && pt.x <= area.right && pt.y >= area.top && pt.y <= area.bottom
}
function within(n) {
  n.x = clamp(n.x, area.left, Math.max(area.left, area.right - n.w))
  n.y = clamp(n.y, area.top, Math.max(area.top, area.bottom - (n.h || 96)))
}
function place(e, n) {
  within(n)
  e.style.left = px(n.x)
  e.style.top = px(n.y)
}
function limitPan(offset, lo, hi, length) {
  const min = length - hi * z - 14,
    max = 14 - lo * z
  return min > max ? (min + max) / 2 : clamp(offset, min, max)
}
function nearest(y) {
  let lo = 0,
    hi = pages.length - 1
  while (lo < hi) {
    let k = (lo + hi) >> 1
    if (pages[k].y + pages[k].h + 12 < y) lo = k + 1
    else hi = k
  }
  return lo
}
let rendering = 0,
  refine
function position(save = true) {
  if (!doc || !area) return
  tx = limitPan(tx, area.left, area.right, view.clientWidth)
  ty = limitPan(ty, area.top, area.bottom, view.clientHeight)
  // All objects are in unscaled PDF viewport coordinates. Only the camera moves.
  world.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + z + ')'
  const step = 20 * z * 2 ** -Math.floor(Math.log2(z))
  const x = tx + area.left * z,
    y = ty + area.top * z
  // Bound the painted surface to the viewport even for a very long paper.
  const l = Math.max(-4, x),
    t = Math.max(-4, y)
  rect(board, {
    x: l,
    y: t,
    w: Math.min(view.clientWidth + 4, tx + area.right * z) - l,
    h: Math.min(view.clientHeight + 4, ty + area.bottom * z) - t,
  })
  board.style.backgroundSize = px(step) + ' ' + px(step)
  board.style.backgroundPosition = px(tx - l) + ' ' + px(ty - t)
  world.style.setProperty('--handle-scale', String(clamp(1 / z, 0.32, 3)))
  pg = nearest((view.clientHeight * 0.3 - ty) / z)
  if (document.activeElement !== $('#num')) $('#num').value = pg + 1
  $('#zoom').textContent = Math.round(z * 100) + '%'
  cancelAnimationFrame(rendering)
  rendering = requestAnimationFrame(() => renderVisible(false))
  clearTimeout(refine)
  refine = setTimeout(() => renderVisible(true), 170)
  if (!fmt.hidden && sel && !editing) positionFmt()
  if (save) changed(false)
}
function setLock(value) {
  locked = value
  const b = $('#zoomLock')
  b.replaceChildren(icon(locked ? Lock : LockOpen))
  b.setAttribute('aria-pressed', String(locked))
  b.title = locked ? '解锁页面大小' : '锁定页面大小'
  b.setAttribute('aria-label', b.title)
  for (const button of all('#nav .scaleButton')) button.disabled = locked
}
function lockHint() {
  notify('已锁定缩放，点击右下角的锁即可调整', 1600)
}
function zoom(v, x = view.clientWidth / 2, y = view.clientHeight / 2) {
  if (locked) return lockHint()
  const s = clamp(v, 0.12, 6)
  tx = x - ((x - tx) * s) / z
  ty = y - ((y - ty) * s) / z
  z = s
  position()
}
function jump(index, fit = false, save = true) {
  if (locked && fit) return lockHint()
  let p = pages[clamp(index, 0, pages.length - 1)]
  if (!p) return
  if (fit === 'width') z = clamp((view.clientWidth - 80) / p.w, 0.15, 5)
  else if (fit === 'read') z = clamp((view.clientWidth - 86) / (p.w + 314), 0.8, 1.9)
  else if (fit)
    z = clamp(Math.min((view.clientWidth - 95) / (p.w + 314), (view.clientHeight - 52) / p.h), 0.25, 2.25)
  tx = Math.max(44, (view.clientWidth - (p.w + 290) * z) / 2)
  if (p.w * z > view.clientWidth - 80) tx = 40
  ty = 26 - p.y * z
  position(save)
  $('#num').value = clamp(index, 0, pages.length - 1) + 1
}
function overview() {
  if (locked) return lockHint()
  const x = area.left,
    y = area.top,
    w = area.right - x,
    h = area.bottom - y
  z = Math.min((view.clientWidth - 70) / w, (view.clientHeight - 56) / h, 2)
  tx = (view.clientWidth - w * z) / 2 - x * z
  ty = (view.clientHeight - h * z) / 2 - y * z
  position()
}
async function getDoc(url) {
  let bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
  const base = new URL('.', location.href).href
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    isEvalSupported: false,
    cMapUrl: base + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/',
    wasmUrl: base + 'wasm/',
    iccUrl: base + 'iccs/',
  })
  let pdf = await task.promise
  return { pdf, bytes }
}
const tabs = new Map()
const currentKey = () => key
let layout,
  switching = false,
  queue = [],
  retry,
  lastUse = 0

// Route picker batches, Explorer launches and tab clicks through a single save barrier.
function scheduleTab(op) {
  queue.push(op)
  drain()
}
function drain() {
  clearTimeout(retry)
  if (switching || !queue.length) return
  if (gesture || pending || !$('#busy').hidden || $('dialog[open]')) {
    retry = setTimeout(drain, 120)
    return
  }
  switching = true
  finish()
  busy('正在切换论文…')
  flush(async () => {
    try {
      const op = queue.shift()
      if (op.close) await closeTab(op.key)
      else if (op.key !== key || !doc) await switchTab(op)
    } catch (e) {
      error(e)
    } finally {
      busy()
      switching = false
      drain()
    }
  })
}
function park() {
  if (!doc) return
  const t = tabs.get(key)
  t.view = { tx, ty, z, locked }
  t.nodes = nodes
  t.undo = undo
  t.redo = redo
  t.query = $('#query').value
  t.tool = mode
  hidePanels()
  select(null)
  clearTimeout(refine)
  cancelAnimationFrame(rendering)
  clearTimeout(saveTimer)
  for (const p of pages) {
    p.task?.cancel()
    p.task = null
    p.scale = 0
    p.e.replaceChildren()
  }
  $('#pages').replaceChildren()
  items.replaceChildren()
  doc = null
  source = null
  key = null
  pages = []
  nodes = []
  undo = []
  redo = []
  loadId++
  findId++
}
async function loadTab(t) {
  if (t.pdf) return
  const { pdf, bytes } = await getDoc(t.url)
  try {
    const layouts = []
    let y = 0
    for (let i = 1; i <= pdf.numPages; i++) {
      const pdfPage = await pdf.getPage(i),
        vp = pdfPage.getViewport({ scale: 1 })
      const e = el('div', 'sheet')
      e.dataset.pg = i
      const p = { x: 0, y, w: vp.width, h: vp.height, vp, page: pdfPage, e, index: i - 1 }
      rect(e, p)
      layouts.push(p)
      y += p.h + 24
    }
    Object.assign(t, { pdf, bytes, pages: layouts })
  } catch (e) {
    await pdf.destroy()
    throw e
  }
}
function unload(t) {
  const old = t.pdf
  t.pdf = null
  t.bytes = null
  t.pages = null
  old?.destroy().catch(console.warn)
}
async function switchTab(op) {
  const prior = tabs.get(op.key)
  if (prior?.lazy && !op.url) {
    send('openPath', { path: prior.path })
    return
  }
  if (!prior && !op.url) return
  const t = prior || { key: op.key, name: op.name, path: op.path, url: op.url, undo: [], redo: [] }
  try {
    if (!prior || (prior.lazy && op.url)) {
      const state = op.state ? JSON.parse(op.state) : null
      t.url = op.url
      t.path = op.path || t.path
      t.name = op.name || t.name
      t.lazy = false
      t.view = state?.view
      t.nodes = state?.nodes || []
      t.sample = op.sample && !state
    }
    // Prepare the next document before touching the current tab, including for invalid files.
    await loadTab(t)
  } catch (e) {
    if (!prior) send('release', { key: t.key })
    throw new Error('无法打开 ' + t.name + '。' + e.message)
  }
  park()
  tabs.set(t.key, t)
  key = t.key
  name = t.name
  doc = t.pdf
  source = t.bytes
  pages = t.pages
  nodes = t.nodes
  undo = t.undo
  redo = t.redo
  dirty = false
  contentDirty = false
  t.used = ++lastUse
  $('#pages').replaceChildren(...pages.map((p) => p.e))
  $('#home').hidden = true
  $('#editor').hidden = false
  $('#total').textContent = '/ ' + pages.length
  $('#filename').textContent = name
  $('#filename').title = name
  $('#query').value = t.query || ''
  hits = []
  match = -1
  layout.draw()
  setLock(!!t.view?.locked)
  if (t.sample && !t.view) sample()
  measureArea()
  paintAll()
  chooseTool(t.tool || 'select')
  buttons()
  if (t.view) {
    ;({ z, tx, ty } = t.view)
    position(false)
  } else jump(0, t.sample ? true : 'read', false)
  status(CheckCheck, '本机自动保存')
  send('activate', { key })
  saveSession()
  view.focus({ preventScroll: true })
  // Only three warm PDF engines. Keep notes and undo stacks even after eviction.
  const warm = Array.from(tabs.values())
    .filter((item) => item.pdf)
    .sort((a, b) => b.used - a.used)
  for (const item of warm.slice(3)) unload(item)
}
async function closeTab(id) {
  const t = tabs.get(id)
  if (!t) return
  const order = layout.order(),
    idx = order.indexOf(id)
  if (key === id) {
    const next = order[idx + 1] || order[idx - 1]
    if (next) {
      const nextTab = tabs.get(next)
      if (nextTab?.lazy) {
        park()
        send('openPath', { path: nextTab.path })
      } else {
        await switchTab({ key: next })
      }
    } else {
      park()
      $('#editor').hidden = true
      $('#home').hidden = false
    }
  }
  tabs.delete(id)
  if (!t.lazy) {
    unload(t)
    send('release', { key: id })
  }
  layout.draw()
  saveSession()
}
function cycleTab(offset) {
  const order = layout.order()
  if (order.length > 1) {
    const nextId = order[(order.indexOf(key) + offset + order.length) % order.length]
    const t = tabs.get(nextId)
    if (t?.lazy) send('openPath', { path: t.path })
    else scheduleTab({ key: nextId })
  }
}
function renderVisible(sharp) {
  if (!doc) return
  let first = nearest((-ty - 260) / z),
    last = nearest((view.clientHeight + 260 - ty) / z)
  for (let p of pages) {
    if (p.index < first || p.index > last) {
      if (p.task || p.scale) {
        p.task?.cancel()
        p.task = null
        p.e.replaceChildren()
        p.scale = 0
        p.page.cleanup()
      }
      continue
    }
    let s = Math.min(Math.max(z * devicePixelRatio * 1.55, 0.28), Math.sqrt(12e6 / (p.w * p.h)), 5)
    if (!p.task && (!p.scale || (sharp && Math.abs(Math.log(p.scale / s)) > 0.18))) render(p, s)
  }
}
async function render(p, s) {
  const canvas = el('canvas'),
    vp = p.page.getViewport({ scale: s })
  canvas.width = Math.ceil(vp.width)
  canvas.height = Math.ceil(vp.height)
  const task = p.page.render({ canvasContext: canvas.getContext('2d'), viewport: vp })
  p.task = task
  try {
    await task.promise
    if (p.task !== task) return
    p.scale = s
    let prev = p.e.querySelector('canvas')
    if (prev) prev.replaceWith(canvas)
    else p.e.prepend(canvas)
    if (!p.e.querySelector('.textLayer') && z > 0.22) {
      let layer = el('div', 'textLayer')
      const tl = new pdfjs.TextLayer({
        textContentSource: p.page.streamTextContent(),
        container: layer,
        viewport: p.vp,
      })
      await tl.render()
      if (p.task === task) {
        p.e.append(layer)
        markHits(p)
      }
    }
  } catch (e) {
    if (e.name !== 'RenderingCancelledException') console.warn(e)
  } finally {
    if (p.task === task) p.task = null
  }
}
function sample() {
  nodes = [
    {
      id: uid(),
      type: 'note',
      x: 618,
      y: 116,
      w: 242,
      ...defaults('note'),
      bg: '#def5ed',
      text: '### 先写下问题\n哪一个因素变了？\n\n**双击**这张便笺编辑。选中文字框可改字体、底色和字号。',
    },
    arrow(503, 221, 608, 169),
    {
      id: uid(),
      type: 'note',
      x: 619,
      y: 343,
      w: 240,
      ...defaults('note'),
      text: '### 记录对照条件\n- 固定位置与物体\n- 只改变对比度\n\n$$\\Delta s=s_2-s_1$$\n\n双击空白处写笔记，按住空格拖动画布。',
    },
    arrow(513, 473, 607, 432),
    {
      id: uid(),
      type: 'high',
      x: 44,
      y: 187,
      w: 143,
      h: 20,
      pts: [
        [6, 10],
        [135, 10],
      ],
      ...defaults('high'),
    },
  ]
}
function arrow(x, y, u, v) {
  return {
    id: uid(),
    type: 'arrow',
    ...defaults('ink'),
    x: Math.min(x, u) - 12,
    y: Math.min(y, v) - 12,
    w: Math.abs(x - u) + 24,
    h: Math.abs(y - v) + 24,
    pts: [
      [x - Math.min(x, u) + 12, y - Math.min(y, v) + 12],
      [u - Math.min(x, u) + 12, v - Math.min(y, v) + 12],
    ],
  }
}

const noteCss = `
.content{box-sizing:border-box;border-radius:5px;padding:13px 15px;white-space:normal;overflow-wrap:anywhere;line-height:1.62;min-height:42px}
.content p,.content ul,.content ol,.content blockquote,.content pre,.content h1,.content h2,.content h3,.content h4,.content h5,.content h6{margin:0 0 .58em}
.content{display:flex;flex-direction:column;justify-content:center}
.noteBody{min-width:0;flex:none;display:flow-root}
.noteBody>:last-child{margin-bottom:0}
.content h1{font-size:1.45em}.content h2{font-size:1.3em}.content h3{font-size:1.15em}
.content ul,.content ol{padding-left:1.4em}
.content code{font: .91em Consolas,monospace;background:#8198951c;padding:1px 3px}
.content pre{white-space:pre-wrap;padding:10px 12px;background:#edf3f4;border-radius:6px;color:#193947;tab-size:4}
.content pre code{background:none;padding:0}
.content mark{background:#ffe998;color:inherit;padding:0 2px}
.content hr{border:0;border-top:1px solid #a7bab8;margin:12px 0}
.content .task{font-family:"Segoe UI Symbol",sans-serif;color:#0a7068;cursor:pointer}
.content li:has(>.task){list-style:none;margin-left:-1.3em}
.content blockquote{border-left:3px solid currentColor;padding-left:.6em}
.content table{border-collapse:collapse;table-layout:auto;width:100%}
.content th,.content td{border:1px solid #b6ccca;padding:5px 8px;min-width:3.5em}
.content th{background:#15726812;font-weight:600;text-align:left}
.content .katex-display{margin:.6em 0}
.content .katex-display>.katex{width:max-content;margin-inline:auto}
.content .katex{white-space:nowrap}
.content .katex:not(.katex-display > .katex){display:inline-block}
`
let ns = el('style', '', noteCss)
document.head.append(ns)
marked.use({
  renderer: {
    checkbox({ checked }) {
      return checked ? '☑' : '☐'
    },
  },
})
function markdown(text) {
  const math = detectFormula(text)
  if (math) text = math
  let formulas = []
  let safe = text.replace(
    /(^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\2\s*$|\x60[^\n\x60]*\x60)|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/gm,
    (s, code, fence, block, inline) => {
      if (code) return code
      formulas.push(
        katex.renderToString(block || inline, {
          throwOnError: false,
          displayMode: !!block,
          trust: false,
          output: 'html',
          maxSize: 12,
          maxExpand: 500,
        }),
      )
      return 'MATHPLACE' + (formulas.length - 1) + 'TOKEN'
    },
  )
  let html = DOMPurify.sanitize(marked.parse(safe, { breaks: true }), {
    ALLOWED_TAGS: [
      'p',
      'ul',
      'ol',
      'li',
      'strong',
      'mark',
      'em',
      'del',
      'blockquote',
      'code',
      'pre',
      'hr',
      'br',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    ALLOWED_ATTR: [],
  })
  return html.replace(/MATHPLACE(\d+)TOKEN/g, (s, i) => formulas[i] || s)
}
function shape(n) {
  let svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 ' + n.w + ' ' + n.h)
  let a = n.pts[0],
    b = n.pts.at(-1),
    [x, y] = a,
    [u, v] = b
  let d = 'M' + n.pts.map((p) => p.join(' ')).join(' L')
  if (n.type === 'arrow') {
    const angle = Math.atan2(v - y, u - x),
      len = 7 + n.line * 1.6
    for (let f of [-0.5, 0.5])
      d += ' M' + u + ' ' + v + ' L' + (u - len * Math.cos(angle + f)) + ' ' + (v - len * Math.sin(angle + f))
  }
  if (n.type === 'rect') d = 'M' + x + ' ' + y + ' H' + u + ' V' + v + ' H' + x + 'Z'
  if (n.type === 'ellipse') {
    let r = Math.abs(u - x) / 2,
      t = Math.abs(v - y) / 2
    d =
      'M' +
      x +
      ' ' +
      (v + y) / 2 +
      ' a' +
      r +
      ' ' +
      t +
      ' 0 1 0 ' +
      (u - x) +
      ' 0 a' +
      r +
      ' ' +
      t +
      ' 0 1 0 ' +
      (x - u) +
      ' 0'
  }
  let path = document.createElementNS(svg.namespaceURI, 'path')
  for (let [k, v] of Object.entries({
    d,
    fill: 'none',
    stroke: n.color,
    'stroke-width': n.line,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    opacity: n.type === 'high' ? 0.42 : 1,
  }))
    path.setAttribute(k, v)
  svg.append(path)
  return svg
}
function fitNote(n, e) {
  const c = e.firstChild
  if (!c || c.tagName === 'TEXTAREA') return
  // Measure at natural size first. Never replace a user-set width with the
  // equation's intrinsic width, including after fonts finish loading.
  const body = c.firstChild
  const blocks = Array.from(body.querySelectorAll('.katex,table'))
  body.style.cssText = ''
  c.style.height = 'auto'
  for (const block of blocks) block.style.zoom = ''
  e.style.width = px(n.w)
  if (!n.manualW) {
    const natural = Math.max(body.scrollWidth, ...blocks.map((b) => b.offsetWidth))
    const ceiling = Math.max(n.w, Math.min(640, area.right - n.x))
    if (natural > n.w - 29) n.w = Math.min(ceiling, natural + 32)
    e.style.width = px(n.w)
  }
  const inside = Math.max(1, n.w - 30)
  for (const block of blocks.reverse()) {
    const available = Math.min(inside, block.parentElement.clientWidth || inside)
    const natural = Math.max(block.scrollWidth, block.offsetWidth)
    if (natural > available) block.style.zoom = String(Math.max(0.001, (available - 1) / natural))
  }
  const measured = Math.max(1, body.scrollHeight, body.offsetHeight)
  n.h = clamp(n.boxH || Math.ceil(measured + 26), 42, area.bottom - area.top)
  if (measured > n.h - 26) {
    body.style.width = px(inside)
    body.style.alignSelf = 'center'
    body.style.zoom = String(Math.max(0.001, (n.h - 27) / measured))
  }
  c.style.height = px(n.h)
  place(e, n)
}
function setNoteSize(n, width, height) {
  n.manualW = true
  n.w = clamp(width, 90, area.right - area.left)
  if (height == null) delete n.boxH
  else n.boxH = clamp(height, 42, area.bottom - area.top)
  fitNote(n, elem(n))
}
function sizeDialog(n) {
  const row = el('div', 'dimensionRow')
  function field(id, label, value, min, max) {
    const labelEl = el('label', '', label)
    const input = el('input')
    input.type = 'number'
    input.id = id
    input.min = min
    input.max = Math.floor(max)
    input.value = Math.round(value)
    input.required = true
    labelEl.append(input)
    row.append(labelEl)
    return input
  }
  const width = field('noteWidth', '宽度', n.w, 90, area.right - area.left)
  const height = field('noteHeight', '高度', n.h, 42, area.bottom - area.top)
  const auto = el('input')
  auto.type = 'checkbox'
  auto.id = 'autoHeight'
  auto.checked = !n.boxH
  const label = el('label', 'autoHeight', '高度随内容调整')
  label.prepend(auto)
  height.oninput = () => (auto.checked = false)
  const apply = btn(
    null,
    '应用尺寸',
    () => {
      if (!width.reportValidity() || (!auto.checked && !height.reportValidity())) return
      checkpoint()
      setNoteSize(n, +width.value, auto.checked ? null : +height.value)
      changed()
      dialog.close()
    },
    '应用',
  )
  apply.className = 'solid'
  const actions = el('div', 'row')
  actions.append(
    btn(null, '取消', () => dialog.close(), '取消'),
    apply,
  )
  row.onkeydown = (e) => {
    if (e.key === 'Enter') apply.click()
  }
  dialog.replaceChildren(
    el('h2', '', '文本框尺寸'),
    row,
    label,
    el('p', '', '尺寸按 100% 缩放计算。框内空间不足时，内容会等比缩小。'),
    actions,
  )
  dialog.showModal()
  width.select()
}
function paint(n) {
  let e = elem(n)
  if (!e) {
    e = el('div')
    e.id = n.id
    items.append(e)
  }
  e.replaceChildren()
  e.className =
    'obj ' +
    (n.type === 'note'
      ? 'note' + (n.bg === 'transparent' ? ' clear' : '')
      : n.type === 'image'
        ? 'image'
        : 'shape')
  rect(e, n)
  if (n.type === 'note') {
    const bgKey = bgKeyOf(n.bg)
    if (bgKey) e.dataset.bgKey = bgKey
    else delete e.dataset.bgKey
    delete e.dataset.paperClip
    e.style.height = 'auto'
    Object.assign(e.style, { fontFamily: n.font, fontSize: px(n.size), color: safeInkColor(n.color) })
    if (editing === n) {
      let a = el('textarea')
      a.value = n.text
      a.placeholder = '输入 / 查找命令或论文笔记模板'
      a.spellcheck = false
      if (bgKey) {
        a.dataset.bgKey = bgKey
        a.style.background = ''
      } else {
        delete a.dataset.bgKey
        a.style.background = n.bg
      }
      a.style.color = safeInkColor(n.color)
      a.oninput = () => {
        n.text = a.value
        a.style.height = 'auto'
        a.style.height = px(Math.min(area.bottom - n.y, a.scrollHeight + 4))
        if (!editFresh || n.text.trim()) changed(true)
      }
      e.append(a)
      place(e, { ...n, h: Math.max(n.h || 0, 96) })
      a.style.maxHeight = px(Math.max(96, area.bottom - n.y))
      attachCommands(a, (cmd, start, end) => insertBlock(a, cmd, start, end))
      a.style.height = px(a.scrollHeight + 4)
      a.focus({ preventScroll: true })
    } else {
      let c = el('div', 'content')
      if (bgKey) {
        c.dataset.bgKey = bgKey
        c.style.background = ''
      } else {
        delete c.dataset.bgKey
        c.style.background = n.bg
      }
      const body = el('div', 'noteBody')
      body.innerHTML = markdown(n.text)
      c.append(body)
      bindTasks(c, n)
      e.append(c)
      fitNote(n, e)
      document.fonts.ready.then(() => {
        if (e.isConnected && e.firstChild === c) fitNote(n, e)
      })
    }
  } else if (n.type === 'image') {
    delete e.dataset.bgKey
    if (n.paperClip) e.dataset.paperClip = 'true'
    else delete e.dataset.paperClip
    let img = el('img')
    img.src = n.src
    img.draggable = false
    e.append(img)
  } else {
    delete e.dataset.bgKey
    delete e.dataset.paperClip
    e.append(shape(n))
  }
  e.classList.toggle('selected', sel === n)
  if (sel === n && !editing) {
    const grip = el('div', 'grip')
    grip.title = '拖动调整大小'
    e.append(grip)
    if (n.type === 'note') {
      for (const [axis, title] of [
        ['width', '拖动调整宽度'],
        ['height', '拖动调整高度'],
      ]) {
        const side = el('div', 'grip ' + axis)
        side.dataset.axis = axis
        side.title = title
        e.append(side)
      }
    }
  }
}
function bindTasks(container, n) {
  if (!n.text.includes('[')) return
  const offsets = Array.from(n.text.matchAll(/^\s*(?:[-*+]|\d+\.)\s+\[([ xX])\] /gm))
    .filter((m) => !insideCode(n.text.slice(0, m.index)))
    .map((m) => m.index + m[0].indexOf('[') + 1)
  const rows = Array.from(container.querySelectorAll('li')).filter((li) =>
    /^[☑☐]/.test(li.firstChild?.nodeValue || ''),
  )
  if (rows.length !== offsets.length) return
  rows.forEach((li, i) => {
    const label = li.firstChild
    const box = el('span', 'task', label.nodeValue[0])
    label.nodeValue = ' ' + label.nodeValue.slice(1).trimStart()
    li.prepend(box)
    box.title = '切换完成状态'
    box.onpointerdown = (e) => {
      if (mode !== 'select' || space || e.button !== 0) return
      e.stopPropagation()
      e.preventDefault()
      finish()
      checkpoint()
      const at = offsets[i]
      n.text = n.text.slice(0, at) + (n.text[at] === ' ' ? 'x' : ' ') + n.text.slice(at + 1)
      paint(n)
      changed()
    }
  })
}
function paintAll() {
  items.replaceChildren()
  nodes.forEach(paint)
}
function select(n) {
  let old = sel
  sel = n
  if (old && nodes.includes(old) && old !== n) paint(old)
  if (n) paint(n)
  format()
}
function finish() {
  if (!editing) return
  const n = editing
  const snapshot = editSnapshot
  const startText = editStartText
  const fresh = editFresh
  editing = null
  editSnapshot = null
  editStartText = ''
  editFresh = false
  if (!n.text.trim()) {
    nodes = nodes.filter((o) => o !== n)
    elem(n)?.remove()
    sel = null
    if (!fresh && snapshot) {
      undo.push(snapshot)
      if (undo.length > 60) undo.shift()
      redo = []
      buttons()
      changed(true)
    }
  } else {
    paint(n)
    if (fresh || n.text !== startText) {
      if (snapshot) {
        undo.push(snapshot)
        if (undo.length > 60) undo.shift()
        redo = []
        buttons()
      }
      changed(true)
    }
  }
  format()
}
function edit(n, fresh = false) {
  finish()
  if (!fresh) {
    const formula = detectFormula(n.text),
      table = parseTable(n.text)
    const code = parseCode(n.text)
    if (formula || table || code) {
      openBlock(formula ? 'gs' : code ? 'dm' : 'bg', formula || table || code, (value) => {
        checkpoint()
        n.text = value
        select(n)
        changed()
      })
      return
    }
  }
  editSnapshot = nodes.map(cloneNode)
  editStartText = n.text
  editFresh = fresh
  editing = n
  select(n)
}
function insertBlock(a, cmd, start = a.selectionStart, end = a.selectionEnd) {
  const before = a.value.slice(0, start),
    after = a.value.slice(end)
  const selected = a.value.slice(start, end)
  const entry = commands.find((c) => c.key === cmd)
  if (!entry) return
  const fromMenu = /^[/／]/.test(selected)
  const initial = fromMenu ? '' : selected
  const template =
    typeof entry.template === 'function'
      ? entry.template({ name, page: nearest(editing.y) + 1 })
      : entry.template
  if (entry.kind === 'action') {
    a.setRangeText('', start, end, 'end')
    a.oninput()
    if (cmd === 'jt') {
      chooseTool('clip')
      notify('在论文页内拖动，框选要截取的内容')
    } else {
      const pt = { x: editing.x, y: editing.y }
      const picker = el('input')
      picker.type = 'file'
      picker.accept = 'image/*'
      picker.oncancel = () => a.focus({ preventScroll: true })
      picker.onchange = () => {
        if (!a.isConnected || !picker.files.length) return
        const current = editing
        finish()
        if (nodes.includes(current)) pt.y += current.h + 14
        pasteImage(picker.files[0], pt)
      }
      picker.click()
    }
    return
  }
  if (entry.kind === 'text' || entry.kind === 'inline') {
    const block = entry.kind === 'text'
    const prefix = block && before.trim() && !before.endsWith('\n') ? '\n\n' : ''
    const suffix = block && after.trim() && !after.startsWith('\n') ? '\n\n' : ''
    a.setRangeText(prefix + template + suffix, start, end, 'end')
    const field = template.indexOf('…')
    if (field >= 0) {
      const i = start + prefix.length + field
      a.setSelectionRange(i, i + 1)
    }
    a.dispatchEvent(new Event('input'))
    a.focus({ preventScroll: true })
    return
  }
  const editor = entry.kind === 'math' ? 'gs' : entry.kind === 'table' ? 'bg' : cmd
  const seed =
    entry.kind === 'math'
      ? cmd === 'hx'
        ? '$' + template + '$'
        : template
      : entry.kind === 'table'
        ? structuredClone(tableTemplates[cmd])
        : cmd === 'bg'
          ? parseTable(initial)
          : cmd === 'dm'
            ? null
            : initial
  openBlock(
    editor,
    seed,
    (value) => {
      const sep = editor === 'gs' && !value.startsWith('$$') ? '' : '\n\n'
      a.value = before + (before.trim() ? sep : '') + value + (after.trim() ? sep : '') + after
      a.oninput()
      finish()
    },
    () => {
      if (fromMenu) a.setRangeText('', start, end, 'end')
      a.oninput()
      a.focus({ preventScroll: true })
    },
  )
}
function newNote(pt) {
  finish()
  const preSnapshot = nodes.map(cloneNode)
  chooseTool('select')
  const n = { ...pt, id: uid(), type: 'note', w: 238, ...defaults('note'), text: '' }
  within(n)
  const right = tx + (n.x + n.w) * z + 24,
    bottom = ty + (n.y + 108) * z + 24
  if (right > view.clientWidth) tx -= right - view.clientWidth
  if (bottom > view.clientHeight) ty -= bottom - view.clientHeight
  if (ty + n.y * z < 70) ty = 70 - n.y * z
  position(false)
  nodes.push(n)
  edit(n, true)
  editSnapshot = preSnapshot
}
function remove(n = sel) {
  if (!n) return
  checkpoint()
  nodes = nodes.filter((o) => o !== n)
  elem(n)?.remove()
  if (n === sel) select(null)
  changed()
}
function duplicate() {
  if (!sel) return
  checkpoint()
  let n = { ...cloneNode(sel), id: uid(), x: sel.x + 24, y: sel.y + 24 }
  within(n)
  nodes.push(n)
  select(n)
  changed()
}
function dropdown(values, current, fn, title) {
  let e = el('select')
  e.title = title
  for (let pair of values) {
    let [v, t] = Array.isArray(pair) ? pair : [pair, pair]
    let o = el('option', '', t)
    o.value = v
    e.append(o)
  }
  e.value = current
  e.onchange = () => fn(e.value)
  return e
}
const drawing = ['ink', 'high', 'rect', 'ellipse', 'arrow', 'line']
function positionFmt() {
  if (fmt.hidden) return
  if (!sel || editing) {
    fmt.classList.remove('floating')
    fmt.style.left = ''
    fmt.style.top = ''
    return
  }
  const target = elem(sel)
  if (!target) {
    fmt.classList.remove('floating')
    fmt.style.left = ''
    fmt.style.top = ''
    return
  }
  const r = target.getBoundingClientRect()
  const topSafe = view.offsetTop + 8
  const bottomSafe = view.offsetTop + view.clientHeight - 8
  if (r.height >= view.clientHeight - 60 || r.bottom < topSafe || r.top > bottomSafe) {
    fmt.classList.remove('floating')
    fmt.style.left = ''
    fmt.style.top = ''
    return
  }
  fmt.classList.add('floating')
  const fw = fmt.offsetWidth || 320
  const fh = fmt.offsetHeight || 40
  const gap = 10
  const left = clamp(r.left + r.width / 2 - fw / 2, 10, Math.max(10, innerWidth - fw - 10))
  let top = r.top - fh - gap
  if (top < topSafe) {
    top = r.bottom + gap
    if (top + fh > bottomSafe) {
      fmt.classList.remove('floating')
      fmt.style.left = ''
      fmt.style.top = ''
      return
    }
  }
  fmt.style.left = px(Math.round(left))
  fmt.style.top = px(Math.round(top))
}
function format() {
  fmt.replaceChildren()
  let type = sel?.type || mode
  fmt.hidden = !sel && !drawing.includes(mode) && mode !== 'note'
  if (fmt.hidden) {
    fmt.classList.remove('floating')
    fmt.style.left = ''
    fmt.style.top = ''
    return
  }
  const data = sel || defaults(type)
  function set(k, v) {
    if (sel && !editing) checkpoint()
    defaults(type)[k] = v
    if (sel) {
      sel[k] = v
      paint(sel)
      changed()
    }
    format()
  }
  if (type === 'note') {
    const bgDots = el('div', 'bgDots')
    for (const [hex, k, label] of BG_PRESETS) {
      const b = btn(null, label, () => set('bg', hex))
      b.dataset.bgKey = k
      if (hex !== 'transparent') b.style.background = hex
      b.className = 'dot' + (hex === 'transparent' ? ' clear' : '') + (String(data.bg).toLowerCase() === hex.toLowerCase() ? ' on' : '')
      bgDots.append(b)
    }
    const picker = el('label', 'inkPicker')
    picker.title = '文字颜色'
    picker.setAttribute('aria-label', '文字颜色')
    const glyph = el('span', 'inkGlyph', 'A')
    const bar = el('i', 'inkBar')
    bar.style.background = data.color
    const c = el('input')
    c.type = 'color'
    c.title = '文字颜色'
    c.value = data.color
    c.onchange = () => set('color', c.value)
    picker.append(glyph, bar, c)
    let size = el('input')
    size.type = 'number'
    size.min = 8
    size.max = 96
    size.id = 'size'
    size.value = data.size
    size.title = '文字大小'
    size.onchange = () => set('size', clamp(+size.value, 8, 96))
    fmt.append(
      bgDots,
      picker,
      sep(),
      dropdown(
        ['微软雅黑', '宋体', '楷体', '等线', 'Times New Roman', 'Arial', 'Consolas'],
        data.font,
        (v) => set('font', v),
        '字体',
      ),
      size,
    )
  } else if (type !== 'image') {
    for (let color of colors) {
      let b = btn(null, color, () => set('color', color))
      b.style.background = color
      b.className = 'dot' + (color === data.color ? ' on' : '')
      fmt.append(b)
    }
    let c = el('input')
    c.type = 'color'
    c.title = '自定义颜色'
    c.value = data.color
    c.onchange = () => set('color', c.value)
    fmt.append(c, sep())
    fmt.append(
      dropdown(
        [1, 2, 3, 5, 8, 12, 15, 20, 24].map((v) => [v, v + ' px']),
        data.line,
        (v) => set('line', +v),
        '线宽',
      ),
    )
  }
  if (sel) {
    if (editing) {
      fmt.append(
        btn(Sigma, '插入公式 (/gs)', () => insertBlock($('.obj textarea'), 'gs')),
        btn(Table2, '插入表格 (/bg)', () => insertBlock($('.obj textarea'), 'bg')),
        btn(CheckCheck, '完成编辑 (Ctrl+Enter)', finish, '完成'),
      )
      positionFmt()
      return
    }
    if (type === 'note')
      fmt.append(
        btn(Scaling, '文本框尺寸', () => sizeDialog(sel), '尺寸'),
        btn(PenLine, '编辑笔记', () => edit(sel)),
        btn(
          FileText,
          '复制 Markdown',
          () => {
            navigator.clipboard?.writeText(sel.text || '').then(
              () => notify('已复制 Markdown', 1600),
              () => notify('复制失败', 2000),
            )
          },
        ),
      )
    fmt.append(
      btn(BringToFront, '置于顶层', () => {
        checkpoint()
        nodes = nodes.filter((n) => n !== sel).concat(sel)
        items.append(elem(sel))
        changed()
      }),
      btn(Copy, '复制一份', duplicate),
      btn(Trash2, '删除 (Del)', () => remove()),
    )
  }
  positionFmt()
}
function insertImage(src, w, h, width, pt, opts = {}) {
  finish()
  checkpoint()
  chooseTool('select')
  let W = Math.min(
      width || Math.min(w / z, 360, (view.clientWidth * 0.57) / z),
      area.right - area.left,
      ((area.bottom - area.top) * w) / h,
    ),
    H = (h * W) / w
  let mid = center(),
    n = {
      id: uid(),
      type: 'image',
      src,
      w: W,
      h: H,
      x: pt?.x ?? mid.x - W / 2,
      y: pt?.y ?? mid.y - H / 2,
      ...(opts.paperClip ? { paperClip: true } : {}),
    }
  within(n)
  nodes.push(n)
  select(n)
  changed()
}
async function pasteImage(file, pt) {
  if (!file) return
  const token = loadId,
    img = await createImageBitmap(file)
  if (token !== loadId) return
  let c = el('canvas'),
    scale = Math.min(1, 2700 / Math.max(img.width, img.height))
  c.width = img.width * scale
  c.height = img.height * scale
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  insertImage(c.toDataURL(), c.width, c.height, undefined, pt)
  img.close()
}
$('#pick').onchange = (e) => {
  pasteImage(e.target.files[0])
  e.target.value = ''
}
window.addEventListener('paste', (e) => {
  if (!doc || $('dialog[open]') || !$('#busy').hidden) return
  const text = e.clipboardData.getData('text/plain')
  if (e.target.matches('textarea') && insideCode(e.target.value.slice(0, e.target.selectionStart))) return
  const formula = detectFormula(text)
  if (formula && !e.target.closest('input,select')) {
    const a = e.target.closest('.obj textarea')
    if (a) {
      const whole = a.selectionEnd - a.selectionStart === a.value.length || !a.value.trim()
      const prefix = a.value.slice(0, a.selectionStart)
      const inMath = (prefix.match(/\$\$|(?<!\\)\$/g) || []).length % 2 === 1
      const body = formula.replace(/^\$+|\$+$/g, '')
      e.preventDefault()
      a.setRangeText(
        whole ? formula : inMath ? body : '$' + body + '$',
        a.selectionStart,
        a.selectionEnd,
        'end',
      )
      a.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }))
      if (whole) finish()
    } else {
      e.preventDefault()
      newNote(center())
      const input = $('.obj textarea')
      input.value = formula
      input.oninput()
      finish()
    }
    return
  }
  let img = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'))
  if (img) {
    e.preventDefault()
    pasteImage(img)
  } else if (!e.target.closest('input,textarea')) {
    if (text) {
      newNote(center())
      let a = $('textarea')
      a.value = text
      a.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }))
    }
  }
})
async function raster(page, scale = 2) {
  let v = page.getViewport({ scale: 1 })
  scale = Math.min(scale, Math.sqrt(10000000 / (v.width * v.height)))
  let c = el('canvas'),
    vp = page.getViewport({ scale })
  c.width = Math.ceil(vp.width)
  c.height = Math.ceil(vp.height)
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise
  return c
}
async function reference(m) {
  busy('正在读取参考论文…')
  const { pdf } = await getDoc(m.url)
  busy()
  dialog.replaceChildren(el('h2', '', '插入参考页'), el('p', '', m.name))
  let pic = el('img'),
    input = el('input'),
    line = el('div', 'row'),
    seq = 0
  input.type = 'number'
  input.value = 1
  input.min = 1
  input.max = pdf.numPages
  let ok = btn(
    Plus,
    '插入静态参考页',
    async () => {
      let i = clamp(Math.floor(input.value || 1), 1, pdf.numPages)
      ok.disabled = true
      let c = await raster(await pdf.getPage(i), 2)
      insertImage(c.toDataURL('image/jpeg', 0.94), c.width, c.height, 360, undefined, { paperClip: true })
      dialog.close()
    },
    '插入画布',
  )
  ok.className = 'solid'
  input.onchange = async () => {
    let i = clamp(Math.floor(input.value || 1), 1, pdf.numPages)
    input.value = i
    let id = ++seq,
      c = await raster(await pdf.getPage(i), 0.65)
    if (id === seq) pic.src = c.toDataURL()
  }
  line.append(
    el('span', '', '第'),
    input,
    el('span', '', '/ ' + pdf.numPages + ' 页'),
    btn(null, '取消', () => dialog.close(), '取消'),
    ok,
  )
  dialog.append(pic, line)
  dialog.onclose = () => {
    pdf.destroy()
    dialog.onclose = null
  }
  dialog.showModal()
  input.onchange()
}

const tools = [
  ['select', MousePointer2, '选择 / 移动 (V)'],
  ['hand', Hand, '平移画布 (H 或按住空格)'],
  ['note', Type, '文字便笺 (T)'],
  ['ink', Pencil, '自由书写 (P)'],
  ['high', Highlighter, '荧光笔 (M)'],
  ['arrow', MoveUpRight, '箭头 (A)'],
  ['rect', Square, '矩形 (R)'],
  ['ellipse', Circle, '椭圆 (O)'],
  ['line', Minus, '直线 (L)'],
  ['erase', Eraser, '擦除对象 (E)'],
  ['clip', Scissors, '框选论文截图 (S)'],
]
const shapeTools = tools.filter(([t]) => ['arrow', 'rect', 'ellipse', 'line'].includes(t))
function chooseTool(t) {
  finish()
  mode = t
  select(null)
  panel.hidden = true
  for (let b of all('[data-mode]')) b.classList.toggle('active', b.dataset.mode === t)
  const shape = shapeTools.find(([type]) => type === t)
  const b = $('#shapes')
  b.classList.toggle('active', !!shape)
  b.replaceChildren(icon(shape?.[1] || Shapes), icon(ChevronDown))
  b.title = shape ? '图形 · ' + shape[2] : '图形'
  view.className = t
  cursor()
}
function cursor() {
  view.style.cursor =
    space || mode === 'hand' ? 'grab' : mode === 'select' ? 'default' : mode === 'note' ? 'text' : 'crosshair'
}
function stroke(g, pt) {
  const pad = g.n.type === 'arrow' ? Math.ceil(10 + g.n.line * 2.2) : 16
  pt.x = clamp(pt.x, area.left + pad, area.right - pad)
  pt.y = clamp(pt.y, area.top + pad, area.bottom - pad)
  if (!g.started) {
    g.started = true
    g.l = g.r = pt.x
    g.t = g.b = pt.y
  }
  let n = g.n,
    pts = g.pts
  if (n.type === 'ink' || n.type === 'high') pts.push(pt)
  else pts[1] = pt
  if (pts.length === 2) {
    g.l = g.r = g.pt.x
    g.t = g.b = g.pt.y
  }
  g.l = Math.min(g.l, pt.x)
  g.r = Math.max(g.r, pt.x)
  g.t = Math.min(g.t, pt.y)
  g.b = Math.max(g.b, pt.y)
  n.x = g.l - pad
  n.y = g.t - pad
  n.w = g.r - g.l + 2 * pad
  n.h = g.b - g.t + 2 * pad
  n.pts = pts.map((p) => [p.x - n.x, p.y - n.y])
  paint(n)
}
view.addEventListener('pointerdown', (e) => {
  if (gesture || e.target.closest('textarea,.commands') || e.button === 2) return
  panel.hidden = true
  const pt = point(e.clientX, e.clientY),
    hit = e.target.closest('.obj'),
    n = hit ? nid(hit.id) : null
  if (editing) finish()
  let g = { pt, mx: e.clientX, my: e.clientY, pointer: e.pointerId }
  if (space || mode === 'hand' || e.button === 1) {
    Object.assign(g, { type: 'pan', tx, ty })
    view.style.cursor = 'grabbing'
  } else if (mode === 'select') {
    if (!n) {
      select(null)
      if (e.target !== view) return
      Object.assign(g, { type: 'pan', tx, ty })
    } else {
      const resize = e.target.classList.contains('grip')
      if (n !== sel) select(n)
      Object.assign(g, { type: resize ? 'resize' : 'move', axis: e.target.dataset.axis, n, orig: { ...n } })
    }
  } else if (!onBoard(pt)) {
    notify('请在点阵范围内书写', 1600)
    return
  } else if (mode === 'note') {
    e.preventDefault()
    newNote(pt)
    return
  } else if (mode === 'erase') {
    const targets = nodes.filter((n) => pt.x >= n.x && pt.x <= n.x + n.w && pt.y >= n.y && pt.y <= n.y + n.h)
    const target = targets.reverse().find((n) => {
      if (!n.pts) return true
      let path = elem(n).querySelector('path'),
        p = new DOMPoint(pt.x - n.x, pt.y - n.y)
      let w = path.getAttribute('stroke-width')
      path.setAttribute('stroke-width', Math.max(12, n.line))
      let ok = path.isPointInStroke(p)
      path.setAttribute('stroke-width', w)
      return ok
    })
    if (target) remove(target)
    return
  } else if (mode === 'clip') {
    let p = pages[nearest(pt.y)]
    if (pt.x < 0 || pt.x > p.w || pt.y < p.y || pt.y > p.y + p.h) {
      notify('从论文页面内开始框选')
      return
    }
    let box = el('div')
    box.style.cssText = 'position:absolute;border:1px solid #087c70;background:#087c7022'
    world.append(box)
    Object.assign(g, { type: 'clip', p, box })
  } else {
    let n = { id: uid(), type: mode, ...defaults(mode) }
    Object.assign(g, { type: 'draw', pts: [pt], n, l: pt.x, r: pt.x, t: pt.y, b: pt.y })
    stroke(g, pt)
  }
  e.preventDefault()
  gesture = g
  // Keep click targets stable even when selection replaces the object's children.
  const capture = g.type === 'move' || g.type === 'resize' ? hit : view
  capture.setPointerCapture(e.pointerId)
})
view.addEventListener('pointermove', (e) => {
  let g = gesture
  if (!g || g.pointer !== e.pointerId) return
  let dx = e.clientX - g.mx,
    dy = e.clientY - g.my,
    pt = point(e.clientX, e.clientY)
  if (!g.moved && Math.hypot(dx, dy) < 2) return
  if (g.type === 'pan') {
    tx = g.tx + dx
    ty = g.ty + dy
    position()
  }
  if (g.type === 'draw') {
    if (e.shiftKey && !['ink', 'high'].includes(mode)) {
      if (['rect', 'ellipse'].includes(mode)) pt.y = g.pt.y + Math.abs(pt.x - g.pt.x) * Math.sign(dy)
      else if (Math.abs(dx) > Math.abs(dy)) pt.y = g.pt.y
      else pt.x = g.pt.x
    }
    stroke(g, pt)
  }
  if (g.type === 'move' || g.type === 'resize') {
    if (!g.moved) {
      checkpoint()
      fmt.classList.add('dragging')
    }
    const n = g.n,
      o = g.orig
    if (g.type === 'move') {
      n.x = o.x + dx / z
      n.y = o.y + dy / z
      place(elem(n), n)
    } else {
      if (n.type === 'note') {
        n.x = o.x
        n.y = o.y
        const width = g.axis === 'height' ? o.w : Math.min(area.right - o.x, o.w + dx / z)
        const height =
          g.axis === 'width' || Math.abs(dy) < 2 ? o.boxH : Math.min(area.bottom - o.y, o.h + dy / z)
        setNoteSize(n, width, height)
        changed()
        g.moved = true
        return
      }
      n.w = Math.min(area.right - o.x, Math.max(25, o.w + dx / z))
      if (n.type === 'image') n.w = Math.min(n.w, ((area.bottom - o.y) * o.w) / o.h)
      if (n.type === 'image') n.h = (n.w * o.h) / o.w
      if (n.pts) {
        n.h = Math.min(area.bottom - o.y, Math.max(20, o.h + dy / z))
        n.pts = o.pts.map(([x, y]) => [(x * n.w) / o.w, (y * n.h) / o.h])
      }
      paint(n)
    }
    changed()
  }
  if (g.type === 'clip') {
    let x = clamp(pt.x, 0, g.p.w),
      y = clamp(pt.y, g.p.y, g.p.y + g.p.h)
    g.area = {
      x: Math.min(x, g.pt.x),
      y: Math.min(y, g.pt.y),
      w: Math.abs(x - g.pt.x),
      h: Math.abs(y - g.pt.y),
    }
    rect(g.box, g.area)
  }
  g.moved = true
})
async function release(e) {
  let g = gesture
  if (!g || g.pointer !== e.pointerId) return
  gesture = null
  fmt.classList.remove('dragging')
  cursor()
  if (g.type === 'move' || g.type === 'resize') {
    if (!fmt.hidden && sel && !editing) positionFmt()
  }
  if (g.type === 'draw') {
    if (g.moved || mode === 'ink') {
      checkpoint()
      nodes.push(g.n)
      changed()
    } else elem(g.n)?.remove()
  }
  if (g.type === 'clip') {
    g.box.remove()
    let a = g.area,
      p = g.p
    if (!a || a.w < 3 || a.h < 3) return
    busy('正在截取页面…')
    let c = await raster(p.page, 3),
      out = el('canvas'),
      k = c.width / p.w
    out.width = a.w * k
    out.height = a.h * k
    out.getContext('2d').drawImage(c, -a.x * k, -(a.y - p.y) * k)
    busy()
    insertImage(out.toDataURL(), out.width, out.height, Math.min(380, a.w), { x: p.w + 38, y: a.y }, { paperClip: true })
    if ((p.w + 160) * z + tx > view.clientWidth) {
      tx = view.clientWidth - (p.w + 440) * z
      position()
    }
    notify('截图已放在页面右侧，双击可删除')
  }
}
view.addEventListener('pointerup', release)
view.addEventListener('pointercancel', release)
view.addEventListener('dblclick', (e) => {
  if (mode !== 'select' || editing || space || e.target.closest('.sheet,.grip,.task')) return
  let o = e.target.closest('.obj')
  if (o) {
    let n = nid(o.id)
    if (n?.type === 'note') edit(n)
    if (n?.type === 'image') {
      remove(n)
      notify('图片已删除，按 Ctrl + Z 恢复')
    }
  } else if (e.target === view) {
    const pt = point(e.clientX, e.clientY)
    if (onBoard(pt)) newNote(pt)
    else notify('请在点阵范围内书写', 1600)
  }
})
view.addEventListener(
  'wheel',
  (e) => {
    if (e.target.matches('textarea') && !e.ctrlKey && e.target.scrollHeight > e.target.clientHeight) return
    e.preventDefault()
    if (gesture) return
    if (e.ctrlKey) zoom(z * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY - view.offsetTop)
    else {
      let m = e.deltaMode === 1 ? 20 : 1
      tx -= (e.shiftKey ? e.deltaY : e.deltaX) * m
      ty -= (e.shiftKey ? 0 : e.deltaY) * m
      position()
    }
  },
  { passive: false },
)
let hits = [],
  match = -1
function markHits(p) {
  let q = $('#query').value.trim().toLowerCase()
  for (const s of p.e.querySelectorAll('.textLayer span:not(.markedContent)'))
    s.classList.toggle('hit', !!q && !$('#finder').hidden && s.textContent.toLowerCase().includes(q))
}
function nextHit(d) {
  if (!hits.length) return
  match = (match + d + hits.length) % hits.length
  jump(hits[match])
  $('#matches').textContent = match + 1 + ' / ' + hits.length + ' 页'
}
async function find() {
  let id = ++findId,
    q = $('#query').value.trim().toLowerCase()
  hits = []
  match = -1
  $('#matches').textContent = ''
  pages.forEach(markHits)
  if (!q) return
  $('#matches').textContent = '查找中'
  for (let p of pages) {
    if (p.indexText === undefined)
      p.indexText = (await p.page.getTextContent()).items
        .map((i) => i.str)
        .join('')
        .toLowerCase()
    if (id !== findId) return
    if (p.indexText.replace(/\s/g, '').includes(q.replace(/\s/g, ''))) hits.push(p.index)
  }
  if (hits.length) nextHit(1)
  else $('#matches').textContent = '没有结果'
}
function search() {
  finish()
  chooseTool('select')
  $('#finder').hidden = false
  $('#query').focus()
  $('#query').select()
  find()
}
function closeSearch() {
  $('#finder').hidden = true
  findId++
  pages.forEach(markHits)
}
async function outline() {
  let a = $('#outline')
  a.hidden = !a.hidden
  if (a.hidden) return
  a.replaceChildren(el('h3', '', '目录'))
  let tree = await doc.getOutline()
  function visit(arr, depth = 0) {
    for (let t of arr) {
      let b = btn(
        null,
        t.title,
        async () => {
          let dest = typeof t.dest === 'string' ? await doc.getDestination(t.dest) : t.dest
          if (dest) {
            jump(Number.isInteger(dest[0]) ? dest[0] : await doc.getPageIndex(dest[0]))
            a.hidden = true
          }
        },
        t.title,
      )
      b.style.paddingLeft = px(10 + depth * 14)
      a.append(b)
      visit(t.items || [], depth + 1)
    }
  }
  if (tree?.length) visit(tree)
  else {
    a.firstChild.textContent = '页码'
    for (let p of pages)
      a.append(
        btn(
          FileText,
          '跳转',
          () => {
            jump(p.index)
            a.hidden = true
          },
          '第 ' + (p.index + 1) + ' 页',
        ),
      )
  }
}
function hidePanels() {
  panel.hidden = true
  $('#outline').hidden = true
  closeSearch()
}
function popup(anchor, entries) {
  if (!panel.hidden) {
    panel.hidden = true
    return
  }
  panel.replaceChildren()
  for (let entry of entries) {
    if (!entry) {
      panel.append(el('hr'))
      continue
    }
    let [i, label, fn, key] = entry
    let b = btn(
      i,
      label,
      () => {
        panel.hidden = true
        fn()
      },
      label,
    )
    if (key) b.append(el('small', '', key))
    panel.append(b)
  }
  panel.hidden = false
  let r = anchor.getBoundingClientRect()
  panel.style.left = px(clamp(r.left, 10, innerWidth - panel.offsetWidth - 10))
  panel.style.top = px(r.bottom + 9)
}
function menu(e) {
  popup(e.currentTarget, [
    [FolderOpen, '打开 PDF', () => go('choose'), 'Ctrl O'],
    [X, '关闭当前标签', () => scheduleTab({ close: true, key }), 'Ctrl W'],
    [Layers, '插入参考页', () => send('ref')],
    [Folder, '笔记存储目录', () => send('folder')],
    [HelpCircle, '使用指南', help],
    [FileText, '试写示例', () => go('sample')],
    null,
    ...recent.slice(0, 6).map((path) => [FileText, path.split('\\').pop(), () => go('recent', { path })]),
  ])
}
function help() {
  dialog.innerHTML =
    '<h2>在纸张之外写作</h2><p>双击空白处写便笺，双击已有便笺修改。Ctrl + Enter 完成编辑。支持 Markdown、$行内公式$ 和 $$独立公式$$。</p><p>用选择工具拖动对象，拖右下角缩放。按住空格拖动画布，Ctrl + 滚轮缩放。点击缩放百分比可总览画布或回到当前页。</p><p>用剪刀截取论文，或按 Win + Shift + S 后 Ctrl + V 贴图。从左上角菜单插入另一篇论文的静态参考页。</p><p>笔记按原文件路径保存在本机。请先导出再移动原文。Ctrl + Z 撤销，Ctrl + Y 重做，Del 删除所选对象。</p>'
  dialog
    .querySelector('p')
    .after(
      el(
        'p',
        '',
        '键入 / 或 ／ 查看 ' +
          commands.length +
          ' 条命令，可按中文、缩写或英文搜索。试试 /lw 论文精读、/xr 消融表、/jz 矩阵。Tab 切换模板填空，点击方框勾选待办。双击独立的公式、表格和代码块可再次编辑。',
      ),
    )
  dialog
    .querySelector('p:last-of-type')
    .before(
      el(
        'p',
        '',
        '右下角的锁固定缩放比例。用选择工具双击图片即可删除，按 Ctrl + Z 恢复。箭头、矩形、椭圆和直线在顶部的图形菜单中。',
      ),
    )
  dialog
    .querySelector('h2')
    .after(
      el(
        'p',
        '',
        '左上角 + 可多选 PDF。Ctrl + Tab 切换，Ctrl + W 关闭当前标签。点击分组或右键标签，按研究方向设置颜色。右下角可切换白天、黑夜与护眼模式。',
      ),
    )
  let b = btn(null, '关闭', () => dialog.close(), '知道了')
  b.className = 'solid'
  dialog.append(b)
  dialog.showModal()
}
function init() {
  const controls = el('div', 'windowControls')
  const max = btn(Square, '最大化窗口', () => send('maximize'))
  max.id = 'winMax'
  controls.append(
    btn(Minus, '最小化窗口', () => send('minimize')),
    max,
    btn(X, '关闭窗口', () => send('requestClose')),
  )
  document.body.append(controls)
  const lock = btn(LockOpen, '锁定页面大小', () => {
    setLock(!locked)
    changed(false)
    notify(locked ? '已锁定当前缩放，仍可滚动和翻页' : '已解锁页面大小', 1600)
  })
  lock.id = 'zoomLock'
  $('#editor').append(lock)
  all('.brand').forEach((b) => b.append($('#brand').content.cloneNode(true)))
  all('[data-act]').forEach((b) => (b.onclick = b.dataset.act === 'menu' ? menu : () => go(b.dataset.act)))
  all('[data-i]').forEach((i) => i.replaceWith(icon({ FolderOpen, ArrowUpRight }[i.dataset.i])))
  let nav = $('#nav'),
    num = el('input')
  num.id = 'num'
  num.title = '输入页码后回车'
  num.onfocus = () => num.select()
  num.onkeydown = (e) => {
    if (e.key === 'Enter') {
      num.blur()
      jump(Math.floor(+num.value || 1) - 1)
    }
  }
  let total = el('span')
  total.id = 'total'
  let prev = btn(ChevronLeft, '上一页', () => jump(pg - 1)),
    next = btn(ChevronRight, '下一页', () => jump(pg + 1))
  prev.className = next.className = 'step'
  let pct = btn(null, '缩放与画布', (e) =>
    popup(e.currentTarget, [
      [Scan, '适合页面', () => jump(pg, true), 'Ctrl 0'],
      [PanelLeft, '论文与页边笔记', () => jump(pg, 'read')],
      [Maximize, '适合论文宽度', () => jump(pg, 'width')],
      [Layers, '总览画布', overview],
      [ArrowDownToLine, '回到当前页', () => jump(pg)],
      ...[0.5, 1, 1.5, 2].map((v) => [null, v * 100 + '%', () => zoom(v)]),
    ]),
  )
  pct.id = 'zoom'
  nav.append(
    btn(PanelLeft, '目录', outline),
    prev,
    num,
    total,
    next,
    sep(),
    btn(Minus, '缩小', () => zoom(z / 1.15)),
    pct,
    btn(Plus, '放大', () => zoom(z * 1.15)),
    btn(Scan, '适合页面 (Ctrl+0)', () => jump(pg, true)),
  )
  for (let [t, i, s] of tools) {
    if (shapeTools.some(([type]) => type === t)) continue
    let b = btn(i, s, () => chooseTool(t))
    b.dataset.mode = t
    $('#tools').append(b)
  }
  for (const b of nav.querySelectorAll('button'))
    if (b.title === '放大' || b.title === '缩小' || b.title.startsWith('适合页面'))
      b.classList.add('scaleButton')
  const shapes = btn(Shapes, '图形', (e) =>
    popup(
      e.currentTarget,
      shapeTools.map(([t, i, s]) => [i, s.split(' ')[0], () => chooseTool(t), s.at(-2)]),
    ),
  )
  shapes.id = 'shapes'
  $('#tools').insertBefore(shapes, $('[data-mode=erase]'))
  $('#tools').append(btn(ImagePlus, '插入图片 (也可 Ctrl+V)', () => $('#pick').click()))
  let un = btn(Undo2, '撤销 (Ctrl+Z)', () => restore(undo, redo)),
    re = btn(Redo2, '重做 (Ctrl+Y)', () => restore(redo, undo))
  un.id = 'undo'
  re.id = 'redo'
  let ex = btn(FileDown, '导出带笔记的 PDF (Ctrl+Shift+S)', exportDialog, '导出')
  ex.className = 'solid'
  $('#tail').append(sep(), un, re, btn(Search, '搜索 (Ctrl+F)', search), ex)
  $('#finder').append(
    btn(ChevronUp, '上个匹配页', () => nextHit(-1)),
    btn(ChevronDown, '下个匹配页', () => nextHit(1)),
    btn(X, '关闭', closeSearch),
  )
  let debounce
  $('#query').oninput = () => {
    clearTimeout(debounce)
    debounce = setTimeout(find, 240)
  }
  $('#query').onkeydown = (e) => {
    if (e.key === 'Enter') nextHit(e.shiftKey ? -1 : 1)
  }
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#panel,[data-act=menu],#zoom,#shapes'))
      panel.hidden = true
    if (editing && !e.target.closest('#fmt,#view,#blockEditor')) finish()
  })
  window.addEventListener('resize', () => {
    if (doc) position(false)
  })
  window.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) e.preventDefault()
  })
  window.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files?.length) return
    e.preventDefault()
    const files = Array.from(e.dataTransfer.files)
    const pdfFiles = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf')
    const imgFiles = files.filter((f) => f.type.startsWith('image/'))
    if (pdfFiles.length && window.chrome?.webview?.postMessageWithAdditionalObjects) {
      window.chrome.webview.postMessageWithAdditionalObjects?.({ action: 'dropFiles' }, pdfFiles)
    }
    if (imgFiles.length && doc) {
      const pt = point(e.clientX, e.clientY)
      imgFiles.forEach((f, idx) => pasteImage(f, { x: pt.x + idx * 24, y: pt.y + idx * 24 }))
    }
  })
  layout = workspace({
    tabs,
    active: currentKey,
    open: () => go('choose'),
    activate: (id) => {
      const t = tabs.get(id)
      if (t?.lazy) send('openPath', { path: t.path })
      else scheduleTab({ key: id })
    },
    close: (id) => scheduleTab({ key: id, close: true }),
    notify,
    onLayout: () => {
      if (doc) position(false)
    },
  })
  $('#file').append($('#status'))
  send('ready')
}
window.addEventListener('keydown', (e) => {
  if ($('dialog[open]') || !$('#busy').hidden || e.isComposing || e.defaultPrevented) return
  let key = e.key.toLowerCase(),
    ctrl = e.ctrlKey
  if (ctrl && ['o', 'n', 't'].includes(key)) {
    e.preventDefault()
    go('choose')
    return
  }
  if (!doc) return
  if (ctrl && key === 'w') {
    e.preventDefault()
    scheduleTab({ key: currentKey(), close: true })
    return
  }
  if (ctrl && ['tab', 'pageup', 'pagedown'].includes(key)) {
    e.preventDefault()
    cycleTab(e.shiftKey || key === 'pageup' ? -1 : 1)
    return
  }
  if (key === 'escape') {
    finish()
    hidePanels()
    chooseTool('select')
    view.focus()
    return
  }
  if (ctrl && key === 's') {
    e.preventDefault()
    finish()
    if (e.shiftKey) exportDialog()
    else {
      changed()
      flush(() => notify('笔记已保存'))
    }
    return
  }
  if (editing && ctrl && key === 'enter') {
    finish()
    return
  }
  if (e.target.closest('input,select,textarea')) return
  let f = ctrl
    ? {
        z: () => (e.shiftKey ? restore(redo, undo) : restore(undo, redo)),
        y: () => restore(redo, undo),
        d: duplicate,
        f: search,
        0: () => jump(pg, true),
        '=': () => zoom(z * 1.15),
        '-': () => zoom(z / 1.15),
      }[key]
    : {
        delete: () => remove(),
        backspace: () => remove(),
        pageup: () => jump(pg - 1),
        pagedown: () => jump(pg + 1),
        home: () => jump(0),
        end: () => jump(pages.length - 1),
        ' ': () => {
          space = true
          cursor()
        },
        f1: help,
      }[key]
  if (!f && !ctrl && !e.altKey) {
    let t = {
      v: 'select',
      h: 'hand',
      t: 'note',
      p: 'ink',
      m: 'high',
      a: 'arrow',
      r: 'rect',
      o: 'ellipse',
      l: 'line',
      e: 'erase',
      s: 'clip',
    }[key]
    if (t) f = () => chooseTool(t)
  }
  if (f && !gesture) {
    e.preventDefault()
    f()
  }
})
window.addEventListener('keyup', (e) => {
  if (e.key === ' ') {
    space = false
    cursor()
  }
})
window.addEventListener('blur', () => {
  space = false
  cursor()
  if (dirty) flush()
})

function exportDialog() {
  finish()
  select(null)
  hidePanels()
  dialog.innerHTML =
    '<h2>导出带笔记的 PDF</h2><p>逐页扩展会把每条笔记完整放到离它中心最近的论文页，保留原文文字。跨页连线建议使用整幅画布。</p><p>整幅画布按当前相对位置合成一张长页，适合屏幕分享。页数多时文件较大。</p><p>笔记和参考页会转为图片，原文件及本地可编辑笔记均保留。</p>'
  let row = el('div', 'row'),
    run = (b) => {
      dialog.close()
      flush(() => exportFile(b))
    }
  let ok = btn(FileDown, '逐页扩展', () => run(false), '逐页扩展')
  ok.className = 'solid'
  const mdBtn = btn(
    FileText,
    '导出 Markdown',
    () => {
      dialog.close()
      flush(() => {
        const result = exportMarkdown({ name, pages, nodes, nearest })
        send('exportMd', {
          key,
          name: result.name,
          markdown: result.markdown,
          assets: JSON.stringify(result.assets),
        })
      })
    },
    '导出 Markdown',
  )
  row.append(
    btn(null, '取消', () => dialog.close(), '取消'),
    mdBtn,
    btn(Layers, '整幅画布', () => run(true), '整幅画布'),
    ok,
  )
  dialog.append(row)
  dialog.showModal()
}
let mathCss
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
async function exportFile(board) {
  busy('准备导出…')
  try {
    await document.fonts.ready
    await tick()
    const pdf = board
      ? await PDFDocument.create()
      : await PDFDocument.load(source.slice(), { updateMetadata: false })
    const group = pages.map(() => [])
    for (let n of nodes) group[nearest(n.y + n.h / 2)].push(n)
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
init()
