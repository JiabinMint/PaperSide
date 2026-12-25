const assert = require('node:assert/strict')
module.exports = async ({ page, click, wait, shot, start, exportPdf }) => {
  const press = (k) => page.keyboard.press(k)
  const addTab = (key, name = key + '.pdf', url = 'Margin.pdf') =>
    page.evaluate(
      (m) => window.dispatchEvent(new MessageEvent('native', { data: { action: 'open', recent: [], ...m } })),
      { name, key, url },
    )
  const current = async (id) => {
    await page.waitForSelector('.paperTab.current[data-tab="' + id + '"]', { state: 'attached' })
    await page.waitForSelector('#busy', { state: 'hidden' })
    await wait('.sheet canvas')
  }
  const goto = async (id) => {
    await click('[data-tab="' + id + '"] .paperName')
    await current(id)
  }
  const createGroup = async (label, color) => {
    await click('#groups')
    await click('.newGroup')
    await page.fill('#groupEditor input', label)
    await click('.palette button[title="' + color + '"]')
    await click('#groupEditor .solid')
    await wait('.groupChip')
  }
  await addTab('test1', '01 · 领域泛化.pdf')
  await current('test1')
  await press('PageDown')
  if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
  await page.keyboard.press('Control+0')
  await click('#zoomLock')
  await page.mouse.dblclick(900, 280)
  await page.fill('.obj textarea', '第一篇的笔记')
  await addTab('test2', '02 · 跨域检测.pdf')
  await current('test2')
  assert.equal(await page.locator('.note').count(), 0)
  assert.equal(await page.getAttribute('#zoomLock', 'aria-pressed'), 'false')
  await createGroup('目标检测', '紫色')
  await goto('test1')
  assert.equal(await page.inputValue('#num'), '2')
  assert.equal(await page.getAttribute('#zoomLock', 'aria-pressed'), 'true')
  assert.match(await page.textContent('#items'), /第一篇的笔记/)
  await press('Control+z')
  assert.equal(await page.locator('.note').count(), 0)
  await press('Control+y')
  await createGroup('域泛化', '青绿')
  await addTab('test3', '03 · 单域泛化.pdf')
  await addTab('test4', '04 · 论文笔记.pdf')
  await addTab('test5', '05 · 阅读示例.pdf')
  await current('test5')
  await page.locator('[data-tab="test3"]').click({ button: 'right' })
  await page.locator('.groupPopup button[title="域泛化"]').click()
  assert.equal(await page.locator('.groupChip').count(), 2)
  assert.deepEqual(await page.locator('.paperTab').evaluateAll((ns) => ns.map((n) => n.dataset.tab)), [
    'test1',
    'test3',
    'test2',
    'test4',
    'test5',
  ])
  await goto('test1')
  assert.match(await page.textContent('#items'), /第一篇的笔记/)
  await addTab('test3')
  await current('test3')
  assert.equal(await page.locator('.paperTab').count(), 5)
  await press('Control+Tab')
  await current('test2')
  await press('Control+Shift+Tab')
  await current('test3')
  await press('Control+w')
  await current('test2')
  assert.equal(await page.locator('.paperTab').count(), 4)
  await goto('test5')
  await click('#groups')
  await click('.groupPopup button[title="编辑分组 域泛化"]')
  await page.fill('#groupEditor input', '研究方向 A')
  await click('.palette button[title="蓝色"]')
  await click('#groupEditor .solid')
  await click('#groups')
  await click('.groupPopup button[title="研究方向 A"]')
  await page.waitForSelector('.paperTab.current.grouped')
  const checkColors = async () => {
    const colors = await page
      .locator('.groupChip:first-child,[data-tab="test1"],[data-tab="test5"]')
      .evaluateAll((ns) => ns.map((n) => getComputedStyle(n).backgroundColor))
    assert.equal(colors.length, 3)
    assert.equal(new Set(colors).size, 1, colors.join(' | '))
    assert.notEqual(colors[0], 'rgba(0, 0, 0, 0)')
  }
  await checkColors()
  await shot('group-colors')
  if ((await page.getAttribute('#noteModeBtn', 'aria-pressed')) !== 'true') await click('#noteModeBtn')
  await page.keyboard.press('Control+0')
  await page.mouse.dblclick(897, 196)
  await page.fill('.obj textarea', '### 阅读问题\n\n哪些因素影响了预测？\n\n$$s_2-s_1$$')
  await press('Control+Enter')
  await click('[data-mode=select]')
  await exportPdf('逐页扩展')
  await page.waitForSelector('#toast', { state: 'hidden', timeout: 6500 })
  for (const mode of ['day', 'eye', 'night']) {
    await click('[data-mode-name="' + mode + '"]')
    await checkColors()
    await shot('theme-' + mode)
    assert.equal(await page.getAttribute('html', 'data-theme'), mode)
    await page
      .evaluate(
        () => document.querySelector('.sheet canvas').getContext('2d').getImageData(0, 0, 1, 1).data[0],
      )
      .then((n) => assert.equal(n, 255))
  }
  await exportPdf('逐页扩展')
  await start()
  await addTab('test1', '01 · 领域泛化.pdf')
  await current('test1')
  assert.equal(await page.getAttribute('html', 'data-theme'), 'night')
  assert.equal(await page.textContent('.groupChip'), '研究方向 A')
  await click('#groups')
  await click('.groupPopup button[title="编辑分组 研究方向 A"]')
  await click('.disband')
  await click('#groupEditor .solid')
  assert.equal(await page.locator('.groupChip').count(), 0)
  await addTab('test2')
  await current('test2')
  await click('#groups')
  await click('.groupPopup button[title="不分组"]')
  assert.equal(await page.locator('.groupChip').count(), 0)
  await addTab('broken', '损坏的文档.pdf', 'style.css')
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('损坏的文档'))
  await current('test2')
  await click('[data-tab="test1"] .closePaper')
  await press('Control+w')
  await wait('#home .solid')
  console.log(
    'Workspace OK: 5 tabs, grouping, persistence, view modes, notes, undo, keyboard, error recovery',
  )
}
