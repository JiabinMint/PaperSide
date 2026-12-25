import {
  createElement,
  Sigma,
  Table2,
  CodeXml,
  ImagePlus,
  Scissors,
  ListChecks,
  CalendarDays,
  BookOpen,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Minus,
  Bold,
  Italic,
  Strikethrough,
  Highlighter,
  NotebookPen,
  Lightbulb,
  CircleHelp,
  Workflow,
  FlaskConical,
  Columns2,
  ChartNoAxesColumn,
  ClipboardCheck,
  CheckCheck,
  TextQuote,
  Radical,
  Grid2X2,
  Braces,
  AlignLeft,
  Divide,
} from 'lucide'

// The same registry drives keyboard shortcuts, localized search and insertion.
const groups = ['常用', '排版', '研读', '数学']
export const commands = []
function add(group, key, label, icon, terms, template, kind = 'text') {
  commands.push({ group, key, label, icon, terms, template, kind })
}
add(0, 'gs', '公式', Sigma, 'latex math equation 独立公式', null, 'editor')
add(0, 'bg', '表格', Table2, 'table excel', null, 'editor')
add(0, 'dm', '代码块', CodeXml, 'code python 代码片段', null, 'editor')
add(0, 'tp', '插入图片', ImagePlus, 'image img 本地照片', null, 'action')
add(0, 'jt', '论文截图', Scissors, 'clip screenshot 框选', null, 'action')
add(0, 'db', '待办清单', ListChecks, 'todo task 任务 复选框', '- [ ] …')
add(
  0,
  'rq',
  '今天日期',
  CalendarDays,
  'date 时间',
  () => {
    const d = new Date()
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((x) => String(x).padStart(2, '0')).join('-')
  },
  'inline',
)
add(0, 'ym', '论文页码', BookOpen, 'page 来源 当前页', ({ page }) => '第 ' + page + ' 页', 'inline')
add(1, 'h1', '一级标题', Heading1, 'title heading bt', '# …')
add(1, 'h2', '二级标题', Heading2, 'heading bt', '## …')
add(1, 'h3', '三级标题', Heading3, 'heading bt', '### …')
add(1, 'lb', '无序列表', List, 'list bullet 项目符号', '- …')
add(1, 'xh', '有序列表', ListOrdered, 'ol 编号 序号', '1. …')
add(1, 'yy', '原文引用', Quote, 'quote 引文 摘录', '> …')
add(1, 'fg', '分隔线', Minus, 'divider hr 分割线', '---\n\n')
add(1, 'jc', '加粗', Bold, 'bold 粗体', '**…**', 'inline')
add(1, 'xt', '斜体', Italic, 'italic', '*…*', 'inline')
add(1, 'sc', '删除线', Strikethrough, 'strike 作废', '~~…~~', 'inline')
add(1, 'zd', '重点高亮', Highlighter, 'mark highlight 荧光 强调', '<mark>…</mark>', 'inline')

add(
  2,
  'lw',
  '论文精读',
  NotebookPen,
  'paper 文献笔记 阅读卡片',
  ({ name, page }) =>
    '## ' +
    name.replace(/\.pdf$/i, '').replace(/([\\*_\[\]<>$])/g, '\\$1') +
    '\n\n第 ' +
    page +
    ' 页\n\n**研究问题** …\n\n**方法** …\n\n**原文证据** …\n\n**我的判断** …\n\n**待验证** …',
)
add(2, 'zy', '摘要速记', TextQuote, '摘要 summary 总结', '### 摘要\n\n- 问题 …\n- 方法 …\n- 主要结果 …')
add(
  2,
  'cx',
  '创新想法',
  Lightbulb,
  'idea 灵感 创新点 假设',
  '### 研究假设\n\n**已有工作** …\n\n**我的想法** …\n\n**如何验证** …',
)
add(
  2,
  'wt',
  '问题追踪',
  CircleHelp,
  'question 疑问 存疑',
  '### 待核对的问题\n\n**疑问** …\n\n**原文位置** …\n\n- [ ] …',
)
add(
  2,
  'ff',
  '方法拆解',
  Workflow,
  'method 模块 网络结构 张量',
  '### 方法拆解\n\n**解决的问题** …\n\n**输入与形状** …\n\n**关键操作** …\n\n**输出与形状** …',
)
add(
  2,
  'sy',
  '实验记录',
  FlaskConical,
  'experiment 指标 实验设计 数据集',
  '### 实验记录\n\n**数据划分** …\n\n**训练时可用的域** …\n\n**对照与变量** …\n\n**指标与样本数** …\n\n**观察结果** …\n\n**可能解释** …',
)
add(2, 'bj', '方法对比表', Columns2, 'compare 对照 比较', null, 'table')
add(2, 'xr', '消融实验表', ChartNoAxesColumn, 'ablation 消融表', null, 'table')
add(
  2,
  'fx',
  '复现清单',
  ClipboardCheck,
  'reproduce 复现检查',
  '### 复现检查\n\n- [ ] 环境与依赖\n- [ ] 数据划分与预处理\n- [ ] 配置与随机种子\n- [ ] 评价指标与检查点\n- [ ] 论文和代码的差异',
)
add(
  2,
  'jl',
  '结论与局限',
  CheckCheck,
  '结论 局限性 limitation',
  '### 结论与局限\n\n**作者结论** …\n\n**支持证据** …\n\n**适用范围** …\n\n**仍未解决** …',
)

add(3, 'hx', '行内公式', Radical, 'inline latex 行内数学', 'x_i', 'math')
add(3, 'fs', '分式', Divide, 'frac 分数', '\\frac{a}{b}', 'math')
add(3, 'jz', '矩阵', Grid2X2, 'matrix 矩阵', '\\begin{bmatrix}\na & b \\\\\nc & d\n\\end{bmatrix}', 'math')
add(
  3,
  'fd',
  '分段函数',
  Braces,
  'cases 分段',
  'f(x)=\\begin{cases}\nx, & x\\ge 0 \\\\\n-x, & x<0\n\\end{cases}',
  'math',
)
add(
  3,
  'dh',
  '多行推导',
  AlignLeft,
  'aligned 对齐 多行公式',
  '\\begin{aligned}\ny &= (x+1)^2 \\\\\n &= x^2+2x+1\n\\end{aligned}',
  'math',
)
add(3, 'qh', '求和', Sigma, 'sum 累加', '\\sum_{i=1}^{n} x_i', 'math')

export const tableTemplates = {
  bj: [
    ['维度', '方法 A', '方法 B'],
    ['数据与协议', '', ''],
    ['关键设计', '', ''],
    ['指标与结果', '', ''],
    ['局限', '', ''],
  ],
  xr: [
    ['配置', '模块 A', '模块 B', '指标'],
    ['基线', '−', '−', ''],
    ['仅 A', '✓', '−', ''],
    ['仅 B', '−', '✓', ''],
    ['组合', '✓', '✓', ''],
  ],
}

export function insideCode(text) {
  let fence = ''
  for (const line of text.split('\n')) {
    const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if (!m) continue
    if (!fence) fence = m[1]
    else if (m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = ''
  }
  return !!fence || (text.split('\n').at(-1).match(/`/g) || []).length % 2 === 1
}

export function commandMenu(a, menu, run) {
  menu.popover = 'manual'
  const tabs = document.createElement('nav'),
    list = document.createElement('div'),
    foot = document.createElement('footer')
  list.className = 'commandList'
  menu.append(tabs, list, foot)
  let group = 0,
    index = 0,
    matches = [],
    range
  const open = () => menu.matches(':popover-open')
  function close() {
    if (open()) menu.hidePopover()
  }
  function position() {
    const box = a.getBoundingClientRect()
    const height = menu.offsetHeight
    const top =
      box.bottom + 6 + height < innerHeight
        ? box.bottom + 6
        : box.top > height + 64
          ? box.top - height - 6
          : Math.min(innerHeight - height - 8, box.top)
    let left = box.left
    if (top < box.bottom && top + height > box.top)
      left = box.right + menu.offsetWidth + 12 < innerWidth ? box.right + 8 : box.left - menu.offsetWidth - 8
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, left)) + 'px'
    menu.style.top = Math.max(56, top) + 'px'
  }
  function highlight() {
    const rows = Array.from(list.children)
    rows.forEach((item, i) => item.classList.toggle('active', index === i))
    const item = rows[index]
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  }
  function choose(i) {
    if (!range || !a.isConnected) return
    const { start, end } = range
    close()
    run(matches[i].key, start, end)
  }
  function show(query, auto) {
    const filtered = commands.filter(
      (c) => c.key.startsWith(query) || c.label.includes(query) || c.terms.toLowerCase().includes(query),
    )
    const exact = filtered.find((c) => c.key === query)
    matches = query
      ? filtered.sort((a, b) => Number(b.key.startsWith(query)) - Number(a.key.startsWith(query)))
      : filtered.filter((c) => c.group === group)
    if (!matches.length) {
      close()
      return
    }
    if (auto && exact && !commands.some((c) => c !== exact && c.key.startsWith(query))) {
      choose(matches.indexOf(exact))
      return
    }
    index = 0
    list.replaceChildren()
    tabs.replaceChildren()
    if (query) {
      const label = document.createElement('span')
      label.textContent = '匹配命令  ·  ' + matches.length
      tabs.append(label)
    } else
      groups.forEach((name, i) => {
        const b = document.createElement('button')
        b.textContent = name
        b.classList.toggle('active', i === group)
        b.onclick = () => {
          group = i
          show('', false)
        }
        tabs.append(b)
      })
    matches.forEach((cmd, i) => {
      const b = document.createElement('button'),
        key = document.createElement('small')
      b.type = 'button'
      key.textContent = '/' + cmd.key
      b.append(createElement(cmd.icon, { 'aria-hidden': 'true' }), cmd.label, key)
      b.onclick = () => choose(i)
      b.onpointermove = () => {
        if (index !== i) {
          index = i
          highlight()
        }
      }
      list.append(b)
    })
    foot.textContent = query
      ? '↑ ↓ 选择     Enter 插入     Esc 关闭'
      : '继续输入可搜索全部 ' + commands.length + ' 条命令'
    if (!open()) menu.showPopover()
    list.scrollTop = 0
    highlight()
    position()
  }
  menu.onpointerdown = (e) => e.preventDefault()
  menu.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true })
  a.addEventListener('pointerdown', close)
  a.addEventListener('keydown', (e) => {
    if (e.isComposing || !open()) return
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      index = (index + matches.length + (e.key === 'ArrowDown' ? 1 : -1)) % matches.length
      highlight()
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      choose(index)
    } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Delete'].includes(e.key)) close()
  })
  return {
    close,
    open,
    update(e) {
      if (e?.isComposing) {
        close()
        return
      }
      const end = a.selectionEnd,
        prefix = a.value.slice(0, end)
      const m = prefix.match(/(?:^|[\s\u3400-\u9fff，。：；、（:])([/／][\w\u3400-\u9fff]{0,18})$/i)
      if (!m || a.selectionStart !== end || insideCode(prefix) || e?.inputType === 'insertFromPaste') {
        close()
        return
      }
      if (!open()) group = 0
      const query = m[1].slice(1).toLowerCase()
      range = { start: end - m[1].length, end }
      show(query, !e?.inputType?.startsWith('delete'))
    },
  }
}
