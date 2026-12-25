import { Settings2, BookOpen, StickyNote, PenLine, HardDrive, X, RotateCcw, Check, FolderOpen } from 'lucide'
const storage = 'margin.preferences.v2'
export const fonts = ['微软雅黑', '宋体', '楷体', '等线', 'Times New Roman', 'Arial', 'Consolas']
const base = {
  size: 10,
  font: fonts[0],
  bg: '#e4efff',
  width: 238,
  gap: 12,
  snap: true,
  fit: 'read',
  notes: false,
  split: 50,
  mark: '#298d83',
  stroke: 'solid',
  link: 'dash',
  delay: 550,
  quality: 'balanced',
}
export const prefs = { ...base }
try {
  const raw = JSON.parse(localStorage.getItem(storage) || '{}')
  for (const [k, v] of Object.entries(base)) if (typeof raw[k] === typeof v) prefs[k] = raw[k]
} catch {}
export function setupSettings({ el, btn, swatches, notify, apply, folder }) {
  const modal = el('dialog')
  modal.id = 'settingsCenter'
  document.body.append(modal)
  const gear = btn(Settings2, '设置中心 (Ctrl+,)', open)
  gear.id = 'settingsButton'
  document.querySelector('.modes').append(gear)
  const sections = [
    [
      '阅读',
      BookOpen,
      '阅读与双视图',
      [
        [
          'fit',
          '新论文初始缩放',
          [
            ['read', '舒适阅读'],
            ['width', '适合宽度'],
            ['page', '完整页面'],
            ['actual', '100%'],
          ],
        ],
        ['notes', '新论文开启笔记模式', true],
        [
          'split',
          '双视图左侧宽度',
          [
            [40, '40%'],
            [50, '50%'],
            [60, '60%'],
          ],
        ],
        [
          'quality',
          '页面清晰度',
          [
            ['balanced', '均衡'],
            ['sharp', '高清'],
            ['eco', '节省内存'],
          ],
        ],
        [
          'theme',
          '阅读配色',
          [
            ['day', '白天'],
            ['eye', '护眼'],
            ['night', '黑夜'],
          ],
        ],
      ],
    ],
    [
      '便笺',
      StickyNote,
      '便笺与排版',
      [
        ['font', '默认字体', fonts.map((f) => [f, f])],
        ['size', '字号', { min: 8, max: 96 }],
        ['bg', '便笺底色', 'colors'],
        ['width', '宽度（像素）', { min: 120, max: 520 }],
        ['gap', '整理间距（像素）', { min: 4, max: 48 }],
        ['snap', '拖动时自动对齐', true],
      ],
    ],
    [
      '标注',
      PenLine,
      '划线与连线',
      [
        ['mark', '标注颜色', 'color'],
        [
          'stroke',
          '原文下划线',
          [
            ['solid', '细实线'],
            ['dash', '短虚线'],
            ['dot', '点线'],
          ],
        ],
        [
          'link',
          '摘录连线',
          [
            ['dash', '虚线'],
            ['solid', '实线'],
          ],
        ],
      ],
    ],
    [
      '数据',
      HardDrive,
      '保存与本机数据',
      [
        [
          'delay',
          '自动保存间隔',
          [
            [300, '0.3 秒'],
            [550, '0.55 秒'],
            [1000, '1 秒'],
            [2000, '2 秒'],
          ],
        ],
      ],
    ],
  ]
  const locationPanel = el('div', 'noteLocation')
  const path = el('div', 'storagePath')
  const state = el('div', 'storageStatus')
  state.setAttribute('role', 'status')
  const actions = el('div', 'storageActions')
  const reset = btn(RotateCcw, '恢复默认目录', () => folder('resetNotes'), '恢复默认目录')
  actions.append(
    btn(FolderOpen, '更改目录', () => folder('chooseNotes'), '更改目录'),
    btn(null, '打开笔记目录', () => folder('folder'), '打开目录'),
    reset,
  )
  locationPanel.append(el('strong', '', '笔记存储位置'), path, actions, state)
  open.location = (m) => {
    path.textContent = path.title = m.path
    reset.hidden = m.isDefault
    state.textContent = m.message || (!m.available ? '目录不可用，请检查磁盘连接。' : '')
  }
  open.storageError = (message) => {
    state.textContent = message
  }
  let last = 0
  function open() {
    if (modal.open) return
    const draft = { ...prefs, theme: document.documentElement.dataset.theme || 'day' }
    const rail = el('nav'),
      box = el('section'),
      footer = el('footer')
    const close = btn(X, '关闭设置', () => modal.close())
    close.className = 'prefClose'
    rail.append(el('h2', '', '设置中心'))
    const tabs = sections.map(([label, i], idx) => btn(i, label, () => show(idx), label))
    rail.append(...tabs)
    const preview = el('div', 'prefSample')
    function draw() {
      preview.replaceChildren()
      const paper = el('div', 'prefPaper'),
        note = el('div', 'prefNote', '这里写下你的思考。')
      paper.append(el('strong', '', 'Method'), el('i'), el('i'), el('i'))
      const line = el('b')
      line.style.borderBottom =
        '2px ' + ({ dash: 'dashed', dot: 'dotted' }[draft.stroke] || 'solid') + ' ' + draft.mark
      paper.append(line)
      const cord = el('span')
      cord.style.borderTop = '1px ' + (draft.link === 'dash' ? 'dashed' : 'solid') + ' ' + draft.mark
      Object.assign(note.style, {
        fontFamily: draft.font,
        fontSize: draft.size + 'px',
        background: draft.bg,
        width: Math.min(225, draft.width * 0.67) + 'px',
      })
      preview.append(paper, cord, note)
    }
    function show(idx) {
      last = idx
      tabs.forEach((b, i) => b.classList.toggle('active', idx === i))
      box.replaceChildren(el('h2', '', sections[idx][2]))
      if (idx === 1 || idx === 2) {
        draw()
        box.append(preview)
      }
      for (const [k, label, kind] of sections[idx][3]) {
        const row = el('div', 'prefRow'),
          title = el('label', '', label)
        title.htmlFor = 'pref-' + k
        let field
        if (Array.isArray(kind)) {
          field = el('select')
          for (const [v, t] of kind) field.add(new Option(t, v))
          field.value = draft[k]
        } else if (kind === 'colors') {
          field = el('div', 'prefColors')
          for (const [hex, , text] of swatches) {
            const b = btn(null, text, () => {
              draft.bg = hex
              for (const child of field.children) child.setAttribute('aria-pressed', child === b)
              draw()
            })
            b.style.backgroundColor = hex
            b.setAttribute('aria-pressed', draft.bg === hex)
            field.append(b)
          }
        } else {
          field = el('input')
          if (kind === true) {
            field.type = 'checkbox'
            field.checked = draft[k]
          } else if (kind === 'color') {
            field.type = 'color'
            field.value = draft[k]
          } else {
            field.type = 'number'
            Object.assign(field, kind)
            field.value = draft[k]
            field.required = true
          }
        }
        field.id = 'pref-' + k
        field.oninput = () => {
          if (kind === 'colors' || !field.checkValidity()) return
          draft[k] =
            kind === true ? field.checked : typeof base[k] === 'number' ? Number(field.value) : field.value
          draw()
        }
        if (field.type === 'number')
          field.onblur = () => {
            if (!field.checkValidity()) field.value = draft[k]
          }
        row.append(title, field)
        box.append(row)
      }
      if (idx === 3) box.append(locationPanel)
      box.append(
        el(
          'p',
          'prefHint',
          [
            '已读论文会优先恢复上次的阅读位置、缩放和笔记模式。',
            '字号与底色用于新建便笺。拖动时按住 Alt 可暂时关闭对齐。',
            '样式用于今后添加的标注，已有划线和连线保持原样。',
            '更改目录在确认后立即生效。已有笔记和备份会复制到新位置，原文件保留。',
          ][idx],
        ),
      )
    }
    const save = btn(
      Check,
      '保存设置',
      () => {
        const { theme, ...values } = draft
        try {
          localStorage.setItem(storage, JSON.stringify(values))
        } catch {
          notify('设置写入失败')
          return
        }
        Object.assign(prefs, values)
        document.querySelector('[data-mode-name="' + theme + '"]').click()
        modal.close()
        apply()
        notify('设置已保存', 1400)
      },
      '保存设置',
    )
    save.className = 'solid'
    footer.append(
      btn(
        RotateCcw,
        '恢复默认设置',
        () => {
          Object.assign(draft, base, { theme: 'day' })
          show(last)
        },
        '恢复默认',
      ),
      btn(null, '取消', () => modal.close(), '取消'),
      save,
    )
    modal.replaceChildren(rail, box, footer, close)
    show(last)
    modal.showModal()
  }
  return open
}
