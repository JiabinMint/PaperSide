import katex from 'katex'
import { commandMenu, insideCode } from './commands.js'

const mathOptions = { trust: false, output: 'html', maxSize: 12, maxExpand: 500 }
const make = (tag, text = '', cls = '') => {
  const node = document.createElement(tag)
  node.textContent = text
  if (cls) node.className = cls
  return node
}
function button(label, fn, cls) {
  const b = make('button', label, cls)
  b.type = 'button'
  b.onclick = fn
  return b
}

// Only infer a formula for a whole expression. Ordinary prose and code stay Markdown.
function unwrap(text) {
  const s = text.trim()
  const block = s.match(/^\$\$([^$]+)\$\$$/) || s.match(/^\\\[([\s\S]+?)\\\]$/)
  const inline = s.match(/^\$([^$\n]+)\$$/) || s.match(/^\\\(([\s\S]+?)\\\)$/)
  return { body: (block?.[1] || inline?.[1] || s).trim(), inline: !!inline, explicit: !!(block || inline) }
}
function wrap(body, inline = false) {
  const d = inline ? '$' : '$$'
  return d + body + d
}
export function detectFormula(text) {
  if (!text || text.length > 12000) return null
  const { body, inline, explicit } = unwrap(text)
  if (!body) return null
  if (explicit) return wrap(body, inline)
  if (/[$#\u0060]|[\u3400-\u9fff]|https?:|[;:]\s*$|^\s*\||\n\s*\n/.test(body)) return null
  const tex = /\\[a-zA-Z]+/.test(body)
  const simple = /[_^][{a-zA-Z0-9]|[=<>]\s*[-+(\da-zA-Z]/.test(body)
  if (!tex && !simple) return null
  if (
    !tex &&
    (/[a-zA-Z]{4,}/.test(body) || !/[a-zA-Z]/.test(body) || (/^\w+_\w+$/.test(body) && body.length > 6))
  )
    return null
  if (/\b[a-zA-Z]{3,}\s+[a-zA-Z]{3,}\b/.test(body)) return null
  try {
    katex.renderToString(body, { ...mathOptions, throwOnError: true })
    return wrap(body)
  } catch {
    return null
  }
}

export function parseTable(text) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2 || !lines.every((l) => /^\s*\|.*\|\s*$/.test(l))) return null
  const rows = lines.map((l) =>
    l
      .trim()
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replace(/\\\|/g, '|')),
  )
  if (!rows[1].every((c) => /^:?-+:?$/.test(c)) || !rows.every((r) => r.length === rows[0].length))
    return null
  rows.splice(1, 1)
  return rows
}

export function attachCommands(a, run) {
  const menu = make('div', '', 'commands')
  a.after(menu)
  const picker = commandMenu(a, menu, run)
  a.addEventListener('input', picker.update)
  a.addEventListener('compositionend', picker.update)
  a.addEventListener('keydown', (e) => {
    if (e.isComposing || e.defaultPrevented || e.ctrlKey || e.altKey) return
    const prefix = a.value.slice(0, a.selectionStart)
    if (insideCode(prefix)) return
    if (e.key === 'Tab' && a.value.includes('…')) {
      const offsets = [...a.value.matchAll(/…/g)].map((m) => m.index)
      const i = e.shiftKey
        ? offsets.reverse().find((v) => v < a.selectionStart)
        : offsets.find((v) => v >= a.selectionEnd)
      const next = i ?? offsets[0]
      e.preventDefault()
      a.setSelectionRange(next, next + 1)
    }
    if (
      e.key !== 'Enter' ||
      e.shiftKey ||
      a.selectionStart !== a.selectionEnd ||
      !['', '\n'].includes(a.value[a.selectionStart] || '')
    )
      return
    const row = prefix.split('\n').at(-1)
    const m = row.match(/^(\s*)([-*] (?:\[[ xX]\] )?|(\d+)\. )(.*)$/)
    if (!m) return
    e.preventDefault()
    const marker = m[3] ? Number(m[3]) + 1 + '. ' : m[2].replace(/\[[xX]\]/, '[ ]')
    const filled = m[4].trim().length > 0
    a.setRangeText(
      filled ? '\n' + m[1] + marker : '',
      prefix.length - (filled ? 0 : row.length),
      prefix.length,
      'end',
    )
    a.dispatchEvent(new Event('input'))
  })
}

function formulaPanel(d, initial, ok, warning) {
  let { body, inline } = unwrap(initial)
  const area = make('textarea')
  area.placeholder = '直接粘贴 LaTeX，例如  \\sum_{i=1}^{n} x_i'
  area.value = body
  area.spellcheck = false
  area.setAttribute('aria-label', 'LaTeX 公式')
  const preview = make('div', '', 'mathPreview')
  const refresh = () => {
    const expr = unwrap(area.value).body
    warning.textContent = ''
    ok.disabled = !expr
    if (!expr) {
      preview.textContent = '在这里实时预览公式'
      return
    }
    try {
      katex.render(expr, preview, { ...mathOptions, displayMode: true, throwOnError: true })
    } catch (e) {
      ok.disabled = true
      preview.textContent = '等待补全公式'
      warning.textContent = e.message.replace('KaTeX parse error: ', '')
    }
  }
  area.oninput = refresh
  d.append(area, preview)
  refresh()
  return () => wrap(unwrap(area.value).body, inline)
}

function tablePanel(d, initial) {
  let data = initial || [
    ['', '', ''],
    ['', '', ''],
    ['', '', ''],
  ]
  const tools = make('div', '', 'gridTools'),
    scroller = make('div', '', 'gridScroll'),
    table = make('table')
  const count = make('span')
  function draw() {
    count.textContent = data.length + ' 行 × ' + data[0].length + ' 列'
    table.replaceChildren()
    data.forEach((row, r) => {
      const tr = make('tr')
      row.forEach((cell, c) => {
        const td = make(r ? 'td' : 'th'),
          input = make('input')
        input.value = cell
        input.placeholder = r ? '' : '表头 ' + (c + 1)
        input.setAttribute('aria-label', '第 ' + (r + 1) + ' 行第 ' + (c + 1) + ' 列')
        input.oninput = () => (data[r][c] = input.value)
        input.onpaste = (e) => {
          const s = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '')
          if (!s.includes('\t') && !s.includes('\n')) return
          e.preventDefault()
          const rows = s.split('\n').map((l) => l.split('\t'))
          const fresh = r === 0 && c === 0 && data.every((line) => line.every((value) => !value))
          const width = Math.max(fresh ? 0 : data[0].length, c + Math.max(...rows.map((row) => row.length)))
          if (width > 40 || r + rows.length > 150) {
            d.querySelector('.warning').textContent = '粘贴范围超过 150 行或 40 列，请分段插入。'
            return
          }
          d.querySelector('.warning').textContent = ''
          if (fresh) data = []
          while (data.length < r + rows.length) data.push([])
          for (let row of data) while (row.length < width) row.push('')
          rows.forEach((line, i) => line.forEach((v, j) => (data[r + i][c + j] = v)))
          draw()
          table.rows[r].cells[c].firstChild.focus()
        }
        td.append(input)
        tr.append(td)
      })
      table.append(tr)
    })
    for (let b of tools.querySelectorAll('button')) {
      const value = b.textContent.endsWith('行') ? data.length : data[0].length
      b.disabled = b.textContent.startsWith('−')
        ? value <= 1
        : value >= (b.textContent.endsWith('行') ? 150 : 40)
    }
  }
  function resize(rows, delta) {
    if (rows) {
      if (delta > 0) data.push(Array(data[0].length).fill(''))
      else data.pop()
    } else for (let row of data) delta > 0 ? row.push('') : row.pop()
    draw()
  }
  tools.append(
    count,
    button('＋ 行', () => resize(true, 1)),
    button('− 行', () => resize(true, -1)),
    button('＋ 列', () => resize(false, 1)),
    button('− 列', () => resize(false, -1)),
  )
  scroller.append(table)
  d.append(tools, scroller)
  draw()
  return () => {
    const rows = data.map((row) => '| ' + row.map((cell) => cell.replace(/\|/g, '\\|')).join(' | ') + ' |')
    rows.splice(1, 0, '| ' + data[0].map(() => '---').join(' | ') + ' |')
    return rows.join('\n')
  }
}

export function parseCode(text) {
  const m = text.match(/^(\x60{3,})([a-zA-Z0-9_+#.-]*)\n([\s\S]*?)\n\1$/)
  if (!m || m[3].split('\n').includes(m[1])) return null
  return { language: m[2], body: m[3] }
}
function codePanel(d, initial, yes) {
  const lang = make('input')
  lang.placeholder = '语言（可选，如 python）'
  lang.value = initial?.language || ''
  const area = make('textarea', '', 'codeArea')
  area.placeholder = '粘贴代码，按 Tab 缩进'
  area.spellcheck = false
  area.value = initial?.body || ''
  area.oninput = () => (yes.disabled = !area.value.trim())
  area.onkeydown = (e) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault()
      area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end')
    }
  }
  area.oninput()
  d.append(lang, area)
  return () => {
    const ticks = String.fromCharCode(96)
    const fence = ticks.repeat(1 + Math.max(2, ...(area.value.match(/\x60+/g) || []).map((v) => v.length)))
    return fence + lang.value.replace(/[^a-zA-Z0-9_+#.-]/g, '') + '\n' + area.value + '\n' + fence
  }
}
export function openBlock(cmd, initial, commit, cancel = () => {}) {
  if (document.querySelector('dialog[open]')) return
  const d = make('dialog')
  d.id = 'blockEditor'
  const warning = make('div', '', 'warning')
  const yes = button(
    initial ? '完成' : '插入',
    () => {
      const value = read()
      d.close('ok')
      commit(value)
    },
    'solid',
  )
  const no = button('取消', () => d.close('cancel'))
  const formula = cmd === 'gs',
    code = cmd === 'dm'
  const title = make('h2', formula ? '公式' : code ? '代码块' : '表格')
  title.append(make('small', '/' + cmd))
  d.append(title)
  const read = formula
    ? formulaPanel(d, initial, yes, warning)
    : code
      ? codePanel(d, initial, yes)
      : tablePanel(d, initial)
  const actions = make('div', '', 'row')
  actions.append(
    make('small', formula || code ? 'Ctrl + Enter 确认' : '首行为表头，可粘贴 Excel 单元格'),
    no,
    yes,
  )
  d.append(warning, actions)
  d.onkeydown = (e) => {
    if (e.ctrlKey && e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      yes.click()
    }
  }
  d.onclose = () => {
    d.remove()
    if (d.returnValue !== 'ok') cancel()
  }
  document.body.append(d)
  d.showModal()
  d.querySelector('textarea,input')?.focus()
}
