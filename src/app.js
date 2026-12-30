import { prefs, setupSettings, fonts } from './settings.js'
import { wheelScale } from './wheel.js'
import { makeSplit } from './split.js'
import { organizeTools, placements, foldFace } from './notes/organize.js'
import { measureNote, freeNoteY } from './notes/layout.js'
import * as pdfjs from 'pdfjs-dist'
import { workspace } from './workspace.js'
import { exportMarkdown } from './notes/export-md.js'
import { exportFile } from './notes/export-pdf.js'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import katex from 'katex'
import { detectFormula, attachCommands, openBlock, parseTable, parseCode } from './notes/note-input.js'
import { commands, tableTemplates, insideCode } from './notes/commands.js'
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
  FoldVertical,
  AlignLeft,
  Columns2,
  Settings2,
  Underline,
  MoveUpRight,
  Square,
  Circle,
  Eraser,
  ImagePlus,
  Undo2,
  Redo2,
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
  noteMode = false,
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
  note: { color: colors[0], font: prefs.font, size: prefs.size, bg: prefs.bg },
  high: { color: colors[6], line: 15, style: 'free' },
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
  saveTimer = setTimeout(() => flush(), prefs.delay)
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
  const state = { version: 1, name, view: savedView(), nodes }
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
    case 'readers':
      layout.readers(m.others)
      break
    case 'dropHint':
      layout.hint(m.text)
      break
    case 'moveRequest':
      scheduleTab({ move: true, key: m.key, target: m.target, drop: m.drop })
      break
    case 'moveResult':
      finishMove?.(m)
      break
    case 'receiveTab':
      if (switching || pending || !$('#busy').hidden || $('dialog[open]') || tabs.has(m.key))
        send('rejectTab', {key: m.key})
      else scheduleTab(m)
      break
    case 'noteLocation':
      openSettings.location(m)
      break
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
        tabs.set(item.key, {
          key: item.key,
          name: item.name,
          path: item.path,
          lazy: true,
          undo: [],
          redo: [],
        })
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
      if (pendingRight === m.key) {
        pendingRight = null
        scheduleTab({ ...m, right: true })
      } else scheduleTab(m)
      break
    case 'focusTab':
      scheduleTab(m)
      break
    case 'openError':
      if (pendingRight === m.key) pendingRight = null
      if (!doc && tabs.get(m.key)?.lazy) scheduleTab({ close: true, key: m.key })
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
        openSettings.storageError('保存失败，目录未切换。' + m.message)
        switching = false
        for (const op of queue)
          if (op.action === 'receiveTab') send('rejectTab', { key: op.key })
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
  return { x: (x - view.offsetLeft - tx) / z, y: (y - view.offsetTop - ty) / z }
}
function center() {
  return point(view.offsetLeft + view.clientWidth / 2, view.offsetTop + view.clientHeight / 2)
}
const board = el('div')
board.id = 'board'
view.prepend(board)
let area
function measureArea() {
  const w = Math.max(300, tabs.get(key).maxWidth)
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
  if (n.type === 'note' && n.linkedIds?.length) syncExcerptLink(n)
}
function limitPan(offset, lo, hi, length, horizontal = false) {
  const min = length - hi * z - 14,
    max = 14 - lo * z
  if (min <= max) return clamp(offset, min, max)
  // Allow a narrow sheet to move within the visible margins.
  return horizontal ? clamp(offset, max, min) : (min + max) / 2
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
  const panArea = noteMode
    ? area
    : {
        left: 0,
        right: Math.max(300, tabs.get(key).maxWidth),
        top: 0,
        bottom: pages.at(-1).y + pages.at(-1).h,
      }
  tx = limitPan(tx, panArea.left, panArea.right, view.clientWidth, true)
  ty = limitPan(ty, panArea.top, panArea.bottom, view.clientHeight)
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
  if (!selBar.hidden) hideSelBar()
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
  preferredZoom = null
  position()
}
function setNoteMode(on, adjust = false) {
  noteMode = !!on
  $('#editor').classList.toggle('noteMode', noteMode)
  items.inert = !noteMode
  const b = $('#noteModeBtn')
  if (b) {
    b.classList.toggle('active', noteMode)
    b.setAttribute('aria-pressed', String(noteMode))
    b.title = noteMode ? '关闭笔记模式（恢复纯净阅读）' : '打开笔记模式（显示工具与页外边框）'
    const label = b.querySelector('span')
    if (label) label.textContent = noteMode ? '笔记已开' : '笔记模式'
  }
  if (adjust && doc) {
    if (!noteMode) chooseTool('select')
    if (!locked) jump(pg, false, true)
    else position()
  }
}
function jump(index, fit = false, save = true) {
  if (locked && fit) return lockHint()
  let p = pages[clamp(index, 0, pages.length - 1)]
  if (!p) return
  const fitPad = noteMode ? 314 : 0
  const txPad = noteMode ? 290 : 0
  if (fit) preferredZoom = null
  if (fit === 'actual') z = 1
  else if (fit === 'width') z = clamp((view.clientWidth - 80) / p.w, 0.15, 5)
  else if (fit === 'read') z = clamp((view.clientWidth - 86) / (p.w + fitPad), 0.8, 1.9)
  else if (fit)
    z = clamp(Math.min((view.clientWidth - 95) / (p.w + fitPad), (view.clientHeight - 52) / p.h), 0.25, 2.25)
  tx = Math.max(44, (view.clientWidth - (p.w + txPad) * z) / 2)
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
  preferredZoom = null
  z = Math.min((view.clientWidth - 70) / w, (view.clientHeight - 56) / h, 2)
  tx = (view.clientWidth - w * z) / 2 - x * z
  ty = (view.clientHeight - h * z) / 2 - y * z
  position()
}
async function getDoc(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error('原文件已移动、删除或暂时无法读取。')
  const bytes = new Uint8Array(await response.arrayBuffer())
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
let finishMove
async function moveTab(id, target, drop = '') {
  const t = tabs.get(id)
  if (!t || (!target && tabs.size < 2)) return
  busy('正在移动论文…')
  const state = t.lazy ? '' : JSON.stringify({
    version: 1, name: t.name, nodes: id === key ? nodes : t.nodes,
    view: id === key ? savedView() : t.view,
  })
  const result = await new Promise((resolve) => {
    finishMove = resolve
    send('moveTab', { key: id, target, drop, path: t.path, state })
  })
  finishMove = null
  if (!result.ok) return notify(result.message, 5000)
  closeTab(id, true)
  if (!tabs.size && !queue.length) send('close')
}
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
    const op = queue.shift()
    try {
      if (op.move) await moveTab(op.key, op.target, op.drop)
      else if (op.right) await openRight(op)
      else if (op.close) closeTab(op.key)
      else if (op.key !== key || !doc) await switchTab(op)
    } catch (e) {
      if (op.action === 'receiveTab') send('rejectTab', { key: op.key })
      else if (!doc && !op.close && !op.move && tabs.has(op.key)) closeTab(op.key)
      error(e)
    } finally {
      busy()
      switching = false
      drain()
    }
  })
}
function pagePreview() {
  const source = pages[pg]?.e.querySelector('canvas')
  if (!source?.width || !source.height) return ''
  try {
    const preview = el('canvas')
    const factor = Math.min(1, 560 / source.width, 760 / source.height)
    preview.width = Math.max(1, Math.round(source.width * factor))
    preview.height = Math.max(1, Math.round(source.height * factor))
    preview.getContext('2d').drawImage(source, 0, 0, preview.width, preview.height)
    return preview.toDataURL('image/jpeg', 0.76).split(',')[1] || ''
  } catch {
    return ''
  }
}
function park(keepPreview = true) {
  if (!doc) return
  const t = tabs.get(key)
  if (keepPreview) t.preview = pagePreview()
  t.view = savedView()
  beforeSplit = null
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
  navBackStack = []
  navBackBtn.hidden = true
  for (const p of visiblePages) {
    p.task?.cancel()
    p.task = null
    p.scale = 0
    p.e.replaceChildren()
  }
  visiblePages.clear()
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
    Object.assign(t, { pdf, bytes, pages: layouts, maxWidth: layouts.reduce((w, p) => Math.max(w, p.w), 1) })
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
  setNoteMode(t.view?.noteMode ?? prefs.notes, false)
  if (t.sample && !t.view) sample()
  measureArea()
  paintAll()
  chooseTool(t.tool || 'select')
  buttons()
  preferredZoom = null
  if (t.view) {
    restoreCamera(t.view, op.action === 'receiveTab')
  } else {
    jump(0, t.sample || prefs.fit === 'page' ? true : prefs.fit, false)
    rememberViewport()
  }
  split.refresh()
  if (split.key) resizePrimary(true)
  status(CheckCheck, '本机自动保存')
  send('activate', { key })
  saveSession()
  view.focus({ preventScroll: true })
  trimCache()
}
function trimCache() {
  // Only three warm PDF engines. Keep notes and undo stacks even after eviction.
  const warm = Array.from(tabs.values())
    .filter((item) => item.pdf && item.key !== key && item.key !== split.key)
    .sort((a, b) => b.used - a.used)
  for (const item of warm.slice(split.key && split.key !== key ? 1 : 2)) unload(item)
}
function closeTab(id, moved = false) {
  const t = tabs.get(id)
  if (!t) return
  if (id === split.key) split.close()
  const order = layout.order(),
    idx = order.indexOf(id)
  // Finish closing the saved tab even if loading its neighbour fails.
  if (key === id) park(false)
  tabs.delete(id)
  split.refresh()
  if (!t.lazy) {
    unload(t)
    if (!moved) send('release', { key: id })
  }
  layout.draw()
  saveSession()
  if (!doc) {
    const next = order[idx + 1] || order[idx - 1]
    if (next) queue.unshift({ key: next })
    else {
      $('#editor').hidden = true
      $('#home').hidden = false
    }
  }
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
// Only revisit the old and new viewport, even on papers with thousands of pages.
const visiblePages = new Set()
function renderVisible(sharp) {
  if (!doc) return
  let first = nearest((-ty - 260) / z),
    last = nearest((view.clientHeight + 260 - ty) / z)
  for (let p of visiblePages) {
    if (p.index < first || p.index > last) {
      if (p.task || p.scale) {
        p.task?.cancel()
        p.task = null
        p.e.replaceChildren()
        p.scale = 0
        p.page.cleanup()
      }
      visiblePages.delete(p)
    }
  }
  const quality = { eco: 1, balanced: 1.55, sharp: 2 }[prefs.quality]
  for (let i = first; i <= last; i++) {
    const p = pages[i]
    visiblePages.add(p)
    let s = Math.min(Math.max(z * devicePixelRatio * quality, 0.28), Math.sqrt(12e6 / (p.w * p.h)), 5)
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
    if (!p.e.querySelector('.annotLayer') && z > 0.22) {
      if (p.annots === undefined) p.annots = await p.page.getAnnotations()
      if (p.task === task && p.annots.length) mountAnnots(p)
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
  return { id: uid(), type: 'arrow', ...defaults('ink'), ...lineGeometry(x, y, u, v) }
}
function lineGeometry(x, y, u, v) {
  return {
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

function syncExcerptLink(note) {
  const link = nodes.find((n) => n.type === 'arrow' && n.curve && note.linkedIds.includes(n.id))
  if (!link) return
  // Endpoints are stored relative to the connector's own bounding box.
  const x = link.x + link.pts[0][0],
    y = link.y + link.pts[0][1]
  const right = note.x + note.w,
    height = note.h || 96
  let u = x < note.x ? note.x - 4 : right + 4
  let v = note.y + Math.min(24, height / 2)
  if (x >= note.x && x <= right) {
    u = clamp(x, note.x + 8, right - 8)
    v = y < note.y + height / 2 ? note.y - 4 : note.y + height + 4
  }
  const end = link.pts.at(-1)
  if (link.locked && link.x + end[0] === u && link.y + end[1] === v) return
  Object.assign(link, lineGeometry(x, y, u, v), { locked: true })
  paint(link)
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
  let d =
    n.type === 'high' && n.style === 'line'
      ? 'M' + x + ' ' + y + ' L' + u + ' ' + v
      : 'M' + n.pts.map((p) => p.join(' ')).join(' L')
  if (n.type === 'arrow' && n.curve) {
    const cx = Math.abs(u - x) * 0.48
    d =
      'M' +
      x +
      ' ' +
      y +
      ' C' +
      (x + (u >= x ? cx : -cx)) +
      ' ' +
      y +
      ' ' +
      (u - (u >= x ? cx : -cx)) +
      ' ' +
      v +
      ' ' +
      u +
      ' ' +
      v
  } else if (n.type === 'arrow') {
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
    opacity: n.style === 'underline' ? 0.88 : n.type === 'high' ? 0.42 : n.curve ? 0.62 : 1,
  }))
    path.setAttribute(k, v)
  if (n.dashed || n.pattern === 'dash') path.setAttribute('stroke-dasharray', '4 4')
  if (n.pattern === 'dot') path.setAttribute('stroke-dasharray', '0.15 2.8')
  svg.append(path)
  if (n.curve) {
    for (const [px, py] of [
      [x, y],
      [u, v],
    ]) {
      const dot = document.createElementNS(svg.namespaceURI, 'circle')
      dot.setAttribute('cx', px)
      dot.setAttribute('cy', py)
      dot.setAttribute('r', '2.5')
      dot.setAttribute('fill', n.color)
      dot.setAttribute('opacity', '0.7')
      svg.append(dot)
    }
  }
  return svg
}
function fitNote(n, e) {
  measureNote(n, e, area)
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
        : 'shape' + (n.locked ? ' lockedHigh' : ''))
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
      a.placeholder = n.excerpt ? '' : '输入 / 查找命令或论文笔记模板'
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
  const folded = n.type === 'note' && editing !== n && ['brief', 'pin'].includes(n.fold)
  e.classList.toggle('folded', folded)
  if (folded) {
    const index = nodes.filter((o) => o.type === 'note').indexOf(n) + 1
    const face = foldFace(n, index, el, () => setFold(n, 'full'))
    if (n.x < 0) face.classList.add('edgeRight')
    e.append(face)
    return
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
  if (!n.text.trim() && !n.excerpt) {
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
  if (!noteMode) setNoteMode(true)
  finish()
  const preSnapshot = nodes.map(cloneNode)
  chooseTool('select')
  const n = { ...pt, id: uid(), type: 'note', w: prefs.width, ...defaults('note'), text: '' }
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
  // Earlier versions copied the original excerpt's links onto duplicates.
  const shared = new Set(nodes.filter((o) => o !== n).flatMap((o) => o.linkedIds || []))
  const drop = new Set([n.id, ...(n.linkedIds || []).filter((id) => !shared.has(id))])
  nodes = nodes.filter((o) => !drop.has(o.id))
  for (const id of drop) document.getElementById(id)?.remove()
  if (sel && drop.has(sel.id)) select(null)
  changed()
}
function duplicate() {
  if (!sel) return
  checkpoint()
  let n = { ...cloneNode(sel), id: uid(), x: sel.x + 24, y: sel.y + 24 }
  delete n.linkedIds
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
    cursor()
  }
  if (type === 'note') {
    const bgDots = el('div', 'bgDots')
    for (const [hex, k, label] of BG_PRESETS) {
      const b = btn(null, label, () => set('bg', hex))
      b.dataset.bgKey = k
      if (hex !== 'transparent') b.style.background = hex
      b.className =
        'dot' +
        (hex === 'transparent' ? ' clear' : '') +
        (String(data.bg).toLowerCase() === hex.toLowerCase() ? ' on' : '')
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
      dropdown(fonts, data.font, (v) => set('font', v), '字体'),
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
    if (type === 'high') {
      const currentStyle = data.style === 'line' ? 'line' : 'free'
      const toggle = el('div', 'highStyleToggle')
      toggle.setAttribute('role', 'group')
      toggle.setAttribute('aria-label', '荧光笔形状')
      const addStyleBtn = (val, label, svgPath) => {
        const b = btn(
          null,
          label,
          () => {
            if (sel && !editing) checkpoint()
            defaults('high').style = val
            if (sel && sel.type === 'high') {
              sel.style = val
              paint(sel)
              changed()
            }
            format()
            cursor()
          },
          label,
        )
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        s.setAttribute('viewBox', '0 0 18 18')
        s.setAttribute('aria-hidden', 'true')
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
        p.setAttribute('d', svgPath)
        p.setAttribute('fill', 'none')
        p.setAttribute('stroke', 'currentColor')
        p.setAttribute('stroke-width', '2.1')
        p.setAttribute('stroke-linecap', 'round')
        s.append(p)
        b.prepend(s)
        const active = currentStyle === val
        b.className = active ? 'active' : ''
        b.setAttribute('aria-pressed', String(active))
        toggle.append(b)
      }
      addStyleBtn('free', '曲线', 'M2.5 11.5 C5.5 4.5, 8.5 13.5, 11.5 7 C13 4.2, 14.5 9.5, 15.5 8')
      addStyleBtn('line', '直线', 'M2.5 9 L15.5 9')
      fmt.append(toggle, sep())
    }
    const minW = type === 'high' ? 4 : 1
    const maxW = type === 'high' ? 40 : 24
    const curW = clamp(Math.round(data.line || (type === 'high' ? 15 : 2)), minW, maxW)
    const sliderWrap = el('div', 'strokeSlider')
    sliderWrap.title = '拖动调整笔画大小'
    const previewWrap = el('span', 'strokePreviewWrap')
    const preview = el('i', 'strokePreview')
    const updatePreview = (w) => {
      const vis = clamp(w, 3, 22)
      preview.style.width = px(vis)
      preview.style.height = px(vis)
      preview.style.background = data.color
      preview.style.opacity = type === 'high' ? '0.62' : '1'
      valLabel.textContent = w + ' px'
    }
    previewWrap.append(preview)
    const range = el('input')
    range.type = 'range'
    range.min = String(minW)
    range.max = String(maxW)
    range.step = '1'
    range.value = String(curW)
    range.setAttribute('aria-label', '笔画大小')
    const valLabel = el('span', 'strokeVal', curW + ' px')
    let sliderSaved = false
    range.oninput = () => {
      const w = clamp(+range.value, minW, maxW)
      updatePreview(w)
      defaults(type).line = w
      if (sel) {
        if (!sliderSaved && !editing) {
          checkpoint()
          sliderSaved = true
        }
        sel.line = w
        paint(sel)
      }
    }
    range.onchange = () => {
      sliderSaved = false
      if (sel) {
        changed()
        positionFmt()
      }
    }
    updatePreview(curW)
    sliderWrap.append(previewWrap, range, valLabel)
    fmt.append(sliderWrap)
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
        btn(FoldVertical, '折叠为编号', () => setFold(sel, 'pin')),
        btn(AlignLeft, '只看首行', () => setFold(sel, 'brief')),
        btn(Scaling, '文本框尺寸', () => sizeDialog(sel), '尺寸'),
        btn(PenLine, '编辑笔记', () => edit(sel)),
        btn(FileText, '复制 Markdown', () => {
          navigator.clipboard?.writeText(sel.text || '').then(
            () => notify('已复制 Markdown', 1600),
            () => notify('复制失败', 2000),
          )
        }),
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
  if (!noteMode) setNoteMode(true)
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
  if (!doc || $('dialog[open]') || !$('#busy').hidden || e.target.closest('.referencePane')) return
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
  ['erase', Eraser, '橡皮擦 (E) · 按住 Shift 只擦原文下划线'],
  ['clip', Scissors, '框选论文截图 (S)'],
]
const shapeTools = tools.filter(([t]) => ['arrow', 'rect', 'ellipse', 'line'].includes(t))
function chooseTool(t) {
  if (!noteMode && t !== 'select' && t !== 'hand') t = 'select'
  finish()
  mode = t
  select(null)
  if (t !== 'select') {
    window.getSelection()?.removeAllRanges()
    hideSelBar()
  }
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
function svgCursor(svg, hx, hy, fallback = 'default') {
  return (
    'url("data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(svg) +
    '") ' +
    hx +
    ' ' +
    hy +
    ', ' +
    fallback
  )
}
function toolCursor(t) {
  const isNight = document.documentElement.dataset.theme === 'night'
  const ink = isNight ? '#e8f0f2' : '#1e353f'
  const halo = isNight ? '#11181f' : '#ffffff'
  const accent = isNight ? '#7de0cc' : '#086c65'
  if (t === 'erase') {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26" viewBox="0 0 26 26">' +
      '<g transform="rotate(-38 13 13)">' +
      '<rect x="6" y="7" width="14" height="12" rx="3" fill="' +
      halo +
      '" stroke="' +
      halo +
      '" stroke-width="3.2"/>' +
      '<rect x="6" y="7" width="14" height="12" rx="3" fill="#ffffff" stroke="' +
      ink +
      '" stroke-width="1.5"/>' +
      '<path d="M6 13h14v3a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" fill="#f3a6ad"/>' +
      '<path d="M6 13h14" stroke="' +
      ink +
      '" stroke-width="1.2"/>' +
      '</g></svg>'
    return svgCursor(svg, 6, 20, 'cell')
  }
  if (t === 'ink') {
    const c = defaults('ink').color || accent
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M3 21l3.6-1 11.7-11.7a2.1 2.1 0 0 0-3-3L3.6 17 3 21z" fill="' +
      halo +
      '" stroke="' +
      halo +
      '" stroke-width="3.2" stroke-linejoin="round"/>' +
      '<path d="M3 21l3.6-1 11.7-11.7a2.1 2.1 0 0 0-3-3L3.6 17 3 21z" fill="' +
      halo +
      '" stroke="' +
      ink +
      '" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M13.8 6.8l3.4 3.4" stroke="' +
      ink +
      '" stroke-width="1.3"/>' +
      '<circle cx="4.5" cy="19.5" r="1.8" fill="' +
      c +
      '"/>' +
      '</svg>'
    return svgCursor(svg, 3, 21, 'crosshair')
  }
  if (t === 'high') {
    const c = defaults('high').color || '#ffd342'
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M4 18.5l2.5-5L15 5l4 4-8.5 8.5L4 18.5z" fill="' +
      halo +
      '" stroke="' +
      halo +
      '" stroke-width="3.4" stroke-linejoin="round"/>' +
      '<path d="M6.5 13.5L15 5l4 4-8.5 8.5z" fill="#f7faf9" stroke="' +
      ink +
      '" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<path d="M3.2 19.6l3.3-6.1 4 4-5.2 2.9z" fill="' +
      c +
      '" stroke="' +
      ink +
      '" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<path d="M2.5 21h7" stroke="' +
      c +
      '" stroke-width="2.4" stroke-linecap="round"/>' +
      '</svg>'
    return svgCursor(svg, 3, 20, 'crosshair')
  }
  if (t === 'clip') {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" fill="none" stroke="' +
      halo +
      '" stroke-width="3.4" stroke-linecap="round"/>' +
      '<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" fill="none" stroke="' +
      accent +
      '" stroke-width="1.7" stroke-linecap="round"/>' +
      '<circle cx="12" cy="12" r="2.2" fill="' +
      accent +
      '" stroke="' +
      halo +
      '" stroke-width="1.2"/>' +
      '</svg>'
    return svgCursor(svg, 12, 12, 'crosshair')
  }
  if (['arrow', 'rect', 'ellipse', 'line'].includes(t)) {
    const badge =
      t === 'arrow'
        ? '<path d="M13 19l5.5-5.5M14.5 13.5h4v4" fill="none" stroke="' +
          accent +
          '" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
        : t === 'rect'
          ? '<rect x="13" y="13" width="6.5" height="5.5" rx="1" fill="none" stroke="' +
            accent +
            '" stroke-width="1.6"/>'
          : t === 'ellipse'
            ? '<ellipse cx="16.2" cy="16" rx="3.5" ry="2.6" fill="none" stroke="' +
              accent +
              '" stroke-width="1.6"/>'
            : '<path d="M13 19l6-6" fill="none" stroke="' +
              accent +
              '" stroke-width="1.7" stroke-linecap="round"/>'
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
      '<path d="M9 3v4M9 11v4M3 9h4M11 9h4" stroke="' +
      halo +
      '" stroke-width="3.2" stroke-linecap="round"/>' +
      '<path d="M9 3v4M9 11v4M3 9h4M11 9h4" stroke="' +
      ink +
      '" stroke-width="1.4" stroke-linecap="round"/>' +
      '<circle cx="9" cy="9" r="1.6" fill="' +
      accent +
      '"/>' +
      badge +
      '</svg>'
    return svgCursor(svg, 9, 9, 'crosshair')
  }
  return 'default'
}
function cursor() {
  view.style.cursor =
    space || mode === 'hand'
      ? 'grab'
      : mode === 'select'
        ? 'default'
        : mode === 'note'
          ? 'text'
          : toolCursor(mode)
}
function hitErase(pt, underlineOnly) {
  const pad = 4
  const targets = nodes.filter(
    (n) =>
      n.type !== 'note' &&
      n.type !== 'image' &&
      (underlineOnly ? n.style === 'underline' : !n.locked && n.style !== 'underline') &&
      pt.x >= n.x - pad &&
      pt.x <= n.x + n.w + pad &&
      pt.y >= n.y - pad &&
      pt.y <= n.y + n.h + pad,
  )
  return targets.reverse().find((n) => {
    if (!n.pts) return true
    const path = elem(n)?.querySelector('path')
    if (!path) return false
    const p = new DOMPoint(pt.x - n.x, pt.y - n.y)
    const w = path.getAttribute('stroke-width')
    path.setAttribute('stroke-width', Math.max(16, (n.line || 2) + 8))
    const ok = path.isPointInStroke(p)
    path.setAttribute('stroke-width', w)
    return ok
  })
}
function eraseSweep(g, pt) {
  const from = g.lastPt || pt
  const dist = Math.hypot(pt.x - from.x, pt.y - from.y)
  const steps = Math.max(1, Math.min(24, Math.ceil(dist / 8)))
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const samplePt = { x: from.x + (pt.x - from.x) * t, y: from.y + (pt.y - from.y) * t }
    let target
    while ((target = hitErase(samplePt, g.underlineOnly))) {
      if (!g.erased) {
        checkpoint()
        g.erased = true
      }
      nodes = nodes.filter((o) => o !== target)
      if (g.underlineOnly) {
        for (const note of nodes) {
          if (note.linkedIds?.includes(target.id))
            note.linkedIds = note.linkedIds.filter((id) => id !== target.id)
        }
      }
      elem(target)?.remove()
      if (target === sel) select(null)
    }
  }
  g.lastPt = pt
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
  if (n.type === 'ink' || (n.type === 'high' && n.style !== 'line')) pts.push(pt)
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
    if (!n || n.locked) {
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
    Object.assign(g, { type: 'erase', underlineOnly: e.shiftKey, erased: false, lastPt: pt })
    eraseSweep(g, pt)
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
  if (g.type === 'erase') {
    eraseSweep(g, pt)
    g.moved = true
    return
  }
  if (g.type === 'pan') {
    tx = g.tx + dx
    ty = g.ty + dy
    position()
  }
  if (g.type === 'draw') {
    if (e.shiftKey && mode !== 'ink') {
      if (mode === 'high' && g.n.style === 'line') {
        if (Math.abs(dx) > Math.abs(dy)) pt.y = g.pt.y
        else pt.x = g.pt.x
      } else if (mode !== 'high') {
        if (['rect', 'ellipse'].includes(mode)) pt.y = g.pt.y + Math.abs(pt.x - g.pt.x) * Math.sign(dy)
        else if (Math.abs(dx) > Math.abs(dy)) pt.y = g.pt.y
        else pt.x = g.pt.x
      }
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
      if (n.type === 'note' && prefs.snap && !e.altKey) snapNote(n)
      else guide.hidden = true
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
  guide.hidden = true
  fmt.classList.remove('dragging')
  cursor()
  if (g.type === 'move' || g.type === 'resize') {
    if (!fmt.hidden && sel && !editing) positionFmt()
  }
  if (g.type === 'erase') {
    if (g.erased) changed()
    return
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
    insertImage(
      out.toDataURL(),
      out.width,
      out.height,
      Math.min(380, a.w),
      { x: p.w + 38, y: a.y },
      { paperClip: true },
    )
    if ((p.w + 160) * z + tx > view.clientWidth) {
      tx = view.clientWidth - (p.w + 440) * z
      position()
    }
    notify('截图已放在页面右侧')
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
  } else if (e.target === view && noteMode) {
    const pt = point(e.clientX, e.clientY)
    if (onBoard(pt)) newNote(pt)
    else notify('请在点阵范围内书写', 1600)
  }
})
// A precision touchpad pinch arrives as Ctrl+wheel in Chromium. Never magnify the app chrome.
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey) e.preventDefault()
  },
  { passive: false, capture: true },
)
view.addEventListener(
  'wheel',
  (e) => {
    if (e.target.matches('textarea') && !e.ctrlKey && e.target.scrollHeight > e.target.clientHeight) return
    e.preventDefault()
    if (gesture) return
    if (e.ctrlKey) {
      const rect = view.getBoundingClientRect()
      zoom(z * wheelScale(e), e.clientX - rect.left, e.clientY - rect.top)
    } else {
      const m = e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? view.clientHeight : 1
      tx -= (e.shiftKey ? e.deltaX || e.deltaY : e.deltaX) * m
      ty -= (e.shiftKey ? 0 : e.deltaY) * m
      position()
    }
  },
  { passive: false, capture: true },
)
function focusNode(n) {
  if (!n || !doc) return
  if (n.fold && n.fold !== 'full') {
    n.fold = 'full'
    paint(n)
  }
  if (!noteMode) setNoteMode(true)
  tx = view.clientWidth / 2 - (n.x + n.w / 2) * z
  ty = view.clientHeight / 2 - (n.y + (n.h || 80) / 2) * z
  position()
  select(n)
}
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
  const h = hits[match]
  if (h.kind === 'note') focusNode(h.node)
  else jump(h.page)
  const noteCount = hits.filter((x) => x.kind === 'note').length
  const pageCount = hits.length - noteCount
  const tag = h.kind === 'note' ? '笔记' : '原文'
  $('#matches').textContent =
    match +
    1 +
    '/' +
    hits.length +
    ' · ' +
    tag +
    (noteCount ? ' (页' + pageCount + '/记' + noteCount + ')' : ' 页')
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
  const qCompact = q.replace(/\s/g, '')
  for (let p of pages) {
    if (p.indexText === undefined)
      p.indexText = (await p.page.getTextContent()).items
        .map((i) => i.str)
        .join('')
        .toLowerCase()
    if (id !== findId) return
    if (p.indexText.replace(/\s/g, '').includes(qCompact)) hits.push({ kind: 'page', page: p.index })
  }
  const matchedNotes = nodes
    .filter(
      (n) =>
        n.type === 'note' &&
        String(n.text || '')
          .toLowerCase()
          .includes(q),
    )
    .sort((a, b) => a.y - b.y || a.x - b.x)
  for (const n of matchedNotes) hits.push({ kind: 'note', node: n })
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
let outlineTab = 'pdf',
  outlinePinned = false,
  outlineOnlyTodo = false
function setOutlinePinned(on) {
  outlinePinned = on
  $('#editor').classList.toggle('hasOutline', on && !$('#outline').hidden)
  if (doc) position(false)
}
async function renderOutlineBody(body) {
  body.replaceChildren()
  if (outlineTab === 'notes') {
    const filterRow = el('div', 'outlineFilter')
    const allBtn = btn(
      null,
      '全部笔记',
      () => {
        outlineOnlyTodo = false
        renderOutlineBody(body)
      },
      '全部',
    )
    allBtn.className = !outlineOnlyTodo ? 'active' : ''
    const todoBtn = btn(
      null,
      '未完成待办',
      () => {
        outlineOnlyTodo = true
        renderOutlineBody(body)
      },
      '待办 ☐',
    )
    todoBtn.className = outlineOnlyTodo ? 'active' : ''
    filterRow.append(allBtn, todoBtn)
    body.append(filterRow)
    const noteList = nodes
      .filter((n) => n.type === 'note' && String(n.text || '').trim())
      .map((n) => ({
        n,
        p: nearest(n.y + (n.h || 60) / 2) + 1,
        todos: (String(n.text).match(/^\s*(?:[-*+]|\d+\.)\s+\[ \]/gm) || []).length,
      }))
      .filter((x) => !outlineOnlyTodo || x.todos > 0)
      .sort((a, b) => a.p - b.p || a.n.y - b.n.y || a.n.x - b.n.x)
    if (!noteList.length) {
      body.append(el('div', 'outlineEmpty', outlineOnlyTodo ? '暂无未完成待办' : '还没有页外笔记'))
      return
    }
    for (const { n, p, todos } of noteList) {
      const firstLine =
        String(n.text)
          .replace(/^#+\s*/gm, '')
          .split('\n')
          .map((l) => l.trim())
          .find(Boolean) || '（空白便笺）'
      const item = btn(null, firstLine, () => {
        focusNode(n)
        if (!outlinePinned) {
          $('#outline').hidden = true
          setOutlinePinned(false)
        }
      })
      item.className = 'outlineNoteItem'
      const dot = el('i', 'noteMiniDot')
      if (n.bg && n.bg !== 'transparent') dot.style.background = n.bg
      else dot.classList.add('clear')
      const pgBadge = el('small', 'notePg', 'P' + p)
      const label = el('span', 'noteSnippet', firstLine.slice(0, 32))
      item.append(dot, label, todos ? el('small', 'noteTodo', '☐' + todos) : pgBadge)
      if (todos) item.append(pgBadge)
      body.append(item)
    }
    return
  }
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
            if (!outlinePinned) {
              $('#outline').hidden = true
              setOutlinePinned(false)
            }
          }
        },
        t.title,
      )
      b.style.paddingLeft = px(10 + depth * 14)
      body.append(b)
      visit(t.items || [], depth + 1)
    }
  }
  if (tree?.length) visit(tree)
  else {
    for (let p of pages)
      body.append(
        btn(
          FileText,
          '跳转',
          () => {
            jump(p.index)
            if (!outlinePinned) {
              $('#outline').hidden = true
              setOutlinePinned(false)
            }
          },
          '第 ' + (p.index + 1) + ' 页',
        ),
      )
  }
}
let navBackStack = []
const navBackBtn = el('button', 'navBackBtn')
navBackBtn.id = 'navBack'
navBackBtn.hidden = true
navBackBtn.textContent = '← 返回刚才位置'
navBackBtn.title = '返回跳转前位置 (Alt+Left)'
navBackBtn.onclick = () => {
  const prev = navBackStack.pop()
  if (!prev) return
  preferredZoom = null
  ;({ tx, ty, z } = prev)
  position(false)
  navBackBtn.hidden = !navBackStack.length
}
function pushNavBack() {
  navBackStack.push({ tx, ty, z })
  if (navBackStack.length > 20) navBackStack.shift()
  if (!navBackBtn.isConnected) $('#editor').append(navBackBtn)
  navBackBtn.hidden = false
}
async function gotoDest(dest) {
  const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest
  if (!d) return
  pushNavBack()
  const idx = Number.isInteger(d[0]) ? d[0] : await doc.getPageIndex(d[0])
  const p = pages[idx]
  if (!p) return
  if (d[1]?.name === 'XYZ' && typeof d[3] === 'number') {
    const [, py] = p.vp.convertToViewportPoint(0, d[3])
    ty = Math.max(24, view.clientHeight * 0.16) - (p.y + py) * z
    position(true)
  } else {
    jump(idx)
  }
}
function mountAnnots(p) {
  const links = p.annots.filter((a) => a.subtype === 'Link' && (a.dest || a.url))
  if (!links.length) return
  const layer = el('div', 'annotLayer')
  for (const a of links) {
    const [x1, y1, x2, y2] = p.vp.convertToViewportRectangle(a.rect)
    const elLink = el('button', 'annotLink')
    elLink.type = 'button'
    Object.assign(elLink.style, {
      left: px(Math.min(x1, x2)),
      top: px(Math.min(y1, y2)),
      width: px(Math.abs(x2 - x1)),
      height: px(Math.abs(y2 - y1)),
    })
    if (a.dest) {
      elLink.title = '点击跳转到引用位置'
      elLink.onclick = (e) => {
        e.stopPropagation()
        gotoDest(a.dest)
      }
    } else if (/^https?:|^mailto:/i.test(a.url)) {
      elLink.title = '外部链接：' + a.url + '（点击复制）'
      elLink.onclick = (e) => {
        e.stopPropagation()
        navigator.clipboard?.writeText(a.url).then(
          () => notify('已复制链接：' + a.url, 2600),
          () => notify(a.url, 3200),
        )
      }
    } else continue
    layer.append(elLink)
  }
  p.e.append(layer)
}
async function outline() {
  let a = $('#outline')
  a.hidden = !a.hidden
  if (a.hidden) {
    $('#editor').classList.remove('hasOutline')
    if (doc) position(false)
    return
  }
  $('#editor').classList.toggle('hasOutline', outlinePinned)
  if (doc) position(false)
  const noteCount = nodes.filter((n) => n.type === 'note' && String(n.text || '').trim()).length
  const head = el('div', 'outlineHead')
  const tabsRow = el('div', 'outlineTabs')
  const body = el('div', 'outlineBody')
  const pdfBtn = btn(
    null,
    '原文章节',
    () => {
      outlineTab = 'pdf'
      pdfBtn.classList.add('active')
      noteBtn.classList.remove('active')
      renderOutlineBody(body)
    },
    '章节',
  )
  const noteBtn = btn(
    null,
    '页外笔记',
    () => {
      outlineTab = 'notes'
      noteBtn.classList.add('active')
      pdfBtn.classList.remove('active')
      renderOutlineBody(body)
    },
    '笔记 ' + noteCount,
  )
  pdfBtn.className = outlineTab === 'pdf' ? 'active' : ''
  noteBtn.className = outlineTab === 'notes' ? 'active' : ''
  tabsRow.append(pdfBtn, noteBtn)
  const pinBtn = btn(outlinePinned ? PinOff : Pin, outlinePinned ? '取消固定侧栏' : '固定在左侧', () => {
    setOutlinePinned(!outlinePinned)
    pinBtn.replaceChildren(icon(outlinePinned ? PinOff : Pin))
    pinBtn.title = outlinePinned ? '取消固定侧栏' : '固定在左侧'
    pinBtn.classList.toggle('active', outlinePinned)
  })
  pinBtn.classList.toggle('active', outlinePinned)
  const closeBtn = btn(X, '关闭侧栏', () => {
    a.hidden = true
    $('#editor').classList.remove('hasOutline')
    if (doc) position(false)
  })
  head.append(tabsRow, pinBtn, closeBtn)
  a.replaceChildren(head, body)
  await renderOutlineBody(body)
}
function hidePanels() {
  panel.hidden = true
  if (!outlinePinned) {
    $('#outline').hidden = true
    $('#editor').classList.remove('hasOutline')
  }
  hideSelBar()
  closeSearch()
}
// PDF selection actions are independent of the freehand highlighter.
const selBar = el('div', 'popup row')
selBar.id = 'selBar'
selBar.hidden = true
let lastSelInfo = null
function hideSelBar() {
  selBar.hidden = true
  lastSelInfo = null
}
function mergeSelectionRects(range) {
  const raw = Array.from(range.getClientRects())
    .filter((r) => r.width > 1 && r.height > 2)
    .map((r) => {
      const a = point(r.left, r.top),
        b = point(r.right, r.bottom)
      return { x: a.x, y: a.y, r: b.x, b: b.y, h: b.y - a.y }
    })
    .sort((a, b) => a.y - b.y || a.x - b.x)
  const lines = []
  for (const box of raw) {
    const prev = lines.at(-1)
    if (
      prev &&
      Math.abs((prev.y + prev.b) / 2 - (box.y + box.b) / 2) < Math.max(prev.h, box.h) * 0.55 &&
      box.x - prev.r < Math.max(prev.h, box.h) * 1.5
    ) {
      prev.x = Math.min(prev.x, box.x)
      prev.r = Math.max(prev.r, box.r)
      prev.y = Math.min(prev.y, box.y)
      prev.b = Math.max(prev.b, box.b)
      prev.h = prev.b - prev.y
    } else lines.push({ ...box })
  }
  return lines
}
function addUnderlines(lines) {
  const color = prefs.mark
  const created = []
  for (const line of lines) {
    const thickness = clamp(line.h * 0.065, 0.8, 1.6)
    const cy = line.b - line.h * 0.08
    const pad = 4
    const x1 = line.x,
      x2 = line.r
    const n = {
      id: uid(),
      type: 'high',
      style: 'underline',
      pattern: prefs.stroke,
      locked: true,
      color,
      line: thickness,
      x: x1 - pad,
      y: cy - pad,
      w: x2 - x1 + 2 * pad,
      h: 2 * pad,
      pts: [
        [pad, pad],
        [x2 - x1 + pad, pad],
      ],
    }
    nodes.push(n)
    paint(n)
    created.push(n)
  }
  return created
}
function initSelBar() {
  document.body.append(selBar)
  const hlBtn = btn(
    Underline,
    '给选中文字加下划线',
    () => {
      if (!lastSelInfo) return
      if (!noteMode) setNoteMode(true, false)
      checkpoint()
      addUnderlines(lastSelInfo.lines)
      window.getSelection()?.removeAllRanges()
      hideSelBar()
      changed()
      notify('已添加下划线', 1400)
    },
    '划线',
  )
  const excerptBtn = btn(
    PenLine,
    '摘录到页外并连线',
    () => {
      if (!lastSelInfo) return
      if (!noteMode) setNoteMode(true, false)
      const { lines } = lastSelInfo
      const before = nodes.map(cloneNode)
      const marks = addUnderlines(lines)
      const first = lines[0],
        last = lines.at(-1)
      const minX = Math.min(...lines.map((l) => l.x))
      const maxX = Math.max(...lines.map((l) => l.r))
      const p = pages[nearest((first.y + last.b) / 2)]
      const onLeft = p ? (minX + maxX) / 2 < p.w / 2 : false
      const noteW = prefs.width
      const noteX = onLeft ? -noteW - 34 : p ? p.w + 34 : maxX + 44
      const n = {
        id: uid(),
        type: 'note',
        x: noteX,
        y: first.y,
        w: noteW,
        ...defaults('note'),
        text: '',
        excerpt: true,
      }
      within(n)
      n.y = freeNoteY(n, nodes, area)
      const anchorX = onLeft ? minX - 3 : maxX + 3
      const noteEdgeX = onLeft ? n.x + n.w + 4 : n.x - 4
      const link = {
        ...arrow(anchorX, (first.y + first.b) / 2, noteEdgeX, n.y + 24),
        color: marks[0].color,
        line: 1.5,
        curve: true,
        dashed: prefs.link === 'dash',
      }
      n.linkedIds = [...marks.map((h) => h.id), link.id]
      nodes.push(link, n)
      paint(link)
      const screenY = ty + n.y * z
      if (screenY < 20 || screenY + 96 * z > view.clientHeight - 20) {
        ty = Math.max(20, (view.clientHeight - 96 * z) / 2) - n.y * z
        position(false)
      }
      if (onLeft && tx + n.x * z < 16) {
        tx = 16 - n.x * z
        position(false)
      } else if (!onLeft && tx + (n.x + n.w) * z > view.clientWidth - 16) {
        tx = view.clientWidth - 16 - (n.x + n.w) * z
        position(false)
      }
      window.getSelection()?.removeAllRanges()
      hideSelBar()
      edit(n, true)
      editSnapshot = before
      changed()
    },
    '摘录',
  )
  const copyBtn = btn(
    Copy,
    '复制文字',
    () => {
      if (!lastSelInfo) return
      navigator.clipboard?.writeText(lastSelInfo.text).then(
        () => notify('已复制选中文字', 1400),
        () => notify('复制失败', 2000),
      )
      hideSelBar()
    },
    '复制',
  )
  hlBtn.classList.add('noteOnlyAction')
  excerptBtn.classList.add('noteOnlyAction')
  selBar.append(hlBtn, excerptBtn, copyBtn)
  selBar.onpointerdown = (e) => e.stopPropagation()
  document.addEventListener('pointerup', (e) => {
    if (!doc || mode !== 'select' || editing || space || e.target?.closest?.('#selBar,.referencePane')) return
    setTimeout(() => {
      const s = window.getSelection()
      if (!s || s.isCollapsed || !s.rangeCount) {
        hideSelBar()
        return
      }
      const range = s.getRangeAt(0)
      const node = range.commonAncestorContainer
      const inLayer = (node.nodeType === 1 ? node : node.parentElement)?.closest('.textLayer')
      if (!inLayer) {
        hideSelBar()
        return
      }
      const text = s.toString().trim()
      if (!text) {
        hideSelBar()
        return
      }
      const lines = mergeSelectionRects(range)
      if (!lines.length) return
      hlBtn.hidden = !noteMode
      excerptBtn.hidden = !noteMode
      lastSelInfo = { text, lines }
      const br = range.getBoundingClientRect()
      selBar.hidden = false
      const bw = selBar.offsetWidth || 190
      const bh = selBar.offsetHeight || 36
      const topSafe = view.offsetTop + 8
      selBar.style.left = px(Math.round(clamp(br.left + br.width / 2 - bw / 2, 10, innerWidth - bw - 10)))
      selBar.style.top = px(Math.round(br.top - bh - 10 >= topSafe ? br.top - bh - 10 : br.bottom + 10))
    }, 20)
  })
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
    [Columns2, '双视图', () => split.toggle.click(), 'Ctrl Shift D'],
    [Settings2, '设置中心', openSettings, 'Ctrl ,'],
    [HelpCircle, '使用指南', help],
    [FileText, '试写示例', () => go('sample')],
    null,
    ...recent.slice(0, 6).map((path) => [FileText, path.split('\\').pop(), () => go('recent', { path })]),
  ])
}
function help() {
  dialog.innerHTML =
    '<h2>在纸张之外写作</h2><p>开启笔记模式后，双击空白处写便笺，双击已有便笺修改。Ctrl + Enter 完成编辑。支持 Markdown、$行内公式$ 和 $$独立公式$$。</p><p>用选择工具拖动对象，拖右下角缩放。按住空格拖动画布，Ctrl + 滚轮缩放。点击缩放百分比可总览画布或回到当前页。</p><p>用剪刀截取论文，或按 Win + Shift + S 后 Ctrl + V 贴图。从左上角菜单插入另一篇论文的静态参考页。</p><p>笔记按原文件路径保存在本机。请先导出再移动原文。Ctrl + Z 撤销，Ctrl + Y 重做，Del 删除所选对象。</p>'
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
        '右下角的锁固定缩放比例。选中图片后按 Delete 删除，按 Ctrl + Z 恢复。箭头、矩形、椭圆和直线在顶部的图形菜单中。',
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
let split,
  openSettings,
  pendingRight = null
let beforeSplit = null, preferredZoom = null
let viewportWidth = 0, viewportHeight = 0
function rememberViewport() {
  viewportWidth = view.clientWidth
  viewportHeight = view.clientHeight
}
function savedView() {
  if (!beforeSplit || locked)
    return { tx, ty, z, locked, noteMode, viewportWidth, viewportHeight, preferredZoom }
  const cy = viewportHeight * 0.3
  return { ...beforeSplit, ty: cy - ((cy - ty) * beforeSplit.z) / z, locked, noteMode }
}
// Keep the PDF point used by the page counter at the same reading line.
function restoreCamera(camera, moved = false) {
  ;({ tx, ty, z } = camera)
  preferredZoom = camera.preferredZoom || null
  rememberViewport()
  const oldHeight = camera.viewportHeight || viewportHeight
  const anchor = (oldHeight * 0.3 - ty) / z
  const p = pages[nearest(anchor)]
  const resized = camera.viewportWidth && camera.viewportWidth !== viewportWidth
  const clipped = !camera.viewportWidth && (tx < -1 || tx + p.w * z > viewportWidth + 1)
  if (moved || resized || clipped) {
    if (!locked) {
      const desired = preferredZoom || z
      z = Math.min(desired, Math.max(0.12, (viewportWidth - 40) / p.w))
      preferredZoom = z < desired ? desired : null
    }
    tx = (viewportWidth - p.w * z) / 2
  }
  ty = viewportHeight * 0.3 - anchor * z
  position(false)
}
function resizeReader() {
  if (!doc || !view.clientWidth || !view.clientHeight || split.key) return
  if (view.clientWidth === viewportWidth && view.clientHeight === viewportHeight) return
  restoreCamera(savedView())
}
function resizePrimary(dual) {
  if (!doc) return
  if (dual && $('#editor').classList.contains('hasOutline')) setOutlinePinned(false)
  const p = pages[pg]
  if (!p) return
  if (!dual) {
    const restored = savedView()
    beforeSplit = null
    restoreCamera(restored, locked)
    return
  }
  if (!beforeSplit) beforeSplit = { tx, z, viewportWidth, viewportHeight, preferredZoom }
  const anchor = (viewportHeight * 0.3 - ty) / z
  rememberViewport()
  if (!locked) {
    const space = noteMode ? Math.min(290, view.clientWidth * 0.35) : 0
    z = clamp((view.clientWidth - 60) / (p.w + space), 0.18, 2.5)
  }
  ty = viewportHeight * 0.3 - anchor * z
  tx = (viewportWidth - p.w * z) / 2
  position(false)
}
function compare(id) {
  if (!doc || !tabs.has(id)) return
  const t = tabs.get(id)
  pendingRight = null
  if (t.lazy) {
    pendingRight = id
    send('openPath', { path: t.path })
    return
  }
  scheduleTab({ right: true, key: id })
}
async function openRight(op) {
  const t = tabs.get(op.key)
  if (!t || !doc) return
  if (t.lazy) {
    if (!op.url) return
    const state = op.state ? JSON.parse(op.state) : null
    Object.assign(t, { url: op.url, lazy: false, view: state?.view, nodes: state?.nodes || [] })
  }
  await loadTab(t)
  let index = 0
  if (op.key === key) index = pg
  else if (t.view) {
    const y = -t.view.ty / t.view.z
    index = Math.max(
      0,
      t.pages.findIndex((p) => p.y + p.h > y),
    )
  }
  hidePanels()
  split.show(t, index)
  t.used = ++lastUse
  trimCache()
}
function setFold(n, fold) {
  if (!n || !nodes.includes(n)) return
  finish()
  checkpoint()
  select(null)
  n.fold = fold
  paint(n)
  changed()
}
function organizePage(action) {
  finish()
  select(null)
  const page = pages[pg]
  const list = nodes.filter((n) => n.type === 'note' && nearest(n.y + n.h / 2) === pg)
  if (!list.length) return notify('当前页还没有便笺')
  if (action === 'arrange') {
    const exclude = new Set(list)
    const positions = placements(
      list,
      page,
      area,
      nodes.filter((n) => n.type === 'image' || (n.type === 'note' && !exclude.has(n))),
      prefs.gap,
    )
    if (!positions.length) return notify('页边空间不足，请缩小便笺后重试')
    checkpoint()
    for (const { n, x, y } of positions) {
      n.x = x
      n.y = y
      place(elem(n), n)
    }
    if (!locked) {
      const left = Math.min(0, ...list.map((n) => n.x))
      const right = Math.max(page.w, ...list.map((n) => n.x + n.w))
      preferredZoom = null
      z = clamp(
        Math.min((view.clientWidth - 48) / (right - left), (view.clientHeight - 52) / page.h),
        0.12,
        2.25,
      )
      tx = (view.clientWidth - (right + left) * z) / 2
      ty = 26 - page.y * z
      position(false)
    }
    notify(
      '已整理 ' +
        positions.length +
        ' 张便笺' +
        (positions.length < list.length ? '，其余空间不足，保留原位' : '') +
        ' · Ctrl+Z 撤销',
    )
  } else {
    checkpoint()
    for (const n of list) {
      n.fold = action
      paint(n)
    }
  }
  changed()
}
const guide = el('div', 'snapGuide')
function snapNote(n) {
  const page = pages[nearest(n.y + n.h / 2)]
  let best = 7 / z,
    target = null,
    edge = 0
  const test = (x, right = false) => {
    const d = Math.abs(n.x + (right ? n.w : 0) - x)
    if (d < best) {
      best = d
      target = right ? x - n.w : x
      edge = x
    }
  }
  test(-26, true)
  test(page.w + 26)
  for (const other of nodes) {
    if (other === n || other.type !== 'note' || Math.abs(other.y - n.y) > page.h) continue
    test(other.x)
    test(other.x + other.w, true)
  }
  guide.hidden = target == null
  if (target != null) {
    n.x = target
    guide.style.left = px(tx + edge * z)
  }
}
function setupDesk() {
  const root = $('#editor')
  guide.hidden = true
  view.append(guide)
  split = makeSplit({
    el,
    btn,
    root,
    tabs,
    active: currentKey,
    choose: compare,
    resizeLeft: resizePrimary,
    pdfjs,
    notify,
  })
  const dock = el('div', 'deskDock')
  dock.append(split.toggle, organizeTools({ btn, el, run: organizePage }))
  root.append(dock)
  openSettings = setupSettings({
    el,
    btn,
    swatches: BG_PRESETS,
    notify,
    folder: (action) => (action === 'folder' ? send(action) : go(action)),
    apply: () => {
      Object.assign(preferences.note, { font: prefs.font, size: prefs.size, bg: prefs.bg })
      if (split.key) split.divide(prefs.split)
      if (doc) {
        for (const p of visiblePages) p.scale = 0
        position(false)
      }
    },
  })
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
    preferredZoom = null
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
  const nm = btn(PenLine, '打开笔记模式（显示页外边框）', () => setNoteMode(!noteMode, true), '笔记模式')
  nm.id = 'noteModeBtn'
  nm.setAttribute('aria-pressed', 'false')
  $('#tail').append(sep(), nm, un, re, btn(Search, '搜索 (Ctrl+F)', search), ex)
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
    if (!e.target.closest('#panel,[data-act=menu],#zoom,#shapes')) panel.hidden = true
    if (editing && !e.target.closest('#fmt,#view,#blockEditor')) finish()
  })
  new ResizeObserver(resizeReader).observe(view)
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
    if (imgFiles.length && doc && !e.target.closest('.referencePane')) {
      const pt = point(e.clientX, e.clientY)
      imgFiles.forEach((f, idx) => pasteImage(f, { x: pt.x + idx * 24, y: pt.y + idx * 24 }))
    }
  })
  layout = workspace({
    drag: (id) => send('dragTab', {
      key: id,
      multiple: String(tabs.size > 1),
      name: tabs.get(id).name,
      preview: id === key ? pagePreview() : tabs.get(id).preview || '',
    }),
    move: (key, target) => scheduleTab({ move: true, key, target }),
    tabs,
    active: currentKey,
    compare,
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
  setupDesk()
  initSelBar()
  send('ready')
}
window.addEventListener('keydown', (e) => {
  if ($('dialog[open]') || !$('#busy').hidden || e.isComposing || e.defaultPrevented) return
  let key = e.key.toLowerCase(),
    ctrl = e.ctrlKey
  if (ctrl && key === ',') {
    e.preventDefault()
    finish()
    openSettings()
    return
  }
  if (ctrl && e.shiftKey && key === 'd' && doc) {
    e.preventDefault()
    split.toggle.click()
    return
  }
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
  if (e.altKey && key === 'arrowleft' && navBackStack.length) {
    e.preventDefault()
    navBackBtn.click()
    return
  }
  if (key === 'escape') {
    finish()
    hidePanels()
    window.getSelection()?.removeAllRanges()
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
  if (!noteMode && (ctrl ? ['z', 'y', 'd'] : ['delete', 'backspace']).includes(key)) return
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
    if (t)
      f = () => {
        if (!noteMode && t !== 'select' && t !== 'hand') notify('请先开启笔记模式', 1400)
        else chooseTool(t)
      }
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
      flush(() =>
        exportFile(b, {
          elem,
          px,
          el,
          noteCss,
          shape,
          busy,
          tick,
          source,
          nodes,
          pages,
          nearest,
          raster,
          send,
          key,
          error,
        }),
      )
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
init()
