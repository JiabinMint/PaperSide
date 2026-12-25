const assert = require('node:assert/strict')
module.exports = async ({ page, click, wait, start, exportPdf, setState, getState }) => {
  const open = async (noteMode) => {
    await start()
    setState({
      version: 1,
      name: 'Margin.pdf',
      view: { tx: 248, ty: 20, z: 1, locked: false, noteMode },
      nodes: [
        {
          id: 'tst',
          type: 'note',
          text: '针叶测试\n\n' + 'English and 中文多行笔记，长内容。'.repeat(10),
          w: 228,
          h: 42,
          x: 590,
          y: 140,
          bg: '#fffdf4',
          font: '微软雅黑',
          size: 15,
          color: '#243c48',
        },
      ],
    })
    await click('[data-act=sample]')
    await wait('.sheet canvas')
    await page.evaluate(() => document.fonts.ready.then(() => true))
  }
  const height = () => page.locator('#tst .content').evaluate((e) => e.offsetHeight)
  const press = (k) => page.keyboard.press(k)
  const save = async () => {
    await press('Control+s')
    await page.waitForTimeout(220)
    return getState().nodes
  }
  await open(false)
  const expected = await height()
  assert.ok(expected > 250)
  await exportPdf('逐页扩展')
  await press('p')
  await page.mouse.move(400, 300)
  await page.mouse.down()
  await page.mouse.move(520, 340, { steps: 8 })
  await page.mouse.up()
  assert.equal((await save()).length, 1)
  assert.equal(await page.getAttribute('#noteModeBtn', 'aria-pressed'), 'false')
  await press('Control+f')
  await page.fill('#query', '针叶测试')
  await wait('#tst.selected')
  assert.equal(await page.getAttribute('#noteModeBtn', 'aria-pressed'), 'true')
  assert.equal(await height(), expected)
  await press('Escape')
  await click('#noteModeBtn')
  await click('#noteModeBtn')
  assert.equal(await height(), expected)
  await open(true)
  assert.equal(await height(), expected)
  await exportPdf('逐页扩展')
  await page.waitForSelector('.textLayer span', { state: 'attached' })
  await page.evaluate(() => {
    const t = [...document.querySelectorAll('.textLayer span')].find((x) => x.innerText?.length > 10)
    window.getSelection().selectAllChildren(t)
    t.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
  })
  await click('#selBar button[title="摘录到页外并连线"]')
  await wait('.obj textarea')
  assert.equal(await page.inputValue('.obj textarea'), '')
  assert.equal(await page.locator('.obj textarea').evaluate((e) => getComputedStyle(e).fontSize), '10px')
  assert.equal(await page.locator('#tst .content').evaluate((e) => getComputedStyle(e).fontSize), '15px')
  assert.equal(await page.getAttribute('.obj textarea', 'placeholder'), '')
  await press('Control+Enter')
  const original = await save()
  assert.equal(original.at(-1).text, '')
  assert.ok(original.some((n) => n.style === 'underline' && n.line <= 1.6))
  assert.equal(original.filter((n) => n.type === 'high' && n.style !== 'underline').length, 0)
  await press('Control+z')
  assert.equal((await save()).length, 1)
  await press('Control+y')
  await click('#items .note:last-child')
  assert.ok(original.at(-1).linkedIds.length >= 2)
  const card = page.locator('#items .note:last-child')
  const box = await card.boundingBox()
  const ends = () =>
    page.locator('#items .shape circle').evaluateAll((dots) =>
      dots.map((dot) => {
        const r = dot.getBoundingClientRect()
        return [r.x + r.width / 2, r.y + r.height / 2]
      }),
    )
  const initial = await ends()
  assert.equal(initial.length, 2)
  const cx = box.x + box.width / 2,
    cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 18, cy + 90, { steps: 8 })
  const during = await ends()
  assert.deepEqual(during[0], initial[0])
  assert.ok(Math.abs(during[1][1] - initial[1][1] - 90) < 1)
  assert.ok(Math.abs(during[1][0] - initial[1][0] - 18) < 1)
  await page.mouse.up()
  await press('Control+z')
  assert.deepEqual(await ends(), initial)
  await press('Control+y')
  assert.deepEqual(await ends(), during)
  await save()
  await start()
  await click('[data-act=sample]')
  await wait('.sheet canvas')
  assert.deepEqual(await ends(), during)
  await click('#items .note:last-child')
  await press('Control+d')
  const copy = await save()
  assert.equal(copy.length, original.length + 1)
  assert.equal(copy.at(-1).linkedIds, undefined)
  await press('Delete')
  assert.deepEqual(
    (await save()).map((n) => n.id),
    original.map((n) => n.id),
  )
  const mark = original.find((n) => n.style === 'underline')
  const markBox = await page.locator('[id="' + mark.id + '"]').boundingBox()
  const x = markBox.x + markBox.width / 2,
    y = markBox.y + markBox.height / 2
  await click('[data-mode=ink]')
  await page.mouse.move(x, y - 15)
  await page.mouse.down()
  await page.mouse.move(x, y + 15, { steps: 5 })
  await page.mouse.up()
  assert.equal((await save()).length, original.length + 1)
  await click('[data-mode=erase]')
  await page.mouse.click(x, y)
  await page.mouse.click(...during[0])
  assert.deepEqual(
    (await save()).map((n) => n.id),
    original.map((n) => n.id),
  )
  await page.keyboard.down('Shift')
  await page.mouse.click(x, y)
  await page.keyboard.up('Shift')
  const erased = await save()
  assert.deepEqual(
    erased.map((n) => n.id),
    original.filter((n) => n.id !== mark.id).map((n) => n.id),
  )
  assert.ok(!erased.at(-1).linkedIds.includes(mark.id))
  await press('Control+z')
  assert.deepEqual((await save()).at(-1).linkedIds, original.at(-1).linkedIds)
  console.log('Eraser: ink, underline, connector and undo OK')
  const { exportMarkdown } = await import('../src/notes/export-md.js')
  const { marked } = require('marked')
  const md = exportMarkdown({
    name: 'Domain Generalization (图 #1).pdf',
    nodes: [{ type: 'image', src: 'data:image/png;base64,AAA=', y: 0 }],
  })
  const html = marked.parse(md.markdown)
  assert.equal(
    decodeURIComponent(html.match(/<img src="([^"]+)"/)[1]),
    'Domain Generalization (图 #1).assets/p01-1.png',
  )
  console.log('Modes, sizing, search, drawing, excerpt and Markdown passed, height:', expected)
}
