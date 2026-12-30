import { createElement, AppWindow, Columns2, Plus, X, Tags, Pencil, Check, Sun, Moon, Leaf, Trash2 } from 'lucide'

const $ = (s) => document.querySelector(s)
function make(tag, cls = '', label = '') {
  const e = document.createElement(tag)
  e.className = cls
  e.textContent = label
  return e
}
function button(icon, title, fn, label) {
  const b = make('button')
  b.title = title
  b.setAttribute('aria-label', title)
  if (icon) b.append(createElement(icon))
  if (label) b.append(make('span', '', label))
  b.onclick = fn
  return b
}
const palette = [
  ['青绿', '#119581'],
  ['蓝色', '#4987de'],
  ['紫色', '#9665d5'],
  ['玫红', '#d75684'],
  ['橙色', '#db772b'],
  ['金色', '#c79720'],
  ['草绿', '#70a440'],
  ['石板', '#708197'],
]
const modes = [
  ['day', '白天', Sun],
  ['night', '黑夜', Moon],
  ['eye', '护眼', Leaf],
]
const groupStore = 'margin.groups.v1'
export function workspace({ tabs, active, activate, close, open, drag, move, compare, notify, onLayout }) {
  let groups = [],
    links = {}
  let others = []
  const banner = make('div', 'tabDropHint')
  banner.hidden = true
  document.body.append(banner)
  function readers(list) {
    const changed = !!list.length !== !!others.length
    others = list
    if (changed) draw()
  }
  function hint(text) {
    banner.hidden = !text
    banner.textContent = text
  }
  const bar = make('div', 'tabbar')
  const strip = make('div', 'tabStrip')
  strip.setAttribute('role', 'tablist')
  const add = button(Plus, '打开 PDF（可多选）', open)
  add.id = 'addPdf'
  const organize = button(Tags, '论文分组', () => groupPicker(active(), organize), '分组')
  organize.id = 'groups'
  $('#file').append(add, organize)
  bar.append(strip)
  $('header').after(bar)
  const popup = make('div', 'groupPopup popup')
  popup.popover = 'auto'
  document.body.append(popup)
  const editor = make('dialog')
  editor.id = 'groupEditor'
  document.body.append(editor)
  const switcher = make('div', 'modes')
  switcher.setAttribute('aria-label', '阅读模式')
  for (const [value, title, icon] of modes) {
    const b = button(icon, title, () => theme(value, true))
    b.dataset.modeName = value
    switcher.append(b)
  }
  document.body.append(switcher)
  function theme(value, save = false) {
    if (!modes.some(([k]) => k === value)) value = 'day'
    document.documentElement.dataset.theme = value
    switcher
      .querySelectorAll('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeName === value)))
    if (save)
      try {
        localStorage.setItem('margin.theme', value)
      } catch {
        notify('阅读模式仅在这次打开时生效')
      }
  }
  try {
    theme(localStorage.getItem('margin.theme'))
    readGroups()
  } catch {
    theme('day')
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== groupStore) return
    readGroups()
    draw()
  })
  function readGroups() {
    const data = JSON.parse(localStorage.getItem(groupStore) || '{}')
    if (Array.isArray(data.groups) && data.links) {
      groups = data.groups.filter((g) => palette.some(([, color]) => color === g.color))
      links = data.links
    }
  }
  function persist() {
    try {
      localStorage.setItem(groupStore, JSON.stringify({ groups, links }))
    } catch {
      notify('无法写入本机分组设置，本次更改仅在当前窗口生效')
    }
    draw()
  }
  const assigned = (key) => groups.find((g) => g.id === links[key])
  function order() {
    const list = Array.from(tabs.keys())
    // Keep groups adjacent while preserving the opening order within a group.
    const buckets = new Map()
    for (const id of list) {
      const cluster = assigned(id)?.id || id
      if (!buckets.has(cluster)) buckets.set(cluster, [])
      buckets.get(cluster).push(id)
    }
    return Array.from(buckets.values()).flat()
  }
  function dot(color) {
    const el = make('i', 'colorDot')
    el.style.background = color || 'transparent'
    return el
  }
  function assign(key, id) {
    if (id) links[key] = id
    else delete links[key]
    popup.hidePopover()
    persist()
  }
  function editGroup(key, old) {
    popup.hidePopover()
    const heading = make('h2', '', old ? '编辑分组' : '新建分组')
    const input = make('input')
    input.placeholder = '研究方向，例如 单域泛化'
    input.setAttribute('aria-label', '分组名称')
    input.maxLength = 36
    input.value = old?.label || ''
    const colors = make('div', 'palette')
    let picked =
      old?.color || palette.find(([, c]) => !groups.some((g) => g.color === c))?.[1] || palette[0][1]
    function select(c) {
      picked = c
      for (const b of colors.children) b.setAttribute('aria-pressed', String(b.dataset.color === c))
    }
    for (const [title, color] of palette) {
      const b = button(Check, title, () => select(color))
      b.style.background = color
      b.dataset.color = color
      colors.append(b)
    }
    select(picked)
    const alert = make('div', 'warning')
    const actions = make('div', 'row')
    const save = button(
      null,
      old ? '保存' : '创建并加入',
      () => {
        const label = input.value.trim()
        if (!label) {
          alert.textContent = '请输入分组名称'
          return
        }
        if (groups.some((g) => g !== old && g.label.toLowerCase() === label.toLowerCase())) {
          alert.textContent = '这个名称已存在，请换一个名称'
          return
        }
        if (old) Object.assign(old, { label, color: picked })
        else {
          const group = { id: crypto.randomUUID(), label, color: picked }
          groups.push(group)
          links[key] = group.id
        }
        editor.close()
        persist()
      },
      old ? '保存' : '创建并加入',
    )
    save.className = 'solid'
    input.onkeydown = (e) => {
      if (e.key === 'Enter' && !e.isComposing) save.click()
    }
    if (old) {
      const remove = button(
        Trash2,
        '解散分组',
        () => {
          const count = Object.values(links).filter((id) => id === old.id).length
          const confirm = button(
            null,
            '确认解散',
            () => {
              groups = groups.filter((g) => g !== old)
              for (const id of Object.keys(links)) if (links[id] === old.id) delete links[id]
              editor.close()
              persist()
            },
            '确认解散',
          )
          confirm.className = 'solid'
          editor.replaceChildren(
            make('h2', '', '解散「' + old.label + '」？'),
            make('p', '', count + ' 篇论文将变为未分组，文件和笔记都会保留。'),
            actions,
          )
          actions.replaceChildren(
            button(null, '取消', () => editor.close(), '取消'),
            confirm,
          )
        },
        '解散',
      )
      remove.className = 'disband'
      actions.append(remove)
    }
    actions.append(
      button(null, '取消', () => editor.close(), '取消'),
      save,
    )
    editor.replaceChildren(heading, input, colors, alert, actions)
    editor.showModal()
    input.focus()
  }
  function groupPicker(key, anchor, mouse) {
    if (!tabs.has(key)) return
    const current = assigned(key)
    const label = make('div', 'groupTitle', tabs.get(key).name)
    popup.replaceChildren(label)
    function choice(g) {
      const line = make('div', 'groupLine')
      const item = button(null, g?.label || '不分组', () => assign(key, g?.id), g?.label || '不分组')
      item.prepend(dot(g?.color))
      if (current === g) {
        item.classList.add('active')
        item.append(createElement(Check))
      }
      line.append(item)
      if (g) line.append(button(Pencil, '编辑分组 ' + g.label, () => editGroup(key, g)))
      popup.append(line)
    }
    if (mouse)
      popup.append(
        button(
          Columns2,
          '在右侧打开',
          () => {
            popup.hidePopover()
            compare(key)
          },
          '在右侧打开',
        ),
      )
    if (mouse) {
      const addMove = (label, target) => popup.append(button(AppWindow, label, () => {
        popup.hidePopover()
        move(key, target)
      }, label))
      if (tabs.size > 1) addMove('移到新窗口', '')
      for (const other of others) addMove('移到窗口 · ' + other.title, other.id)
    }
    choice()
    groups.forEach(choice)
    const create = button(Plus, '新建分组', () => editGroup(key), '新建分组')
    create.className = 'newGroup'
    popup.append(create)
    popup.showPopover()
    const r = anchor.getBoundingClientRect()
    popup.style.left =
      Math.max(6, Math.min(mouse?.clientX ?? r.left, innerWidth - popup.offsetWidth - 8)) + 'px'
    popup.style.top =
      Math.max(6, Math.min(mouse?.clientY ?? r.bottom + 5, innerHeight - popup.offsetHeight - 8)) + 'px'
  }
  strip.onwheel = (e) => {
    if (!e.ctrlKey && e.deltaY) {
      e.preventDefault()
      strip.scrollLeft += e.deltaY
    }
  }
  function migrateGroup(oldKey, newKey) {
    if (oldKey && newKey && oldKey !== newKey && links[oldKey] && !links[newKey]) {
      links[newKey] = links[oldKey]
      persist()
    }
  }
  function draw() {
    popup.hidePopover()
    const ids = order()
    const expanded = ids.length > 1 || others.length > 0 || !!assigned(active())
    const editorEl = $('#editor')
    const wasExpanded = editorEl.classList.contains('hasTabs')
    editorEl.classList.toggle('hasTabs', expanded)
    strip.replaceChildren()
    let last = null
    for (const id of ids) {
      const tab = tabs.get(id)
      const g = assigned(id)
      const row = make('div', 'paperTab')
      row.dataset.tab = id
      if (g) {
        row.classList.add('grouped')
        row.style.setProperty('--tint', g.color)
      }
      if (g && g !== last) {
        const chip = button(null, '分组 ' + g.label, () => groupPicker(id, chip), g.label)
        chip.className = 'groupChip'
        chip.style.setProperty('--tint', g.color)
        chip.prepend(dot(g.color))
        strip.append(chip)
      }
      last = g
      row.classList.toggle('current', id === active())
      const title = button(null, tab.name, null, tab.name.replace(/\.pdf$/i, ''))
      title.title = (tab.path || tab.name) + ' · 拖出分窗，拖入其他窗口合并'
      let dragged = false
      title.onpointerdown = (e) => {
        if (e.button !== 0) return
        dragged = false
        title.setPointerCapture(e.pointerId)
        title.onpointermove = (p) => {
          if (!(p.buttons & 1) || Math.hypot(p.clientX - e.clientX, p.clientY - e.clientY) < 7) return
          dragged = true
          title.onpointermove = null
          drag(id)
        }
      }
      title.onlostpointercapture = () => { title.onpointermove = null }
      title.onclick = (e) => { if (!dragged || !e.detail) activate(id) }
      title.setAttribute('role', 'tab')
      title.setAttribute('aria-selected', String(id === active()))
      title.className = 'paperName'
      const remove = button(X, '关闭 ' + tab.name, () => close(id))
      remove.className = 'closePaper'
      row.append(title, remove)
      row.oncontextmenu = (e) => {
        e.preventDefault()
        groupPicker(id, row, e)
      }
      row.onauxclick = (e) => {
        if (e.button === 1) close(id)
      }
      strip.append(row)
    }
    const current = strip.querySelector('.current')
    if (current && expanded) current.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    organize.classList.toggle('active', !!assigned(active()))
    if (wasExpanded !== expanded) onLayout?.()
  }
  return { draw, readers, hint, order, hide: () => popup.hidePopover(), migrateGroup }
}
