import { FoldVertical, UnfoldVertical, AlignLeft, AlignVerticalSpaceAround, LayoutList } from 'lucide'

export function organizeTools({ btn, el, run }) {
  const menu = el('div', 'popup arrangeMenu')
  menu.popover = 'auto'
  document.body.append(menu)
  const button = btn(
    LayoutList,
    '整理当前页便笺',
    () => {
      const r = button.getBoundingClientRect()
      menu.style.left = Math.min(r.left, innerWidth - 235) + 'px'
      menu.style.bottom = innerHeight - r.top + 10 + 'px'
      menu.togglePopover()
    },
    '整理便笺',
  )
  button.id = 'arrangeNotes'
  menu.append(el('small', '', '当前页便笺'))
  for (const [id, label, icon] of [
    ['arrange', '自动排版', AlignVerticalSpaceAround],
    ['full', '全部展开', UnfoldVertical],
    ['brief', '只看首行', AlignLeft],
    ['pin', '折叠为编号', FoldVertical],
  ]) {
    const b = btn(
      icon,
      label,
      () => {
        menu.hidePopover()
        run(id)
      },
      label,
    )
    b.dataset.arrange = id
    menu.append(b)
  }
  return button
}

// Plan placements before moving anything. Keep every full note in its page.
export function placements(notes, page, area, obstacles, gap) {
  const placed = [],
    free = []
  for (const n of [...notes].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const leftFirst = n.x + n.w / 2 < page.w / 2
    let target
    for (const left of [leftFirst, !leftFirst]) {
      const x = left ? -n.w - 26 : page.w + 26
      if (x < area.left || x + n.w > area.right) continue
      const ends = [...obstacles, ...placed]
        .filter((o) => o.x < x + n.w + gap && o.x + o.w + gap > x)
        .sort((a, b) => a.y - b.y)
      let y = page.y + 8
      for (const o of ends) {
        if (y + n.h + gap <= o.y) break
        y = Math.max(y, o.y + o.h + gap)
      }
      if (y + n.h <= page.y + page.h - 8) {
        target = { n, x, y, w: n.w, h: n.h }
        break
      }
    }
    if (target) placed.push(target)
    else free.push(n)
  }
  // Never drop an unplaced note on top of a newly positioned one.
  if (free.length && placed.length)
    return placements(
      placed.map((p) => p.n),
      page,
      area,
      [...obstacles, ...free],
      gap,
    )
  return placed
}

export function foldFace(n, index, el, open) {
  const face = el('button', 'foldFace')
  const text =
    n.text
      .trim()
      .split(/\r?\n/)[0]
      .replace(/^\s*[#>•*-]+\s*/, '') || '空白便笺'
  face.title = '展开便笺 · ' + text.slice(0, 90)
  face.append(el('b', '', String(index)))
  if (n.fold === 'brief') face.append(el('span', '', text.slice(0, 80)))
  face.onpointerdown = (e) => e.stopPropagation()
  face.ondblclick = (e) => e.stopPropagation()
  face.onclick = (e) => {
    e.stopPropagation()
    open()
  }
  return face
}
