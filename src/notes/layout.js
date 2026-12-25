const px = (v) => v + 'px'
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

// Reserve room for the editor even if the previous excerpt is still blank.
export function freeNoteY(note, nodes, area) {
  const gap = 12,
    height = 96
  const blocks = nodes
    .filter(
      (n) =>
        (n.type === 'note' || n.type === 'image') && n.x < note.x + note.w + gap && n.x + n.w + gap > note.x,
    )
    .sort((a, b) => a.y - b.y)
  let top = area.top,
    best = note.y,
    distance = Infinity
  function consider(bottom) {
    if (bottom - top < height) return
    const y = clamp(note.y, top, bottom - height)
    const d = Math.abs(y - note.y)
    if (d <= distance) {
      best = y
      distance = d
    }
  }
  for (const block of blocks) {
    consider(block.y - gap)
    top = Math.max(top, block.y + Math.max(block.h || 0, block.excerpt ? height : 0) + gap)
  }
  consider(area.bottom)
  return best
}

export function measureNote(n, e, area) {
  const c = e.firstChild
  if (!c || c.tagName === 'TEXTAREA' || !e.getClientRects().length) return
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
}
